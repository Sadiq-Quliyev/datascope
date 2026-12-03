/**
 * Avtomatik sinxronizasiya: turbo.az, bina.az, tap.az, lalafo.az, iTicket və Wolt-dan elanları
 * yenidən toplayır və Supabase-dəki "listings" cədvəlini onlara uyğunlaşdırır:
 *   - yeni elanlar əlavə olunur;
 *   - mövcud elanların qiyməti, şəkli və məlumatı yenilənir;
 *   - mənbə saytda artıq olmayan (və ya siyahıdan çıxmış) elanlar silinir;
 *   - bugünkü qiymətlər qiymət tarixçəsinə yazılır (qiymət qrafikləri üçün).
 *
 * Təhlükəsizlik: mənbə sayt cavab verməsə və ya heç nə qaytarmasa, həmin saytın elanlarına
 * toxunulmur; ümumilikdə çox az elan toplanarsa (sayt bloklayıbsa), heç nə dəyişdirilmir.
 *
 * İşə salmaq: GitHub Actions (.github/workflows/sync-listings.yml) hər 6 saatdan bir işə salır.
 * Əl ilə:      SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run sync
 *
 * VACİB: SUPABASE_SERVICE_ROLE_KEY gizli açardır. Onu koda, .env.local-a və ya GitHub-a yazmayın:
 * yalnız GitHub → Settings → Secrets bölməsində saxlayın.
 */
import { createClient } from '@supabase/supabase-js';
import { rowsFromCsv } from '../src/lib/csvImport';
import { itemToRow } from '../src/lib/listingRow';
// @ts-expect-error: JS modulu, tipləri yoxdur
import { scrapeAll, toCsv } from './scrape-listings.mjs';

const MIN_TOTAL = 100; // bundan az elan toplanarsa, nəsə səhvdir: heç nə dəyişdirilmir
const MAX_REMOVE_SHARE = 0.8; // bir mənbənin elanlarının 80%-dən çoxu birdən silinməyəcək

const url = process.env.SUPABASE_URL?.trim();
const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if (!url || !key) {
  console.error('SUPABASE_URL və SUPABASE_SERVICE_ROLE_KEY mühit dəyişənləri lazımdır (GitHub → Settings → Secrets and variables → Actions).');
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });

type Scraped = { rows: Record<string, unknown>[]; failed: Set<string>; sources: string[] };

async function existingListings(): Promise<{ id: string; price: number }[]> {
  const out: { id: string; price: number }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('listings').select('id, price').range(from, from + 999);
    if (error) throw new Error(`Bazadan oxumaq alınmadı: ${error.message}`);
    out.push(...(data ?? []).map((r) => ({ id: String(r.id), price: Number(r.price) })));
    if (!data || data.length < 1000) return out;
  }
}

async function main() {
  console.log('1. Elanlar toplanır...');
  const { rows, failed, sources } = (await scrapeAll()) as Scraped;

  const { rows: parsed, problems } = rowsFromCsv(toCsv(rows));
  for (const p of problems.slice(0, 10)) console.log(`   ! sətir ${p.line}: ${p.message}`);
  const items = parsed.map((r) => ({ ...r.item, sourceUrl: r.sourceUrl ?? undefined }));
  console.log(`   ${items.length} yararlı elan; alınmayan mənbələr: ${[...failed].join(', ') || 'yoxdur'}`);
  if (items.length < MIN_TOTAL) throw new Error(`Cəmi ${items.length} elan toplandı (ən az ${MIN_TOTAL} gözlənilirdi). Saytlar bloklamış ola bilər: baza dəyişdirilmədi.`);

  const before = await existingListings();
  const oldPrice = new Map(before.map((r) => [r.id, r.price]));

  console.log('2. Baza yenilənir...');
  const fresh = items.map((i) => ({ ...itemToRow(i), source: 'scrape' }));
  for (let i = 0; i < fresh.length; i += 200) {
    const { error } = await db.from('listings').upsert(fresh.slice(i, i + 200), { onConflict: 'id' });
    if (error) {
      if (/image_url/i.test(error.message)) throw new Error('Bazada şəkil sütunu yoxdur: əvvəlcə supabase/upgrade-v7.sql faylını işə salın.');
      throw new Error(`Yazmaq alınmadı: ${error.message}`);
    }
  }
  const added = items.filter((i) => !oldPrice.has(i.id)).length;
  const repriced = items.filter((i) => oldPrice.has(i.id) && oldPrice.get(i.id) !== i.price).length;

  console.log('3. Mənbədə artıq olmayan elanlar silinir...');
  const freshIds = new Set(items.map((i) => i.id));
  let removed = 0;
  for (const source of sources) {
    if (failed.has(source)) {
      console.log(`   ${source}: toplanmadı, köhnə elanlara toxunulmur`);
      continue;
    }
    const mine = before.filter((r) => r.id.startsWith(`${source}-`));
    const stale = mine.filter((r) => !freshIds.has(r.id)).map((r) => r.id);
    if (mine.length > 10 && stale.length > mine.length * MAX_REMOVE_SHARE) {
      console.log(`   ${source}: ${stale.length}/${mine.length} elan silinməli idi, bu qeyri-adidir: toxunulmur`);
      continue;
    }
    for (let i = 0; i < stale.length; i += 200) {
      const { error } = await db.from('listings').delete().in('id', stale.slice(i, i + 200));
      if (error) throw new Error(`Silmək alınmadı: ${error.message}`);
    }
    removed += stale.length;
  }

  console.log('4. Bugünkü qiymətlər tarixçəyə yazılır...');
  const today = new Date().toISOString().slice(0, 10);
  const history = items.map((i) => ({ item_id: i.id, recorded_on: today, price: i.price }));
  for (let i = 0; i < history.length; i += 500) {
    const { error } = await db.from('price_history').upsert(history.slice(i, i + 500), { onConflict: 'item_id,recorded_on' });
    if (error) {
      console.log(`   qiymət tarixçəsi yazılmadı: ${error.message}`);
      break;
    }
  }

  console.log(`\nHazırdır: ${items.length} elan (${added} yeni, ${repriced} qiyməti dəyişib), ${removed} köhnə elan silindi.`);
}

main().catch((err) => {
  console.error(`\nXƏTA: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
