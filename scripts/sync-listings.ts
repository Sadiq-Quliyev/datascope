/**
 * Avtomatik sinxronizasiya: turbo.az, bina.az, tap.az, lalafo.az, iTicket və Wolt-dan elanları
 * yenidən toplayır və Supabase-dəki "listings" cədvəlini onlara uyğunlaşdırır:
 *   - yeni elanlar əlavə olunur;
 *   - mövcud elanların qiyməti, şəkli və məlumatı yenilənir;
 *   - ən yenilər siyahısına düşməyən köhnə elanların öz səhifəsi yoxlanılır: silinib/satılıbsa, bazadan da silinir;
 *   - elanların bütün şəkillərinin linkləri hissə-hissə yığılır (listing-photos.ts);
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
import { fillPhotos, savePhotos } from './listing-photos';
import type { Photos } from './listing-photos';
// @ts-expect-error: JS modulu, tipləri yoxdur
import { checkListing, scrapeAll, toCsv } from './scrape-listings.mjs';

const MIN_TOTAL = 100; // bundan az elan toplanarsa, nəsə səhvdir: heç nə dəyişdirilmir
const MAX_REMOVE_SHARE = 0.6; // yoxlananların 60%-dən çoxu "silinib" çıxsa, qeyri-adidir: həmin mənbəyə toxunulmur
const MAX_CHECKS = 400; // bir işləmədə ən çox bu qədər köhnə elan yoxlanılır (saytları yükləməmək üçün)
const MAX_PHOTO_PAGES = 500; // bir işləmədə hər saytdan ən çox bu qədər elanın şəkilləri yığılır

const url = process.env.SUPABASE_URL?.trim();
const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if (!url || !key) {
  console.error('SUPABASE_URL və SUPABASE_SERVICE_ROLE_KEY mühit dəyişənləri lazımdır (GitHub → Settings → Secrets and variables → Actions).');
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });

type Scraped = { rows: Record<string, unknown>[]; failed: Set<string>; sources: string[] };

type Existing = { id: string; price: number; url: string | null };

async function existingListings(): Promise<Existing[]> {
  const out: Existing[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('listings').select('id, price, source_url').order('id').range(from, from + 999);
    if (error) throw new Error(`Bazadan oxumaq alınmadı: ${error.message}`);
    out.push(...(data ?? []).map((r) => ({ id: String(r.id), price: Number(r.price), url: r.source_url ? String(r.source_url) : null })));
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

  console.log('3. Köhnə elanların mənbə səhifəsi yoxlanılır...');
  // Skript hər mənbədən yalnız ən yeni elanları götürür. Siyahıda olmamaq satıldığı demək deyil:
  // ona görə hər köhnə elanın öz səhifəsi açılır və yalnız silinmiş/satılmış olanlar bazadan silinir.
  const freshIds = new Set(items.map((i) => i.id));
  const seenPhotos: Photos[] = rows.filter((r) => freshIds.has(String(r.id)) && Array.isArray(r.şəkillər)).map((r) => ({ item_id: String(r.id), urls: r.şəkillər as string[] }));
  let removed = 0;
  let budget = MAX_CHECKS;
  // Limit mənbələr arasında bərabər bölünür ki, elanı çox olan sayt (turbo.az) hamısını tək işlətməsin;
  // elanı az olan mənbədən artıq qalan pay növbətilərə keçir
  const staleCount = (source: string) => before.filter((r) => r.id.startsWith(`${source}-`) && !freshIds.has(r.id) && r.url).length;
  const queue = sources.filter((s) => !failed.has(s)).sort((a, b) => staleCount(a) - staleCount(b));
  for (const source of failed) console.log(`   ${source}: toplanmadı və ya bizi bloklayıb, köhnə elanlara toxunulmur`);
  for (const [index, source] of queue.entries()) {
    const stale = before.filter((r) => r.id.startsWith(`${source}-`) && !freshIds.has(r.id) && r.url);
    // Hər dəfə təsadüfi sıra: limitə görə yoxlanmayıb qalanlar növbəti işləmələrdə yoxlanılır
    for (let i = stale.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [stale[i], stale[j]] = [stale[j], stale[i]];
    }
    const batch = stale.slice(0, Math.ceil(budget / (queue.length - index)));
    budget -= batch.length;
    const gone: string[] = [];
    let alive = 0;
    let unknown = 0;
    for (const r of batch) {
      const { state, photos } = (await checkListing(r.url)) as { state: string; photos: string[] };
      if (state === 'alive' && photos.length) seenPhotos.push({ item_id: r.id, urls: photos });
      if (state === 'gone') gone.push(r.id);
      else if (state === 'alive') alive++;
      else unknown++;
    }
    const note = stale.length > batch.length ? ` (${stale.length - batch.length} növbəti dəfəyə qaldı)` : '';
    console.log(`   ${source}: ${batch.length} yoxlandı: ${alive} satışda, ${gone.length} silinib, ${unknown} bilinmədi${note}`);
    if (batch.length >= 10 && gone.length > batch.length * MAX_REMOVE_SHARE) {
      console.log(`   ${source}: yoxlananların çoxu "silinib" çıxdı, bu qeyri-adidir: heç nə silinmədi`);
      continue;
    }
    for (let i = 0; i < gone.length; i += 200) {
      const { error } = await db.from('listings').delete().in('id', gone.slice(i, i + 200));
      if (error) throw new Error(`Silmək alınmadı: ${error.message}`);
    }
    if (gone.length) console.log(`     silindi: ${gone.join(', ')}`);
    removed += gone.length;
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

  console.log('5. Elanların şəkilləri yığılır...');
  try {
    await savePhotos(db, seenPhotos);
    await fillPhotos(db, MAX_PHOTO_PAGES);
  } catch (err) {
    console.log(`   yarımçıq qaldı: ${err instanceof Error ? err.message : err}`);
  }

  console.log('6. Axtarış indeksi yenilənir...');
  const { data: indexed, error: indexError } = await db.rpc('refresh_search_index', { p_full: true });
  if (indexError) {
    console.log(/Could not find|does not exist/i.test(indexError.message) ? '   ötürüldü: supabase/upgrade-v14.sql hələ işə salınmayıb' : `   yenilənmədi: ${indexError.message}`);
  } else console.log(indexed === -1 ? '   ötürüldü: başqa yeniləmə gedir' : `   ${indexed} elan axtarışdadır`);

  console.log(`\nHazırdır: ${items.length} elan (${added} yeni, ${repriced} qiyməti dəyişib), ${removed} satışdan çıxmış elan silindi.`);
}

main().catch((err) => {
  console.error(`\nXƏTA: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
