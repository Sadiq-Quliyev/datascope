/**
 * turbo.az, bina.az, tap.az və lalafo.az saytlarının açıq elan səhifələrindən elanları toplayır
 * və admin panelindəki "Cədvəldən yüklə" pəncərəsinin qəbul etdiyi CSV faylını yaradır.
 *
 * İstifadə:   npm run scrape              → data/real-elanlar.csv
 *             npm run scrape -- fayl.csv  → başqa fayl adı
 *
 * Yalnız elanın özü haqqında məlumat götürülür: başlıq, qiymət, şəhər, əsas göstəricilər,
 * orijinal elanın linki və şəkillərinin linkləri. Satıcının adı, telefonu və təsviri GÖTÜRÜLMÜR.
 * scripts/sync-listings.ts bu fayldakı scrapeAll()-dan istifadə edib bazanı avtomatik yeniləyir.
 * Saytları yükləməmək üçün sorğular arasında fasilə var. Elanlar tez köhnəlir:
 * faylı yükləməzdən əvvəl yenidən işə salın.
 *
 * Node.js 18 və ya daha yeni versiya tələb olunur (daxili fetch).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const DELAY_MS = 1500;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Mağaza saytları: proqram olduğumuzu açıq bildiririk, royal.az tez-tez sorğuya 429 qaytardığı üçün fasilə uzundur */
const SHOPS = { 'promusic.az': DELAY_MS, 'royal.az': 5000 };
const delayFor = (host) => SHOPS[host] ?? DELAY_MS;
const headersFor = (host) => ({ 'User-Agent': host in SHOPS ? 'listing-sync/1.0 (automated)' : UA, 'Accept-Language': 'az,en;q=0.8' });

const TIMEOUT_MS = 30_000; // cavab verməyən sayt bütün sinxronizasiyanı dayandırmasın

/** Bizi bloklayan (403/429) saytlar: bu işləmədə onlara daha sorğu göndərilmir */
const blocked = new Set();
const noteBlock = (url, status) => {
  if (status === 403 || status === 429) blocked.add(new URL(url).host);
};

async function get(url) {
  const { host } = new URL(url);
  if (blocked.has(host)) throw new Error(`${host} sorğuları bloklayıb, bu dəfə ötürülür`);
  await sleep(delayFor(host));
  const load = () => fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: headersFor(host) });
  // Yalnız şəbəkə xətasında bir dəfə təkrar cəhd; saytın cavabı (403 və s.) təkrarlanmır
  let res = await load().catch(() => sleep(5000).then(load));
  // Mağaza nə qədər gözləməyi özü deyirsə (Retry-After), gözləyib bir dəfə təkrar soruşuruq
  const wait = Number(res.headers.get('retry-after'));
  if (res.status === 429 && host in SHOPS && wait > 0 && wait <= 120) {
    await sleep((wait + 15) * 1000);
    res = await load();
  }
  noteBlock(url, res.status);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.text();
}

function nextData(html) {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  return m ? JSON.parse(m[1]) : null;
}

const decode = (s) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();

/** "26 800 ₼", "≈ 39 900 ₼" → 26800; manatda deyilsə null */
function manat(text) {
  if (!/₼|AZN|manat/i.test(text)) return null;
  const n = Number(text.replace(/[^\d.,]/g, '').replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

const TWO_WORD_MAKES = ['Land Rover', 'Alfa Romeo', 'Aston Martin', 'Great Wall', 'Rolls Royce', 'Mercedes-Benz'];
const makeOf = (title) => TWO_WORD_MAKES.find((m) => title.startsWith(m)) ?? title.split(/\s+/)[0];

/* ------------------------------------------------------------------ */
/* Mənbələr                                                            */
/* ------------------------------------------------------------------ */

/** turbo.az: avtomobil elanlarının siyahı səhifələri (məlumat HTML kartlardadır) */
async function turbo(pages = 2) {
  const out = [];
  for (let page = 1; page <= pages; page++) {
    let html;
    try {
      html = await get(`https://turbo.az/autos?page=${page}`);
    } catch (err) {
      if (out.length === 0) throw err;
      break; // əvvəlki səhifələrdən toplananlar itməsin
    }
    const cards = html.split('class="products-i js-viewed-card').slice(1);
    for (const card of cards) {
      const id = card.match(/data-ad-id="(\d+)"/)?.[1];
      const href = card.match(/class="products-i__link"[^>]*href="([^"]+)"/)?.[1];
      const price = manat(decode(card.match(/products-i__price[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? ''));
      const name = decode(card.match(/products-i__name[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? '');
      const attrs = decode(card.match(/products-i__attributes[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? '');
      const when = decode(card.match(/products-i__datetime[^>]*>([\s\S]*?)<\/div>/)?.[1] ?? '');
      const img = card.match(/<img[^>]*\ssrc="(https:\/\/[^"]+)"/)?.[1] ?? '';
      if (!id || !href || !price || !name) continue;
      const [year, engine, km] = attrs.split(',').map((x) => x.trim());
      const specs = [year && `İl: ${year}`, engine && `Mühərrik: ${engine}`, km && `Yürüş: ${km}`].filter(Boolean);
      out.push({
        kateqoriya: 'Avtomobil',
        başlıq: name,
        qısa_təsvir: attrs,
        brend: makeOf(name),
        qiymət: price,
        // "Sifarişlə" şəhər deyil: xaricdən gətirilən maşındır
        şəhər: when.includes(',') && !/sifari/i.test(when) ? when.split(',')[0].trim() : '',
        xüsusiyyətlər: specs.join('; '),
        açar_sözlər: 'turbo.az',
        mənbə_link: `https://turbo.az${href}`,
        şəkil_link: img,
        id: `turbo-${id}`,
      });
    }
  }
  return out;
}

/** bina.az: siyahı səhifələri brauzerdə yüklənir, ona görə ən yeni elanlar sitemap-dan götürülür */
async function bina(limit = 40) {
  const index = await get('https://bina.azstatic.com/uploads/sitemaps/sitemap_items.xml');
  const maps = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  // Sitemap tarixə görə sıralanmayıb: bütün id-ləri yığıb ən böyüklərini (ən yeni elanları) götürürük
  const ids = [];
  for (const map of maps) for (const m of (await get(map)).matchAll(/bina\.az\/items\/(\d+)/g)) ids.push(Number(m[1]));
  const urls = [...new Set(ids)]
    .sort((a, b) => b - a)
    .slice(0, limit * 2)
    .map((id) => `https://bina.az/items/${id}`);
  const out = [];
  for (const url of urls) {
    if (out.length >= limit) break;
    let item;
    try {
      const apollo = nextData(await get(url))?.props?.pageProps?.apolloState ?? {};
      item = Object.entries(apollo).find(([k]) => k.startsWith('Item:'))?.[1];
    } catch (err) {
      // Bloklanıbsa qalan elanları sınamağın mənası yoxdur; jurnalda "0" yox, səbəb yazılsın
      if (blocked.has('bina.az')) {
        if (out.length === 0) throw err;
        break;
      }
      continue;
    }
    if (!item || item.state !== 'PUBLISHED' || item.isPaidDaily || item.price?.currency !== 'AZN' || !item.price?.total) continue;
    const meta = item.metaTags?.find((t) => t.name === 'title')?.content ?? '';
    // "3 otaqlı yeni tikili — 100 m² — Elmlər Akademiyası m., Bakı, Azərbaycan (6565470)"
    const parts = meta.replace(/\s*\(\d+\)\s*$/, '').split(' — ');
    const place = (parts[2] ?? '').replace(/,\s*Azərbaycan$/, '');
    const city = place.split(',').pop()?.trim() ?? '';
    const district = place.split(',')[0]?.trim() ?? '';
    const area = item.area?.value ?? 0;
    const specs = [
      area && `Sahə: ${area} ${item.area.units ?? 'm²'}`,
      item.rooms && `Otaq: ${item.rooms}`,
      item.floor && item.floors && `Mərtəbə: ${item.floor} / ${item.floors}`,
      `Kupça: ${item.hasBillOfSale ? 'var' : 'yoxdur'}`,
      `Təmir: ${item.hasRepair ? 'var' : 'yoxdur'}`,
    ].filter(Boolean);
    out.push({
      kateqoriya: 'Əmlak',
      başlıq: `${parts[0]}${district ? `, ${district}` : ''}`,
      qısa_təsvir: `${item.isLeased ? 'Kirayə' : 'Satılır'} · ${parts.slice(0, 2).join(' · ')}`,
      brend: district,
      qiymət: item.price.total,
      şəhər: city,
      elan_növü: item.isLeased ? 'kirayə' : 'satılır',
      otaq: item.rooms ?? '',
      göstərici: area || '',
      xüsusiyyətlər: specs.join('; '),
      açar_sözlər: ['bina.az', item.hasMortgage && 'ipoteka', item.hasRepair && 'təmirli'].filter(Boolean).join(', '),
      mənbə_link: `https://bina.az/items/${item.id}`,
      şəkil_link: item.photos?.[0]?.f660x496 ?? item.photos?.[0]?.full ?? '',
      şəkillər: (item.photos ?? []).map((p) => p.full ?? p.f660x496),
      id: `bina-${item.id}`,
    });
  }
  return out;
}

/** tap.az: elanlar səhifənin Apollo keşindədir */
async function tap(path, kateqoriya, { filter, exclude, minPrice = 0, limit = 30 } = {}) {
  const apollo = nextData(await get(`https://tap.az${path}`))?.props?.pageProps?.apolloState ?? {};
  const out = [];
  for (const [key, ad] of Object.entries(apollo)) {
    if (!key.startsWith('Ad:') || ad.status !== 'APPROVED' || !ad.price || !ad.title) continue;
    if (filter && !filter.test(ad.title)) continue;
    if (exclude && exclude.test(ad.title)) continue;
    if (ad.price < minPrice) continue;
    const sub = ad.path.split('/')[3] ?? '';
    const year = kateqoriya === 'Avtomobil' ? ad.title.match(/,\s*(\d{4}) il/)?.[1] : '';
    out.push({
      kateqoriya,
      başlıq: ad.title,
      qısa_təsvir: `tap.az · ${sub.replace(/-/g, ' ')}`,
      brend: kateqoriya === 'Avtomobil' ? makeOf(ad.title) : '',
      xüsusiyyətlər: year ? `İl: ${year}` : '',
      qiymət: ad.price,
      şəhər: ad.region ?? '',
      açar_sözlər: ['tap.az', sub.replace(/-/g, ' ')].filter(Boolean).join(', '),
      mənbə_link: `https://tap.az${ad.path}`,
      şəkil_link: (ad['photo({"source":"DESKTOP"})'] ?? ad.photo)?.url ?? '',
      id: `tap-${ad.legacyResourceId}`,
    });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * tap.az bölməsində söz üzrə axtarış: hər söz bir sorğu və 30-a qədər elandır.
 * Belə səhifələr tap.az-ın öz sitemap-ındadır (suggestions.xml); robots.txt-nin qadağan etdiyi "/new" işlədilmir.
 */
async function tapWords(path, kateqoriya, words, options = {}) {
  const out = new Map();
  for (const word of words) {
    let found;
    try {
      found = await tap(`${path}?${new URLSearchParams({ 'q[keywords]': word })}`, kateqoriya, options);
    } catch (err) {
      if (out.size === 0) throw err;
      break; // əvvəlki sözlərlə toplananlar itməsin
    }
    for (const row of found) out.set(row.id, row);
  }
  return [...out.values()];
}

/** tap.az əmlak: kirayə/satış, otaq sayı və sahə başlıqda yazılır ("2-otaqlı yeni tikili kirayə verilir, ..., 100 m²") */
async function tapHomes(path, words) {
  const rows = words ? await tapWords(path, 'Əmlak', words) : await tap(path, 'Əmlak');
  return rows
    .map((row) => {
      const rent = /kirayə|icarə/i.test(row.başlıq);
      return {
        ...row,
        elan_növü: rent ? 'kirayə' : 'satılır',
        otaq: row.başlıq.match(/(\d+)-otaqlı/)?.[1] ?? '',
        göstərici: row.başlıq.match(/(\d+(?:[.,]\d+)?)\s*m²/)?.[1] ?? '',
      };
    })
    // Saytda kirayə aylıq göstərilir: çox ucuz kirayə (xüsusən bağ evi) günlükdür, çox bahası isə səhvən belə yazılmış satışdır
    .filter((row) => {
      if (row.elan_növü === 'satılır') return row.qiymət >= 5000;
      return row.qiymət >= (/bağ evi/i.test(row.başlıq) ? 500 : 200) && row.qiymət <= 30000;
    });
}

/** lalafo.az: elanlar React Query keşindədir */
async function lalafo(alias, kateqoriya, { filter, exclude, limit = 30 } = {}) {
  const data = nextData(await get(`https://lalafo.az/azerbaijan/${alias}`));
  const query = data?.props?.pageProps?.dehydratedState?.queries?.find((q) => q.queryKey?.[0] === 'listingFeed');
  const items = query?.state?.data?.pages?.flatMap((p) => p.items ?? []) ?? [];
  const out = [];
  for (const ad of items) {
    if (!ad.title || !ad.price || ad.currency !== 'AZN' || !ad.url) continue;
    if (filter && !filter.test(ad.title)) continue;
    if (exclude && exclude.test(ad.title)) continue;
    out.push({
      kateqoriya,
      başlıq: ad.title,
      qısa_təsvir: `lalafo.az · ${ad.ad_label ?? ''}`.replace(/ · $/, ''),
      brend: '',
      qiymət: ad.price,
      şəhər: ad.city ?? '',
      açar_sözlər: ['lalafo.az', ad.ad_label?.toLowerCase()].filter(Boolean).join(', '),
      mənbə_link: `https://lalafo.az${ad.url}`,
      şəkil_link: (ad.images?.find((i) => i.is_main) ?? ad.images?.[0])?.thumbnail_url ?? '',
      şəkillər: (ad.images ?? []).map((i) => i.original_url ?? i.thumbnail_url),
      id: `lalafo-${ad.id}`,
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** Bir mənbənin bir neçə siyahısını birləşdirir; yarıda xəta olsa, toplananlar qalır */
async function collect(lists, read) {
  const out = new Map();
  for (const list of lists) {
    let rows;
    try {
      rows = await read(list);
    } catch (err) {
      if (/HTTP 404/.test(err.message)) continue; // mağaza bu bölməni silib və ya adını dəyişib
      if (out.size === 0) throw err;
      break;
    }
    for (const row of rows) out.set(row.id, row);
  }
  return [...out.values()];
}

/** promusic.az: məhsullar __NEXT_DATA__-dadır, hər siyahıda ilk 30 məhsul gəlir, ona görə kiçik alt bölmələr oxunur */
const promusic = (lists) =>
  collect(lists, async (slug) => {
    const products = nextData(await get(`https://promusic.az/product-list/${slug}`))?.props?.pageProps?.productData?.data ?? [];
    // Bölmənin adı yalnız birinci məhsulda yazılır
    const type = products.find((p) => p.category?.name)?.category.name ?? '';
    return products
      .filter((p) => p.title && p.slug && p.price > 0 && p.qty > 0 && !p.is_order)
      .map((p) => {
        const off = Number(p.discount) || 0;
        // discount_type "1": manatla endirim, başqa dəyər: faizlə; saytda göstərilən son qiymət belə hesablanır
        const price = !p.discount_type ? p.price : String(p.discount_type) === '1' ? p.price - off : p.price * (1 - off / 100);
        return {
          kateqoriya: 'Musiqi alətləri',
          başlıq: p.title.trim(),
          qısa_təsvir: ['promusic.az', type].filter(Boolean).join(' · '),
          brend: p.brand?.name ?? '',
          qiymət: Math.round(price * 100) / 100,
          şəhər: 'Bakı',
          açar_sözlər: ['promusic.az', type.toLocaleLowerCase('az')].filter(Boolean).join(', '),
          mənbə_link: `https://promusic.az/${p.slug}`,
          şəkil_link: p.image ?? '',
          id: `promusic-${p.id}`,
        };
      });
  });

/** royal.az (Shopify): kolleksiya səhifəsindəki "collection_viewed" məlumatında məhsulların adı, markası və son qiyməti var */
const royal = (lists) =>
  collect(lists, async (path) => {
    const html = (await get(`https://royal.az/collections/${path}`)).replace(/\\"/g, '"').replace(/\\\//g, '/');
    const start = html.indexOf('"productVariants":[', html.indexOf('collection_viewed'));
    if (start < 0) return [];
    // Massivin sonunu mötərizələri sayaraq tapırıq (sətirlərin içindəkilər sayılmır)
    const from = start + '"productVariants":'.length;
    let depth = 0;
    let quoted = false;
    let end = from;
    for (; end < html.length; end++) {
      const ch = html[end];
      if (ch === '"') quoted = !quoted;
      else if (!quoted && ch === '[') depth++;
      else if (!quoted && ch === ']' && --depth === 0) break;
    }
    const found = html.slice(from, end + 1).matchAll(/\{"price":\{"amount":([\d.]+),"currencyCode":"AZN"\},"product":\{"title":"(.*?)","vendor":"(.*?)","id":"(\d+)".*?"url":"([^"?]+)[^"]*","type":"(.*?)"\}.*?"image":\{"src":"([^"]*)"/g);
    return [...found]
      .filter(([, amount]) => Number(amount) > 0)
      .map(([, amount, title, vendor, id, url, type, image]) => ({
        kateqoriya: 'Musiqi alətləri',
        başlıq: decode(title),
        qısa_təsvir: ['royal.az', decode(type)].filter(Boolean).join(' · '),
        brend: decode(vendor),
        qiymət: Number(amount),
        şəhər: 'Bakı',
        açar_sözlər: ['royal.az', decode(type).toLocaleLowerCase('az')].filter(Boolean).join(', '),
        mənbə_link: `https://royal.az${url}`,
        şəkil_link: image.startsWith('//') ? `https:${image}` : image,
        id: `royal-${id}`,
      }));
  });

/** Nuxt-un __NUXT_DATA__ formatını (indekslərlə bağlanmış massiv) adi obyektə çevirir */
function nuxtData(html) {
  const m = html.match(/<script[^>]*id="__NUXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) return null;
  const arr = JSON.parse(m[1]);
  const WRAPPERS = new Set(['Reactive', 'ShallowReactive', 'Ref', 'ShallowRef', 'EmptyRef', 'EmptyShallowRef', 'NuxtError', 'Set', 'Map', 'Date']);
  const memo = new Map();
  const resolve = (i) => {
    if (memo.has(i)) return memo.get(i);
    const v = arr[i];
    let out = v;
    if (Array.isArray(v)) {
      if (v.length === 2 && typeof v[0] === 'string' && WRAPPERS.has(v[0])) out = resolve(v[1]);
      else {
        out = [];
        memo.set(i, out);
        v.forEach((x) => out.push(typeof x === 'number' ? resolve(x) : x));
      }
    } else if (v && typeof v === 'object') {
      out = {};
      memo.set(i, out);
      for (const [k, x] of Object.entries(v)) out[k] = typeof x === 'number' ? resolve(x) : x;
    }
    memo.set(i, out);
    return out;
  };
  return resolve(0);
}

const CITIES = ['Bakı', 'Şəki', 'Qəbələ', 'Quba', 'Qusar', 'Lənkəran', 'Gəncə', 'Şamaxı', 'Naxçıvan', 'Qobustan', 'Şuşa', 'Xınalıq', 'Zaqatala', 'Mingəçevir', 'Sumqayıt'];
const AZ_MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
const azDate = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getDate()} ${AZ_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
};

/** iTicket.az: konsert, teatr, kino, turlar. Qiymət ən ucuz biletdir. */
async function iticket(slug, kateqoriya, { label, limit = 20 } = {}) {
  const data = nuxtData(await get(`https://iticket.az/events/${slug}`));
  const responses = Object.entries(data?.data ?? {})
    .filter(([k]) => k.includes('/events') && k.includes(`"category_slug":"${slug}"`))
    .map(([, v]) => v?.response?.events?.data ?? []);
  const events = responses.flat();
  const out = [];
  for (const ev of events) {
    if (!ev?.name || !ev.slug || !(ev.min_price > 0) || ev.external_url) continue;
    const venue = (ev.venues ?? []).map((v) => v.name).filter(Boolean).join(', ');
    const when = azDate(ev.event_starts_at);
    const specs = [
      when && `Tarix: ${when}`,
      venue && `Məkan: ${venue}`,
      ev.max_price > ev.min_price ? `Bilet: ${ev.min_price}–${ev.max_price} AZN` : `Bilet: ${ev.min_price} AZN`,
      ev.age_limit && `Yaş həddi: ${ev.age_limit}`,
    ].filter(Boolean);
    out.push({
      kateqoriya,
      başlıq: ev.name.replace(/[“”]/g, '"'),
      qısa_təsvir: [label, venue, when].filter(Boolean).join(' · '),
      brend: venue,
      qiymət: ev.min_price,
      // Turlar və muzeylər başqa şəhərlərdə də ola bilər (Şəki, Qəbələ...): yalnız adda görünən şəhəri yazırıq
      şəhər: slug === 'tourism' ? (CITIES.find((c) => `${ev.name} ${venue}`.includes(c)) ?? '') : 'Bakı',
      xüsusiyyətlər: specs.join('; '),
      açar_sözlər: ['iticket.az', label?.toLowerCase()].filter(Boolean).join(', '),
      mənbə_link: `https://iticket.az/events/${slug}/${ev.slug}`,
      şəkil_link: ev.square_card_url ?? '',
      id: `iticket-${ev.id}`,
    });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Wolt: Bakıdakı restoranlar. Qiymət restoranın Wolt-da göstərilən yeməklərinin orta qiymətidir,
 * reytinq Wolt istifadəçilərinin qiymətləndirməsidir (10 ballıq → 5 ballıq).
 */
async function wolt(limit = 30) {
  await sleep(DELAY_MS);
  const res = await fetch('https://consumer-api.wolt.com/v1/pages/restaurants?lat=40.4093&lon=49.8671', { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`Wolt: HTTP ${res.status}`);
  const page = await res.json();
  const venues = (page.sections ?? [])
    .flatMap((s) => s.items ?? [])
    // Bölmə elementinin şəkli restoranın üz şəklidir (venue.brand_image isə loqodur)
    .map((i) => i.venue && { ...i.venue, cover: i.image?.url })
    .filter((v) => v && v.product_line === 'restaurant' && v.currency === 'AZN' && (v.rating?.volume ?? 0) >= 50 && v.venue_preview_items?.length)
    .sort((a, b) => b.rating.volume - a.rating.volume);
  const out = [];
  const brands = new Set();
  for (const v of venues) {
    // Eyni şəbəkənin bir neçə filialı olur: hər brenddən birini götürürük
    const brand = v.brand_image?.url ?? v.name;
    if (brands.has(brand)) continue;
    const prices = v.venue_preview_items.map((p) => p.price / 100).filter((p) => p > 0);
    if (!prices.length) continue;
    brands.add(brand);
    const avg = Math.round((prices.reduce((s, p) => s + p, 0) / prices.length) * 10) / 10;
    const rating = v.rating?.score ? Math.round((v.rating.score / 2) * 10) / 10 : 0;
    const district = (v.address ?? '').split(',')[0].trim();
    const specs = [
      `Orta yemək qiyməti: ${avg} AZN`,
      `Menyudan: ${v.venue_preview_items
        .slice(0, 3)
        .map((p) => `${p.name.replace(/[;:]/g, ',')} (${p.price / 100} AZN)`)
        .join(', ')}`,
      v.estimate_range && `Çatdırılma: ${v.estimate_range} dəq`,
      v.address && `Ünvan: ${v.address.replace(/[;:]/g, ',')}`,
    ].filter(Boolean);
    out.push({
      kateqoriya: 'Restoran',
      başlıq: v.name,
      qısa_təsvir: ['Wolt', (v.tags ?? []).slice(0, 3).join(', '), district].filter(Boolean).join(' · '),
      brend: district,
      qiymət: avg,
      şəhər: 'Bakı',
      göstərici: rating || '',
      reytinq: rating || '',
      rəy_sayı: v.rating?.volume ?? '',
      xüsusiyyətlər: specs.join('; '),
      açar_sözlər: ['wolt', ...(v.tags ?? []).slice(0, 4)].join(', '),
      mənbə_link: `https://wolt.com/az/aze/baku/restaurant/${v.slug}`,
      şəkil_link: v.cover ?? v.brand_image?.url ?? '',
      id: `wolt-${v.id}`,
    });
    if (out.length >= limit) break;
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Toplama                                                             */
/* ------------------------------------------------------------------ */

const GUITAR = /gitar|guitar|fender|ibanez|epiphone|gibson/i;
const TAR = /(^|[^\p{L}])tar(lar|ı)?(?!\p{L})/iu;
const KAMANCHA = /kaman[cç]a/i;
const VIOLIN = /skripka|violin|violon/i;
/** Alış, xidmət, hesab artırma kimi elanlar məhsul deyil */
const NOT_PRODUCT = /alış|alışı|alisi|alıram|aliram|alırıq|aliriq|alın|xidmət|yüklən|yuklen|gift|kart|icarə|kiray/i;
/** Musiqi alətləri bölməsinə düşən, amma alət olmayan elanlar ("mikrofonlu nağara" alətdir, qalır) */
const NOT_INSTRUMENT = new RegExp(`${NOT_PRODUCT.source}|mi[kc]r[oa](f|ph)on(?!lu)|konnektor|dayağ|tutaca|kalonka|dinamik|futlyar|çexol|mikser|mikşer|səs kart|işıqlar|tədbir|\\bd?dj|monitor|çanadan|smeçok|balıq dərisi|dərs|kurs|təmir`, 'i');
/** Elektronika bölmələrindəki aksesuar və xidmətlər */
const NOT_DEVICE = /adapter|arxalıq|charger|çanta|backpack|cooler|soyuducu|xidmət|təmir|altlı[qğ]|kronşteyn|pult|kabel|çexol|üzlük|keyboard|klaviatura|pencil|stylus|qələm|ehtiyat|iptv|icarə|kiray/i;
const TV = /televizor|\btv\b/i;
const NOT_GAME = new RegExp(`${NOT_PRODUCT.source}|abun|servis|proşivka|balans|yazılma|hesab|təmir|plus deluxe|plus premium`, 'i');
const CONSOLE = /ps ?[2-5]|playstation|xbox|nintendo|switch|steam deck|oyun disk|joystick|dualsense/i;

/** Bundan az yazılan maaş günlükdür, saytda isə maaş aylıq göstərilir */
const MIN_SALARY = 200;

/** Yalnız alətlər: sim, çexol, kabel və digər aksesuar bölmələri götürülmür */
const PROMUSIC_LISTS = [
  '44-klassik-gitara', 'elektro-klassik', '43-klassik-gitara', 'st-gitara', 't-gitara', 'lp-gitara', 'sg-gitara', 'jm-gitara1', 'js-gitara', 'es-gitara',
  'elektro-akustik-gitara', '41-akustik-gitara', '40-akustik-gitara', '38-akustik-gitara', '36-akustik-gitara', 'bass-gitaralar', 'soprano', 'konsert', 'tenor',
  'pianolar', 'sehne-pianolari', 'Royal', 'sintezatorlar', 'elektron-barabanlar', 'akustik-barabanlar', 'kajon', 'djembe', 'akustik-skripka', 'elektro-skripka',
  'violoncel', 'viola', 'saksofonlar', 'trampet', 'fleyta', 'harmonika', 'melodika', 'elektron-nefes-aletleri',
];
const ROYAL_LISTS = [
  'klassik-gitaralar', 'klassik-gitaralar?page=2', 'akustik-gitaralar', 'akustik-gitaralar?page=2', 'elektro-gitaralar', 'elektro-gitaralar?page=2', 'bass-gitaralar',
  'ukulele', 'elektron-piano', 'elektron-piano?page=2', 'akustik-piano', 'akustik-royallar', 'sintezatorlar', 'elektron-drum', 'skripkalar', 'violoncel-satisi',
  'milli-al%C9%99tl%C9%99r', 'tar', 'kamanca', 'nagaralar', 'saksafon', 'klarinet', 'truba', 'fleytalar',
];

/** Mənzil başlığında rayon, metro və otaq sayı yazılır */
const HOME_WORDS = ['yasamal', 'nerimanov', 'nesimi', 'xetai', 'ehmedli', 'elmler', 'genclik', 'xirdalan', 'sumqayit', 'gence', '1 otaqli', '2 otaqli', '3 otaqli', 'kohne tikili'];

const JOBS = [
  ['turbo.az avtomobillər', () => turbo(8)],
  ['bina.az əmlak', () => bina(40)],
  ['tap.az avtomobillər', () => tap('/elanlar/neqliyyat/avtomobiller', 'Avtomobil')],
  ['tap.az avtomobil markaları', () => tapWords('/elanlar/neqliyyat/avtomobiller', 'Avtomobil', ['mercedes', 'bmw', 'hyundai', 'toyota', 'kia', 'chevrolet', 'vaz'])],
  ['tap.az mənzillər', () => tapHomes('/elanlar/dasinmaz-emlak/menziller')],
  ['tap.az kirayə mənzillər', () => tapHomes('/elanlar/dasinmaz-emlak/menziller', ['kiraye', 'kiraye 1 otaqli', 'kiraye 2 otaqli', 'kiraye 3 otaqli'])],
  ['tap.az mənzil axtarışı', () => tapHomes('/elanlar/dasinmaz-emlak/menziller', HOME_WORDS)],
  ['tap.az həyət evləri', () => tapHomes('/elanlar/dasinmaz-emlak/heyet-evleri')],
  ['tap.az həyət evi axtarışı', () => tapHomes('/elanlar/dasinmaz-emlak/heyet-evleri', ['bag evi', 'masazir', 'mastaga', 'bineqedi', 'sumqayit'])],
  ['tap.az obyekt və ofislər', () => tapHomes('/elanlar/dasinmaz-emlak/obyektler-ve-ofisler')],
  ['tap.az noutbuklar', () => tap('/elanlar/elektronika/noutbuklar', 'Elektronika', { exclude: NOT_DEVICE })],
  ['tap.az noutbuk markaları', () => tapWords('/elanlar/elektronika/noutbuklar', 'Elektronika', ['lenovo', 'hp', 'asus', 'acer', 'macbook'], { exclude: NOT_DEVICE })],
  ['tap.az telefonlar', () => tap('/elanlar/elektronika/telefonlar', 'Elektronika')],
  ['tap.az telefon markaları', () => tapWords('/elanlar/elektronika/telefonlar', 'Elektronika', ['iphone', 'samsung', 'xiaomi', 'honor'], { exclude: NOT_DEVICE })],
  ['tap.az planşetlər', () => tap('/elanlar/elektronika/plansetler', 'Elektronika', { exclude: NOT_DEVICE })],
  ['tap.az kompüterlər', () => tap('/elanlar/elektronika/komputerler', 'Elektronika', { exclude: NOT_DEVICE })],
  ['tap.az televizorlar', () => tap('/elanlar/elektronika/televizor-ve-aksesuarlar', 'Elektronika', { filter: TV, exclude: NOT_DEVICE })],
  ['tap.az audio və video', () => tap('/elanlar/elektronika/audio-video', 'Elektronika', { exclude: NOT_DEVICE })],
  ['tap.az smart saatlar', () => tap('/elanlar/elektronika/smart-saat-ve-qolbaqlar', 'Elektronika', { exclude: NOT_DEVICE })],
  ['lalafo.az noutbuklar', () => lalafo('kompyutery/noutbuklar', 'Elektronika', { limit: 10 })],
  ['tap.az musiqi alətləri', () => tap('/elanlar/hobbi-ve-asude/musiqi-aletleri', 'Musiqi alətləri', { exclude: NOT_INSTRUMENT })],
  ['tap.az musiqi axtarışı', () => tapWords('/elanlar/hobbi-ve-asude/musiqi-aletleri', 'Musiqi alətləri', ['gitara', 'piano', 'sintezator', 'nagara', 'tar'], { exclude: NOT_INSTRUMENT })],
  ['lalafo.az musiqi alətləri', () => lalafo('muzykalnye-instrumenty', 'Musiqi alətləri', { exclude: NOT_INSTRUMENT })],
  ['lalafo.az gitara axtarışı', () => lalafo('q-gitara', 'Musiqi alətləri', { filter: GUITAR, exclude: NOT_PRODUCT })],
  ['lalafo.az piano axtarışı', () => lalafo('q-piano', 'Musiqi alətləri', { limit: 15, exclude: NOT_INSTRUMENT })],
  ['lalafo.az sintezator axtarışı', () => lalafo('q-sintezator', 'Musiqi alətləri', { limit: 15, exclude: NOT_INSTRUMENT })],
  ['lalafo.az nağara axtarışı', () => lalafo('q-nağara', 'Musiqi alətləri', { limit: 15, exclude: NOT_INSTRUMENT })],
  ['lalafo.az tar axtarışı', () => lalafo('q-tar', 'Musiqi alətləri', { filter: TAR, limit: 15, exclude: NOT_INSTRUMENT })],
  ['lalafo.az kamança axtarışı', () => lalafo('q-kamança', 'Musiqi alətləri', { filter: KAMANCHA, limit: 15, exclude: NOT_INSTRUMENT })],
  ['lalafo.az skripka axtarışı', () => lalafo('q-skripka', 'Musiqi alətləri', { filter: VIOLIN, limit: 15, exclude: NOT_INSTRUMENT })],
  ['lalafo.az oyun konsolları', () => lalafo('igrovye-pristavki', 'Oyun', { filter: CONSOLE, exclude: NOT_PRODUCT, limit: 25 })],
  ['tap.az oyunlar', () => tapWords('/elanlar/elektronika/oyunlar-ve-programlar', 'Oyun', ['playstation', 'ps5', 'xbox', 'nintendo'], { filter: CONSOLE, exclude: NOT_GAME })],
  ['tap.az geyim', () => tap('/elanlar/sexsi-esyalar/geyim-ayaqqabilar', 'Geyim')],
  ['tap.az geyim axtarışı', () => tapWords('/elanlar/sexsi-esyalar/geyim-ayaqqabilar', 'Geyim', ['ayaqqabi', 'kurtka', 'palto', 'kostyum', 'don'])],
  ['lalafo.az geyim', () => lalafo('muzhskaya-odezhda', 'Geyim', { limit: 10 })],
  ['tap.az vakansiyalar', () => tap('/elanlar/is-elanlari/vakansiyalar', 'İş', { minPrice: MIN_SALARY })],
  ['tap.az vakansiya axtarışı', () => tapWords('/elanlar/is-elanlari/vakansiyalar', 'İş', ['satici', 'surucu', 'muhasib', 'operator', 'ofisiant'], { minPrice: MIN_SALARY })],
  ['lalafo.az vakansiyalar', () => lalafo('vacancii', 'İş', { limit: 15 })],
  ['iticket.az konsertlər', () => iticket('concerts', 'Film', { label: 'Konsert', limit: 15 })],
  ['iticket.az teatr', () => iticket('theatre', 'Film', { label: 'Teatr', limit: 10 })],
  ['iticket.az kino', () => iticket('cinema', 'Film', { label: 'Kino', limit: 10 })],
  ['iticket.az sirk', () => iticket('circus', 'Film', { label: 'Sirk', limit: 5 })],
  ['iticket.az turlar', () => iticket('tourism', 'Səyahət', { label: 'Tur', limit: 25 })],
  ['wolt restoranlar', () => wolt(30)],
  ['promusic.az musiqi alətləri', () => promusic(PROMUSIC_LISTS)],
  ['royal.az musiqi alətləri', () => royal(ROYAL_LISTS)],
];

const COLUMNS = ['kateqoriya', 'başlıq', 'qısa_təsvir', 'brend', 'qiymət', 'şəhər', 'elan_növü', 'otaq', 'göstərici', 'reytinq', 'rəy_sayı', 'etibarlılıq', 'xüsusiyyətlər', 'açar_sözlər', 'üstünlüklər', 'çatışmazlıqlar', 'mənbə_link', 'şəkil_link', 'id'];

const cell = (v) => {
  const s = v === undefined || v === null ? '' : String(v).replace(/[\r\n]+/g, ' ');
  return /[";]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** "turbo.az avtomobillər" → "turbo": elan id-lərinin əvvəli ilə eynidir (turbo-123) */
const sourceOf = (label) => label.split(/[.\s]/)[0];

/**
 * Bütün mənbələrdən elanları toplayır.
 * failed: heç bir bölməsindən elan gəlməyən və ya bizi bloklayan mənbələr (sinxronizasiya onların köhnə elanlarına toxunmur).
 */
export async function scrapeAll(log = console.log) {
  const rows = [];
  const seen = new Set();
  const worked = new Set();
  const refused = new Set();
  for (const [label, run] of JOBS) {
    try {
      // Eyni elan bir səhifədə iki dəfə ola bilər (VIP bölməsində və siyahıda)
      const found = (await run()).filter((r) => !seen.has(r.id) && seen.add(r.id));
      rows.push(...found);
      if (found.length) worked.add(sourceOf(label));
      log(`${found.length ? '✓' : '!'} ${label}: ${found.length}`);
    } catch (err) {
      if (/HTTP (403|429)|bloklayıb/.test(err.message)) refused.add(sourceOf(label));
      log(`✗ ${label}: ${err.message}`);
    }
  }
  const sources = [...new Set(JOBS.map(([label]) => sourceOf(label)))];
  const failed = new Set(sources.filter((s) => !worked.has(s) || refused.has(s)));
  return { rows, failed, sources };
}

/** Admin panelinin "Cədvəldən yüklə" pəncərəsinin qəbul etdiyi CSV (Excel üçün BOM ilə) */
export function toCsv(rows) {
  return '\uFEFF' + [COLUMNS.join(';'), ...rows.map((r) => COLUMNS.map((c) => cell(r[c])).join(';'))].join('\r\n') + '\r\n';
}

// Birbaşa işə salınanda (npm run scrape) CSV faylı yaradılır
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = process.argv[2] ?? 'data/real-elanlar.csv';
  const { rows } = await scrapeAll();
  await mkdir(dirname(out), { recursive: true });
  await writeFile(out, toCsv(rows), 'utf8');
  console.log(`\n${rows.length} elan → ${out}`);
}

/* ------------------------------------------------------------------ */
/* Köhnə elanın hələ satışda olub-olmadığını yoxlamaq                  */
/* ------------------------------------------------------------------ */

// Elan səhifəsində "silinib / aktiv deyil" yazısı (sayt 404 qaytarmayıb boş səhifə göstərəndə)
// turbo.az (yoxlanılıb): satışdan çıxan elanda 200 qaytarır, səhifədə "status-message--expired" bloku və
// "Satışdan çıxarılıb" yazısı olur. tap.az və bina.az eyni şirkətindir, güman ki, eyni nişanı işlədir.
const GONE_TEXT = [
  /status-message--expired/,
  /Satışdan çıxarılıb/,
  /elan (silinib|silinmişdir|deaktiv|aktiv deyil|tapılmadı|bitib)/i,
  /bu elan (artıq )?(satılıb|silinib|aktiv deyil|mövcud deyil)/i,
  /объявление (удалено|снято|неактивно|не найдено)/i,
  /tədbir (bitib|başa çatıb)|satış (bitib|dayandırılıb)/i,
];

/** Elan səhifəsindəki bütün şəkillərin tam ölçülü linkləri. Yalnız şəkilləri səhifədən oxuna bilən saytlar üçün */
const PHOTOS = {
  'tap.az': (html) => {
    const ads = Object.entries(nextData(html)?.props?.pageProps?.apolloState ?? {}).filter(([k, v]) => k.startsWith('Ad:') && Array.isArray(v.photos));
    return ads[0]?.[1].photos.map((p) => p.url) ?? [];
  },
  // Tam ölçülü linklər yalnız elanın öz qalereyasındadır; kiçik ölçülərdə oxşar elanların şəkilləri də var
  'turbo.az': (html) => html.match(/https:\/\/turbo\.azstatic\.com\/uploads\/full\/[^"'&)\s]+/g) ?? [],
  'promusic.az': (html) => (nextData(html)?.props?.pageProps?.productData?.data?.images ?? []).map((p) => p.url),
};
const MAX_PHOTOS = 30;

/** Təkrarları və səhv linkləri atır */
export const cleanPhotos = (urls) => [...new Set(urls.filter((u) => /^https:\/\/\S+$/.test(u ?? '')))].slice(0, MAX_PHOTOS);

export const hasPhotoPage = (url) => new URL(url).host in PHOTOS;
export const isBlocked = (url) => blocked.has(new URL(url).host);

/**
 * Elanın öz səhifəsini açır. state: 'gone' (silinib/satılıb), 'alive' (hələ var) və ya 'unknown'
 * (sayt cavab vermədi, blokladı və s. — belə elanlara toxunulmur). photos: səhifədəki şəkillər.
 */
export async function checkListing(url) {
  const { host } = new URL(url);
  const page = await openListing(url, host);
  if (typeof page === 'string') return { state: page, photos: [] };
  let photos = [];
  try {
    photos = cleanPhotos(PHOTOS[host]?.(page.html) ?? []);
  } catch {
    // səhifənin quruluşu dəyişib: elan qalır, şəkilsiz
  }
  return { state: 'alive', photos };
}

async function openListing(url, host) {
  if (blocked.has(host)) return 'unknown';
  await sleep(delayFor(host));
  let res;
  try {
    res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS), headers: headersFor(host) });
  } catch {
    return 'unknown';
  }
  noteBlock(url, res.status);
  if (res.status === 404 || res.status === 410) return 'gone';
  if (res.status >= 300 && res.status < 400) {
    // Elan silinəndə sayt adətən ümumi siyahıya yönləndirir; yeni ünvanda elanın nömrəsi qalmırsa, elan yoxdur
    const to = res.headers.get('location') ?? '';
    const id = url.match(/(\d{4,})/)?.[1];
    if (to && id && !to.includes(id)) return 'gone';
    return 'unknown';
  }
  if (!res.ok) return 'unknown';
  const html = await res.text();
  return GONE_TEXT.some((re) => re.test(html)) ? 'gone' : { html };
}
