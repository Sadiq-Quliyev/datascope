/**
 * Elanların bütün şəkillərinin linklərini "listing_photos" cədvəlinə yığır (supabase/upgrade-v15.sql).
 * Siyahı səhifələrində yalnız əsas şəkil olur, qalanları elanın öz səhifəsindədir: hər elan üçün bir sorğu lazımdır.
 * Ona görə sinxronizasiya hər dəfə bir hissəsini yığır. Hamısını birdən yığmaq: npm run photos
 */
import type { SupabaseClient } from '@supabase/supabase-js';
// @ts-expect-error: JS modulu, tipləri yoxdur
import { checkListing, cleanPhotos, hasPhotoPage, isBlocked } from './scrape-listings.mjs';

export type Photos = { item_id: string; urls: string[] };

/** false: cədvəl hələ yaradılmayıb */
export async function savePhotos(db: SupabaseClient, rows: Photos[]): Promise<boolean> {
  for (let i = 0; i < rows.length; i += 200) {
    const batch = rows.slice(i, i + 200).map((r) => ({ ...r, urls: cleanPhotos(r.urls) as string[], checked_at: new Date().toISOString() }));
    const { error } = await db.from('listing_photos').upsert(batch, { onConflict: 'item_id' });
    if (error && /PGRST205|42P01/.test(error.code)) return false;
    if (error) throw new Error(`Şəkilləri yazmaq alınmadı: ${error.message}`);
  }
  return true;
}

async function readAll<T>(db: SupabaseClient, table: string, columns: string, key: string): Promise<T[] | null> {
  const out: T[] = [];
  for (;;) {
    const { data, error } = await db.from(table).select(columns).order(key).range(out.length, out.length + 999);
    if (error && /PGRST205|42P01/.test(error.code)) return null;
    if (error) throw new Error(`${table} oxunmadı: ${error.message}`);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < 1000) return out;
  }
}

/** Şəkilləri hələ yığılmayan elanların səhifəsini açır; perSite: hər saytdan ən çox neçə səhifə */
export async function fillPhotos(db: SupabaseClient, perSite: number): Promise<void> {
  const done = await readAll<{ item_id: string }>(db, 'listing_photos', 'item_id', 'item_id');
  if (!done) return console.log('   ötürüldü: supabase/upgrade-v15.sql hələ işə salınmayıb');
  const have = new Set(done.map((r) => r.item_id));
  const listings = (await readAll<{ id: string; source_url: string | null; created_at: string }>(db, 'listings', 'id, source_url, created_at', 'id')) ?? [];
  const missing = listings.filter((r) => !have.has(r.id) && r.source_url && /^https?:/.test(r.source_url) && hasPhotoPage(r.source_url));
  missing.sort((a, b) => b.created_at.localeCompare(a.created_at)); // əvvəlcə yeni elanlar

  const sites = new Map<string, typeof missing>();
  for (const r of missing) {
    const host = new URL(r.source_url!).host;
    sites.set(host, [...(sites.get(host) ?? []), r]);
  }
  // Saytlar paralel oxunur; hər saytın öz sorğuları arasındakı fasilə qalır
  await Promise.all(
    [...sites].map(async ([host, rows]) => {
      const batch = rows.slice(0, perSite);
      let saved = 0;
      let photos = 0;
      let buffer: Photos[] = [];
      const flush = async () => {
        await savePhotos(db, buffer);
        saved += buffer.length;
        buffer = [];
      };
      for (const r of batch) {
        if (isBlocked(r.source_url)) break;
        const page = (await checkListing(r.source_url)) as { state: string; photos: string[] };
        if (page.state !== 'alive') continue; // silinibsə, növbəti yoxlama bazadan da siləcək
        buffer.push({ item_id: r.id, urls: page.photos });
        photos += page.photos.length;
        if (buffer.length >= 20) await flush();
      }
      await flush();
      console.log(`   ${host}: ${saved} elan, ${photos} şəkil (${rows.length - saved} qalıb)${batch.length && isBlocked(batch[0].source_url) ? ', sayt sorğuları blokladı' : ''}`);
    }),
  );
}
