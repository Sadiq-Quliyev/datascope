/** Bütün elanların şəkillərini bir dəfəyə yığır: npm run photos. Yarıda dayandırılsa, növbəti dəfə qaldığı yerdən davam edir. */
import { createClient } from '@supabase/supabase-js';
import { fillPhotos } from './listing-photos';

const url = process.env.SUPABASE_URL?.trim();
const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if (!url || !key) {
  console.error('.env.import faylında SUPABASE_URL və SUPABASE_SERVICE_ROLE_KEY lazımdır.');
  process.exit(1);
}
const perSite = Number(process.argv[2]) || Infinity;
console.log('Şəkillər yığılır (hər elan üçün təxminən 2 saniyə)...');
fillPhotos(createClient(url, key, { auth: { persistSession: false } }), perSite).catch((err) => {
  console.error(`XƏTA: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
