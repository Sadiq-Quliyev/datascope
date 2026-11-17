/**
 * Rəsmi API-dən (və ya JSON faylından) elanları Supabase "listings" cədvəlinə yükləyir.
 *
 * İstifadə:
 *   1) ".env.import.example" faylını ".env.import" adı ilə kopyalayıb doldurun
 *   2) npm run import                 → LISTINGS_API_URL ünvanından oxuyur
 *      npm run import -- data.json    → lokal JSON faylından oxuyur
 *
 * VACİB: SUPABASE_SERVICE_ROLE_KEY gizli açardır. Onu heç vaxt brauzer koduna,
 * ".env.local" faylına və ya GitHub-a yazmayın. Bu skript yalnız öz kompüterinizdə
 * və ya serverdə işləməlidir.
 *
 * Node.js 20.6 və ya daha yeni versiya tələb olunur.
 */
import { readFile } from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, LISTINGS_API_URL, LISTINGS_API_KEY, LISTINGS_SOURCE } = process.env;

if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('SUPABASE_URL və SUPABASE_SERVICE_ROLE_KEY ".env.import" faylında olmalıdır.');
  process.exit(1);
}

const CATEGORIES = ['cars', 'realestate', 'electronics', 'guitars'];

/* ------------------------------------------------------------------ */
/* BU FUNKSİYANI ÖZ API-NİZƏ UYĞUNLAŞDIRIN                              */
/* ------------------------------------------------------------------ */
/**
 * API-dən gələn bir elanı "listings" cədvəlinin sətrinə çevirir.
 * Sol tərəf cədvəlin sütunlarıdır, sağ tərəfdə öz API-nizin sahə adlarını yazın.
 * Uyğun olmayan elan üçün null qaytarın, o elan buraxılacaq.
 *
 * Mənbədə olmayan sahələri (reytinq, rəy sayı, etibarlılıq) 0 saxlayın:
 * sayt bu halda "Hələ rəy yoxdur" göstərir, uydurma rəqəm göstərmir.
 */
function mapListing(raw) {
  const category = raw.category;
  if (!CATEGORIES.includes(category)) return null;
  if (!raw.id || !raw.title || !Number.isFinite(Number(raw.price))) return null;

  return {
    id: `${LISTINGS_SOURCE ?? 'api'}-${raw.id}`,
    category,
    title: String(raw.title),
    subtitle: raw.subtitle ?? '',
    brand: raw.brand ?? '',
    price: Number(raw.price), // AZN
    price_unit: raw.deal === 'rent' ? '/ay' : null,
    city: raw.city ?? '',
    rating: Number(raw.rating ?? 0),
    reviews: Number(raw.reviews ?? 0),
    reliability: Number(raw.reliability ?? 0),
    // cars: L/100km, realestate: m², electronics və guitars: 0–100 bal
    metric: Number(raw.metric ?? 0),
    specs: Array.isArray(raw.specs) ? raw.specs : [], // [{ label, value }]
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    sentiment: raw.sentiment ?? { positive: 0, neutral: 0, negative: 0 },
    pros: Array.isArray(raw.pros) ? raw.pros : [],
    cons: Array.isArray(raw.cons) ? raw.cons : [],
    hue: Number(raw.hue ?? 210),
    deal: raw.deal === 'rent' || raw.deal === 'sale' ? raw.deal : null,
    rooms: raw.rooms ? Number(raw.rooms) : null,
    source: LISTINGS_SOURCE ?? 'api',
    source_url: raw.url ?? null,
    updated_at: new Date().toISOString(),
  };
}

/** API cavabından elanlar massivini çıxarır. Cavabın quruluşuna görə dəyişin. */
function extractList(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.results)) return payload.results;
  throw new Error('Cavabda elanlar massivi tapılmadı. extractList funksiyasını API-nizə uyğunlaşdırın.');
}
/* ------------------------------------------------------------------ */

async function loadRaw() {
  const file = process.argv[2];
  if (file) {
    console.log(`Fayl oxunur: ${file}`);
    return extractList(JSON.parse(await readFile(file, 'utf8')));
  }
  if (!LISTINGS_API_URL) {
    throw new Error('Nə fayl verilib, nə də LISTINGS_API_URL təyin olunub.');
  }
  console.log(`API-dən oxunur: ${LISTINGS_API_URL}`);
  const res = await fetch(LISTINGS_API_URL, {
    headers: LISTINGS_API_KEY ? { Authorization: `Bearer ${LISTINGS_API_KEY}`, Accept: 'application/json' } : { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`API xətası: ${res.status} ${res.statusText}`);
  return extractList(await res.json());
}

async function main() {
  const raw = await loadRaw();
  const rows = raw.map(mapListing).filter(Boolean);
  console.log(`${raw.length} elan oxundu, ${rows.length} elan yararlıdır.`);
  if (rows.length === 0) return;

  const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
  const CHUNK = 500;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { error } = await db.from('listings').upsert(rows.slice(i, i + CHUNK), { onConflict: 'id' });
    if (error) throw new Error(`Yazma xətası: ${error.message}`);
    console.log(`Yazıldı: ${Math.min(i + CHUNK, rows.length)} / ${rows.length}`);
  }
  console.log('Hazırdır.');
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
