import { CATEGORIES, COUNTRIES, DATA_CATEGORIES, ITEMS, categoryCount, getCategory } from '../data/mockData';
import type {
  CategoryId,
  CategoryMeta,
  ChatSource,
  DataCategoryId,
  FilterChip,
  Filters,
  Item,
  ParsedQuery,
  QueryLang,
  Sentiment,
} from '../types';
import { fmtAZN, fmtMetric } from './format';

/* ------------------------------------------------------------------ */
/* Normallaşdırma                                                      */
/* ------------------------------------------------------------------ */

const FOLD: Record<string, string> = { ə: 'e', ı: 'i', ö: 'o', ü: 'u', ş: 's', ç: 'c', ğ: 'g', ё: 'е', â: 'a' };

/** Kiçik hərf + Azərbaycan diakritikasının sadələşdirilməsi ("kirayə" = "kiraye"). */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/̇/g, '')
    .replace(/[əıöüşçğёâ]/g, (ch) => FOLD[ch] ?? ch)
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(norm: string): string[] {
  return norm.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/**
 * Kök siyahısı ilə uyğunluq. Boşluqlu ifadələr mətndə axtarılır,
 * "=" ilə başlayanlar tam söz kimi, qalanları sözün əvvəli kimi yoxlanır.
 */
function makeMatcher(stems: string[]) {
  const prepared = stems.map((raw) => {
    const exact = raw.startsWith('=');
    const value = normalize(exact ? raw.slice(1) : raw);
    return { exact, value, phrase: value.includes(' ') };
  });
  return (norm: string, tokens: string[]): boolean =>
    prepared.some((p) =>
      p.phrase ? norm.includes(p.value) : tokens.some((t) => (p.exact ? t === p.value : t.startsWith(p.value))),
    );
}

/* ------------------------------------------------------------------ */
/* Lüğətlər (AZ / EN / RU)                                             */
/* ------------------------------------------------------------------ */

const CATEGORY_KEYWORDS: Record<CategoryId, string[]> = {
  cars: ['avtomobil', 'maşın', '=car', '=cars', '=auto', 'vehicle', 'машин', 'авто', 'автомобил', 'тачк'],
  realestate: [
    '=ev', 'evlər', '=evi', 'mənzil', 'əmlak', 'bağ evi', 'villa', 'apartment', '=flat', 'house', '=home', 'real estate',
    'квартир', '=дом', 'дома', 'недвижим', 'жиль',
  ],
  electronics: ['noutbuk', 'laptop', 'notebook', 'kompüter', 'elektronika', 'electronics', 'ноутбук', 'лэптоп', 'техник', 'macbook', 'макбук'],
  guitars: ['gitar', 'guitar', 'гитар'],
  games: ['video oyun', 'videooyun', 'video game', 'videogame', 'видеоигр', 'playstation', '=ps5'],
  movies: ['film', 'serial', 'movie', 'kino', 'фильм', 'сериал'],
  clothing: ['geyim', 'paltar', 'clothes', 'clothing', 'одежд'],
  jobs: ['iş elan', 'vakansiya', '=job', '=jobs', 'vacancy', 'ваканси', 'работ'],
  restaurants: ['restoran', 'restaurant', 'ресторан', 'kafe'],
  travel: ['səyahət', '=tur', 'travel', 'aviabilet', 'otel', 'hotel', 'путешеств', 'отел'],
};

const CATEGORY_MATCHERS = (Object.keys(CATEGORY_KEYWORDS) as CategoryId[]).map((id) => ({
  id,
  match: makeMatcher(CATEGORY_KEYWORDS[id]),
}));

const CITY_ALIASES: Record<string, string[]> = {
  Bakı: ['bakı', 'baku', 'баку'],
  Gəncə: ['gəncə', 'ganja', 'gandja', 'гянж', 'гяндж'],
  Sumqayıt: ['sumqayıt', 'sumgait', 'sumgayit', 'сумгаит', 'сумгайыт'],
  Naxçıvan: ['naxçıvan', 'nakhchivan', 'nakhichevan', 'нахчыван', 'нахичеван'],
  Xankəndi: ['xankəndi', 'khankendi', 'ханкенди'],
  İstanbul: ['istanbul', 'стамбул'],
};
const CITY_MATCHERS = Object.entries(CITY_ALIASES).map(([city, aliases]) => ({ city, match: makeMatcher(aliases) }));

const RENT = makeMatcher(['kirayə', 'icarə', '=rent', 'rental', 'renting', 'аренд', 'снять', 'сдается', 'сдаётся']);
const SALE = makeMatcher(['satılır', 'satış', 'satılıq', 'almaq', '=sale', '=buy', 'купить', 'продаж', 'продается']);
const LOW_FUEL = makeMatcher([
  'qənaət', 'az yanacaq', 'az sərf', 'az yandır', 'econom', 'fuel efficient', 'low fuel', 'low consumption',
  'эконом', 'малый расход', 'низкий расход', 'мало расход',
]);
const POSITIVE = makeMatcher([
  'müsbət', 'etibarlı', 'yaxşı rəy', 'ən yaxşı', 'yüksək reytinq', 'keyfiyyətli', 'reliable', '=best', 'top rated',
  'good review', 'надежн', 'надёжн', 'лучш', 'качествен',
]);
const CHEAP = makeMatcher(['ucuz', 'sərfəli', 'büdcə', 'cheap', 'budget', 'affordable', 'дешев', 'дешёв', 'недорог', 'бюджет']);
const MIN_WORDS = makeMatcher(['baha', 'yuxarı', '=artıq', 'dən çox', '=over', 'above', 'more than', 'at least', '=от', 'дороже', 'выше', 'больше']);
const MAX_WORDS = makeMatcher(['ucuz', 'qədər', 'aşağı', 'kimi', 'under', 'below', 'up to', 'less', '=max', '=до', 'дешевле', 'ниже', 'меньше']);

/** Rus/ingilis variantlarının bazadakı açar sözə çevrilməsi. */
const TERM_ALIASES: [string, string][] = [
  ['тойот', 'toyota'], ['хендай', 'hyundai'], ['хундай', 'hyundai'], ['киа', 'kia'], ['мерседес', 'mercedes'],
  ['шевроле', 'chevrolet'], ['форд', 'ford'], ['лада', 'lada'], ['нива', 'lada'], ['гибрид', 'hibrid'],
  ['hybrid', 'hibrid'], ['седан', 'sedan'], ['кроссовер', 'krossover'], ['crossover', 'krossover'], ['внедорож', 'suv'],
  ['jeep', 'suv'], ['cip', 'suv'], ['student', 'tələbə'], ['студент', 'tələbə'], ['gaming', 'oyun'], ['игров', 'oyun'],
  ['для игр', 'oyun'], ['office', 'ofis'], ['офис', 'ofis'], ['beginner', 'başlanğıc'], ['начина', 'başlanğıc'],
  ['новичк', 'başlanğıc'], ['фендер', 'fender'], ['ямаха', 'yamaha'], ['ибанез', 'ibanez'], ['эпифон', 'epiphone'],
  ['strat', 'stratocaster'], ['=tele', 'telecaster'], ['telecaster', 'telecaster'], ['новостро', 'yeni tikili'], ['new build', 'yeni tikili'],
  ['макбук', 'macbook'], ['леново', 'lenovo'], ['асус', 'asus'], ['центр', 'mərkəz'], ['center', 'mərkəz'],
  ['centre', 'mərkəz'], ['метро', 'metro'], ['metal', 'metal'], ['метал', 'metal'], ['рок', 'rok'], ['rock', 'rok'],
  ['premium', 'premium'], ['премиум', 'premium'], ['автомат', 'avtomat'], ['automatic', 'avtomat'],
];

function itemHaystack(item: Item): string {
  return normalize([item.title, item.brand, ...item.tags].join(' | '));
}

const HAYSTACKS = new Map<string, string>();

/** Bazadakı elanlarda keçən bütün sözlər: sorğudakı söz heç birində yoxdursa, belə elan yoxdur. */
let CORPUS: string[] = [];

const TITLE_STOP = new Set(['hybrid', 'standard', 'classic', 'player', 'modern', 'gaming', 'plus', 'vibe', 'legend', 'slim']);

/** Normallaşdırılmış açar söz → ekranda göstərilən forma. */
const TERM_LABELS = new Map<string, string>();

/** Bazadakı brend, model və teqlərdən yığılan açar söz lüğəti. */
let VOCAB: string[] = [];

interface Range {
  minPrice: number;
  maxPrice: number;
  minMetric: number;
  maxMetric: number;
}

const RANGES = new Map<string, Range>();
const groupKey = (i: Item) => `${i.category}:${i.deal ?? ''}`;

/**
 * Axtarış indekslərini cari ITEMS siyahısından yenidən qurur.
 * Canlı bazadan elanlar yüklənəndə (replaceItems-dən sonra) çağırılır.
 */
export function rebuildIndex(): void {
  HAYSTACKS.clear();
  TERM_LABELS.clear();
  RANGES.clear();
  const corpus = new Set<string>();
  for (const item of ITEMS) {
    const text = [item.title, item.subtitle, item.brand, item.city, ...item.tags, ...item.specs.map((x) => `${x.label} ${x.value}`)].join(' ');
    for (const w of tokenize(normalize(text))) if (w.length >= 3 && !/^\d+$/.test(w)) corpus.add(w);
    for (const c of CATEGORIES) if (c.id === item.category) for (const w of tokenize(normalize(c.name))) corpus.add(w);
    HAYSTACKS.set(item.id, itemHaystack(item));
    for (const word of [item.brand, ...item.tags]) {
      const n = normalize(word);
      if (n && !TERM_LABELS.has(n)) TERM_LABELS.set(n, word);
    }
    if (item.category !== 'realestate') {
      for (const word of item.title.split(/[^\p{L}\p{N}]+/u)) {
        const n = normalize(word);
        if (n.length >= 3 && /^\p{L}/u.test(n) && !TITLE_STOP.has(n) && !TERM_LABELS.has(n)) TERM_LABELS.set(n, word);
      }
    }
    const key = groupKey(item);
    const r = RANGES.get(key);
    if (!r) RANGES.set(key, { minPrice: item.price, maxPrice: item.price, minMetric: item.metric, maxMetric: item.metric });
    else {
      r.minPrice = Math.min(r.minPrice, item.price);
      r.maxPrice = Math.max(r.maxPrice, item.price);
      r.minMetric = Math.min(r.minMetric, item.metric);
      r.maxMetric = Math.max(r.maxMetric, item.metric);
    }
  }
  VOCAB = [...TERM_LABELS.keys()].sort((x, y) => y.length - x.length);
  CORPUS = [...corpus];
}

rebuildIndex();

function extractTerms(norm: string, tokens: string[]): string[] {
  const found = new Set<string>();
  for (const word of VOCAB) {
    if (word.includes(' ')) {
      if (norm.includes(word)) found.add(word);
    } else if (tokens.some((t) => t === word || (word.length >= 4 && t.startsWith(word)))) {
      found.add(word);
    }
  }
  for (const [alias, term] of TERM_ALIASES) {
    const exact = alias.startsWith('=');
    const a = normalize(exact ? alias.slice(1) : alias);
    const hit = a.includes(' ') ? norm.includes(a) : tokens.some((t) => (exact ? t === a : t.startsWith(a) && (a.length >= 4 || t === a)));
    if (hit) found.add(normalize(term));
  }
  // "stratocaster tipli" tapılıbsa "stratocaster" ayrıca lazım deyil
  return [...found].filter((t) => ![...found].some((o) => o !== t && o.includes(t)));
}

/* ------------------------------------------------------------------ */
/* Rəqəmlər və qiymət                                                  */
/* ------------------------------------------------------------------ */

const NUM_RE = /(\d{1,3}(?:[  .,]\d{3})+(?!\d)|\d+[.,]\d{1,2}(?!\d)|\d+)\s*(k\b|min\b|мин\b|тыс|thousand)?/gu;
const UNIT_AFTER = /^(gb|гб|tb|duym|inch|"|hz|m2|m²|kv|sot|km|l\b|litr|il\b|illik|year|год|kq|kg|faiz|%)/;
const ROOM_AFTER = /^(otaq|room|bedroom|комнат)/;
const CURRENCY_AFTER = /^(azn|manat|man\b|₼|ман)/;

interface PriceScan {
  prices: number[];
  rooms?: number;
}

function scanNumbers(norm: string, hasPriceWord: boolean): PriceScan {
  const candidates: { value: number; currency: boolean; suffix: boolean }[] = [];
  let rooms: number | undefined;
  for (const m of norm.matchAll(NUM_RE)) {
    const raw = m[1];
    const rest = norm.slice((m.index ?? 0) + m[0].length).trimStart();
    if (/^\d+[.,]\d{1,2}$/.test(raw) && !m[2]) continue; // 1.6 L, 4.5 ulduz və s.
    let value = Number(raw.replace(/[  .,]/g, ''));
    if (m[2]) value *= 1000;
    if (ROOM_AFTER.test(rest)) {
      rooms = value;
      continue;
    }
    if (UNIT_AFTER.test(rest)) continue;
    if (value < 50) continue;
    candidates.push({ value, currency: CURRENCY_AFTER.test(rest), suffix: Boolean(m[2]) });
  }
  const isYear = (c: { value: number; currency: boolean; suffix: boolean }) =>
    !c.currency && !c.suffix && c.value >= 1990 && c.value <= 2035;
  let prices = candidates;
  if (candidates.length > 1) {
    const withoutYears = candidates.filter((c) => !isYear(c));
    if (withoutYears.length) prices = withoutYears;
  } else if (candidates.length === 1 && isYear(candidates[0]) && !hasPriceWord) {
    prices = []; // "2019 Toyota Corolla": buraxılış ili, qiymət deyil
  }
  return { prices: prices.map((p) => p.value).slice(0, 2), rooms };
}

function detectLang(original: string, norm: string, tokens: string[]): QueryLang {
  if (/[а-яё]/i.test(original)) return 'ru';
  if (/[əığöüşç]/i.test(original)) return 'az';
  const az = makeMatcher(['qədər', 'ucuz', 'kirayə', 'üçün', 'yaxşı', 'avtomobil', 'maşın', 'mənzil', 'manat', 'noutbuk', 'satılır', '=ev', '=ən']);
  if (az(norm, tokens)) return 'az';
  const en = makeMatcher(['cheap', 'under', 'best', '=for', 'rent', '=car', 'cars', 'laptop', 'house', 'guitar', 'with', 'below', '=in']);
  return en(norm, tokens) ? 'en' : 'az';
}

/* ------------------------------------------------------------------ */
/* Sorğunun təhlili                                                    */
/* ------------------------------------------------------------------ */

export const EMPTY_FILTERS: Filters = { category: null, terms: [] };

export function parseQuery(query: string, fallbackCategory: CategoryId | null = null): ParsedQuery {
  const norm = normalize(query);
  const tokens = tokenize(norm);
  const filters: Filters = { category: null, terms: [] };

  const cat = CATEGORY_MATCHERS.find((c) => c.match(norm, tokens));
  if (cat) filters.category = cat.id;

  const city = CITY_MATCHERS.find((c) => c.match(norm, tokens));
  if (city) filters.city = city.city;

  if (RENT(norm, tokens)) filters.deal = 'rent';
  else if (SALE(norm, tokens)) filters.deal = 'sale';

  const { prices, rooms } = scanNumbers(norm, MIN_WORDS(norm, tokens) || MAX_WORDS(norm, tokens));
  if (rooms) filters.rooms = rooms;
  if (prices.length === 2) {
    filters.minPrice = Math.min(...prices);
    filters.maxPrice = Math.max(...prices);
  } else if (prices.length === 1) {
    if (MIN_WORDS(norm, tokens) && !MAX_WORDS(norm, tokens)) filters.minPrice = prices[0];
    else filters.maxPrice = prices[0];
  }

  if (LOW_FUEL(norm, tokens)) filters.lowFuel = true;
  if (POSITIVE(norm, tokens)) filters.positive = true;
  if (CHEAP(norm, tokens) && prices.length === 0) filters.cheapFirst = true;

  filters.terms = extractTerms(norm, tokens);

  // Kateqoriya açıq yazılmayıbsa, kontekstdən çıxarılır
  if (!filters.category) {
    if (filters.deal || filters.rooms) filters.category = 'realestate';
    else if (filters.lowFuel) filters.category = 'cars';
    else if (filters.terms.length) {
      const cats = new Set(
        ITEMS.filter((i) => filters.terms.every((t) => HAYSTACKS.get(i.id)?.includes(t))).map((i) => i.category),
      );
      if (cats.size === 1) filters.category = [...cats][0];
    }
  }

  const parsedCat = getCategory(filters.category);
  if (parsedCat && !parsedCat.hasData) filters.terms = [];

  const understood = Boolean(
    filters.category || filters.city || filters.maxPrice || filters.minPrice || filters.terms.length ||
      filters.positive || filters.cheapFirst,
  );
  if (!filters.category && fallbackCategory && understood) filters.category = fallbackCategory;

  return { filters, lang: detectLang(query, norm, tokens), understood };
}

/* ------------------------------------------------------------------ */
/* Süzgəc, sıralama                                                    */
/* ------------------------------------------------------------------ */

export const LOW_FUEL_LIMIT = 6.5;
export const POSITIVE_RATING = 4.2;

function matches(item: Item, f: Filters): boolean {
  if (f.category && item.category !== f.category) return false;
  if (f.maxPrice !== undefined && item.price > f.maxPrice) return false;
  if (f.minPrice !== undefined && item.price < f.minPrice) return false;
  if (f.city && item.city !== f.city) return false;
  if (f.deal && item.deal !== f.deal) return false;
  if (f.rooms && item.rooms !== f.rooms) return false;
  if (f.lowFuel && !(item.category === 'cars' && item.metric <= LOW_FUEL_LIMIT)) return false;
  if (f.positive && item.rating < POSITIVE_RATING) return false;
  if (f.minRating && item.rating < f.minRating) return false;
  if (f.minReliability && item.reliability < f.minReliability) return false;
  const hay = HAYSTACKS.get(item.id) ?? '';
  return f.terms.every((t) => hay.includes(t));
}

const unit = (v: number, min: number, max: number) => (max === min ? 0.5 : (v - min) / (max - min));

/** AI uyğunluq balı (0–100): etibarlılıq, reytinq, əsas göstərici və qiymət üstünlüyü. */
export function matchScore(item: Item): number {
  const r = RANGES.get(groupKey(item));
  const meta = getCategory(item.category);
  if (!r || !meta) return 0;
  const priceAdv = 1 - unit(item.price, r.minPrice, r.maxPrice);
  const m = unit(item.metric, r.minMetric, r.maxMetric);
  const metricAdv = meta.lowerIsBetter ? 1 - m : m;
  const score = 0.32 * (item.reliability / 100) + 0.26 * (item.rating / 5) + 0.22 * metricAdv + 0.2 * priceAdv;
  return Math.round(score * 100);
}

export function runSearch(filters: Filters): Item[] {
  const found = ITEMS.filter((i) => matches(i, filters));
  if (filters.cheapFirst) return found.sort((a, b) => a.price - b.price || matchScore(b) - matchScore(a));
  return found.sort((a, b) => matchScore(b) - matchScore(a) || b.rating - a.rating);
}

/** Nəticələr tək kateqoriyadandırsa onun təsviri, qarışıqdırsa null. */
export function metaForItems(items: Item[]): CategoryMeta | null {
  if (!items.length) return null;
  const first = items[0].category;
  return items.every((i) => i.category === first) ? getCategory(first) : null;
}

/* ------------------------------------------------------------------ */
/* Süzgəc çipləri                                                      */
/* ------------------------------------------------------------------ */

export function chipsFor(f: Filters): FilterChip[] {
  const chips: FilterChip[] = [];
  const cat = getCategory(f.category);
  if (cat) chips.push({ key: 'category', label: `Kateqoriya: ${cat.name}` });
  if (f.minPrice !== undefined && f.maxPrice !== undefined) {
    chips.push({ key: 'priceRange', label: `Qiymət: ${fmtAZN(f.minPrice)} – ${fmtAZN(f.maxPrice)}` });
  } else if (f.maxPrice !== undefined) {
    chips.push({ key: 'maxPrice', label: `Qiymət: ${fmtAZN(f.maxPrice)}-dən aşağı` });
  } else if (f.minPrice !== undefined) {
    chips.push({ key: 'minPrice', label: `Qiymət: ${fmtAZN(f.minPrice)}-dən yuxarı` });
  }
  if (f.city) chips.push({ key: 'city', label: `Şəhər: ${f.city}` });
  if (f.deal) chips.push({ key: 'deal', label: `Elan növü: ${f.deal === 'rent' ? 'Kirayə' : 'Satılır'}` });
  if (f.rooms) chips.push({ key: 'rooms', label: `Otaq sayı: ${f.rooms}` });
  if (f.lowFuel) chips.push({ key: 'lowFuel', label: 'Yanacaq sərfiyyatı: Az' });
  if (f.positive) chips.push({ key: 'positive', label: 'Reytinq: Müsbət' });
  if (f.minRating) chips.push({ key: 'minRating', label: `Reytinq: ${f.minRating}★ və yuxarı` });
  if (f.minReliability) chips.push({ key: 'minReliability', label: `Etibarlılıq: ${f.minReliability}+` });
  if (f.cheapFirst) chips.push({ key: 'cheapFirst', label: 'Sıralama: Əvvəlcə ucuz' });
  for (const t of f.terms) chips.push({ key: `term:${t}`, label: `Açar söz: ${TERM_LABELS.get(t) ?? t}` });
  return chips;
}

export function removeChip(f: Filters, key: string): Filters {
  const next: Filters = { ...f, terms: [...f.terms] };
  if (key.startsWith('term:')) next.terms = next.terms.filter((t) => t !== key.slice(5));
  else if (key === 'priceRange') {
    delete next.minPrice;
    delete next.maxPrice;
  } else if (key === 'category') next.category = null;
  else if (key === 'maxPrice') delete next.maxPrice;
  else if (key === 'minPrice') delete next.minPrice;
  else if (key === 'city') delete next.city;
  else if (key === 'deal') delete next.deal;
  else if (key === 'rooms') delete next.rooms;
  else if (key === 'lowFuel') delete next.lowFuel;
  else if (key === 'positive') delete next.positive;
  else if (key === 'minRating') delete next.minRating;
  else if (key === 'minReliability') delete next.minReliability;
  else if (key === 'cheapFirst') delete next.cheapFirst;
  return next;
}

/* ------------------------------------------------------------------ */
/* Rəylərin təhlili                                                    */
/* ------------------------------------------------------------------ */

export function avgSentiment(items: Item[]): Sentiment {
  if (!items.length) return { positive: 0, neutral: 0, negative: 0 };
  const total = items.reduce((n, i) => n + i.reviews, 0);
  if (total === 0) return { positive: 0, neutral: 0, negative: 0 };
  const w = (pick: (s: Sentiment) => number) => items.reduce((n, i) => n + pick(i.sentiment) * i.reviews, 0) / total;
  const positive = Math.round(w((s) => s.positive));
  const negative = Math.round(w((s) => s.negative));
  return { positive, negative, neutral: 100 - positive - negative };
}

export function cityList(): string[] {
  return COUNTRIES.flatMap((c) => c.cities);
}

/* ------------------------------------------------------------------ */
/* AI söhbət cavabları                                                 */
/* ------------------------------------------------------------------ */

export interface ChatAnswer {
  text: string;
  items: Item[];
  /** Sıralanmış namizədlər (AI modelinə kontekst kimi göndərilir) */
  pool?: Item[];
  sources?: ChatSource[];
}

const REFERS_BACK = makeMatcher([
  '=bu', '=bunlar', 'bunlardan', 'bunların', 'onlardan', 'modellər', '=these', '=those', '=them', '=эти', '=этих', '=них', 'из них',
]);
const ASK_RELIABLE = makeMatcher(['etibar', 'reliab', 'надежн', 'надёжн', 'dözümlü', 'durable']);
const ASK_CHEAPEST = makeMatcher(['ən ucuz', 'cheapest', 'самый дешев', 'самая дешев', 'самые дешев', 'ən sərfəli']);
const ASK_COMPARE = makeMatcher(['müqayisə', 'compare', 'comparison', 'сравн', 'fərq', 'difference']);
const ASK_REVIEWS = makeMatcher(['rəy', 'review', 'отзыв', 'şikayət', 'mənfi cəhət']);

const lc = (t: string) => (/^\p{Lu}\p{Ll}/u.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t);

const line = (i: Item, n: number) =>
  `${n}. ${i.title} — ${fmtAZN(i.price)}${i.priceUnit ?? ''}` +
  (i.reviews > 0 ? `, reytinq ${i.rating.toFixed(1)}` : ', hələ rəy yoxdur') +
  (i.reliability > 0 ? `, AI etibarlılıq balı ${i.reliability}/100` : '');

/** Real elanlarda rəy xülasəsi olmaya bilər: boş hissələr cümləyə düşmür. */
const sentence = (prefix: string, parts: (string | undefined)[], suffix = '.') => {
  const found = parts.filter((x): x is string => Boolean(x)).map(lc);
  return found.length ? `${prefix}${found.join('; ')}${suffix}` : '';
};

/* ------------------------------------------------------------------ */
/* Bazada olmayan şeylər: "Ferrari", "velosiped", "iPhone"...          */
/* ------------------------------------------------------------------ */

// Sorğuda tez-tez keçən, amma elanın özünü bildirməyən sözlər (qatlanmış yazılış; sonu "*" olan kök kimi yoxlanır)
const FILLER = [
  // AZ
  'men', 'mene', 'menim', 'bize', 'biz', 'sen', 'siz', 'bir', 'iki', 'uc', 'bu', 'su', 'o', 've', 'ile', 'ucun', 'en', 'cox', 'daha', 'cox', 'az',
  'yaxsi*', 'de', 'tap*', 'goster*', 'istey*', 'isteyir*', 'lazim*', 'var', 'varmi', 'mi', 'mu', 'hansi*', 'ne', 'nedir', 'olan', 'olsun', 'olar',
  'qiymet*', 'deyer*', 'manat*', 'azn', 'man', 'qeder', 'kimi', 'arasi*', 'arasinda', 'aralig*', 'otaq*', 'sot', 'kv', 'yeni', 'kohne', 'islenmis',
  'axtar*', 'almaq', 'alim', 'alaq', 'zehmet', 'olmasa', 'xahis', 'edirem', 'haqqinda', 'muqayis*', 'nece', 'il', 'ilin', 'model*', 'marka*',
  'elan*', 'hara', 'harada', 'bilersen', 'bilirsen', 'ver*', 'budce*', 'et', 'edin', 'deyil*', 'elektrik', 'gun*', 'ayliq', 'gunluk',
  'ede*', 'edir*', 'olan', 'olunan', 'isle*', 'yaxin*', 'uygun*', 'gore', 'sonra', 'evvel', 'amma', 'yalniz', 'hem', 'ya', 've ya',
  'etibarli*', 'ucuz*', 'baha*', 'serfeli*', 'keyfiyyetli*', 'satil*', 'kiraye*', 'icare*', 'reytinq*', 'rey*', 'tovsiye*', 'secim*',
  // EN
  'i', 'me', 'my', 'a', 'an', 'the', 'for', 'with', 'in', 'of', 'to', 'and', 'or', 'want', 'need', 'find', 'show', 'best', 'good', 'top',
  'cheap*', 'price*', 'under', 'up', 'some', 'any', 'look*', 'buy', 'new', 'used', 'which', 'what', 'is', 'are', 'there', 'please',
  'listing*', 'year', 'around', 'about', 'than', 'less', 'more', 'most', 'recommend*', 'room*', 'bedroom*',
  // RU
  'я', 'мне', 'хоч*', 'нуж*', 'найд*', 'покаж*', 'для', 'с', 'в', 'на', 'и', 'или', 'до', 'от', 'лучш*', 'как*', 'есть', 'цен*',
  'куп*', 'нов*', 'недорог*', 'дешев*', 'пожалуйста', 'объявл*', 'модел*', 'год*', 'рубл*', 'манат*', 'комнат*', 'самы*',
];
const FILLER_EXACT = new Set(FILLER.filter((w) => !w.endsWith('*')).map(normalize));
const FILLER_STEMS = FILLER.filter((w) => w.endsWith('*')).map((w) => normalize(w.slice(0, -1)));

const QUERY_MATCHERS = [
  ...CATEGORY_MATCHERS.map((c) => c.match),
  ...CITY_MATCHERS.map((c) => c.match),
  RENT, SALE, LOW_FUEL, POSITIVE, CHEAP, MIN_WORDS, MAX_WORDS,
];
const ALIAS_STEMS = TERM_ALIASES.map(([a]) => normalize(a.replace(/^=/, ''))).filter((a) => !a.includes(' '));

const SUFFIXES = ['larindan', 'lerinden', 'larin', 'lerin', 'lari', 'leri', 'lar', 'ler', 'dan', 'den', 'nan', 'nen', 'nin', 'nun', 'da', 'de', 'in', 'un', 'ya', 'ye', 'ni', 'nu', 'u', 'i', 'a', 'e'];

/** Söz bazadakı hansısa elanda (şəkilçi ilə də) keçirmi? "gencede" → "gence", "noutbuklar" → "noutbuk" */
function inCorpus(t: string): boolean {
  return CORPUS.some((c) => c.startsWith(t) || (c.length >= 4 && t.startsWith(c)));
}

/** Sorğudakı, heç bir elanda və axtarış lüğətində olmayan mənalı sözlər (orijinal yazılışı ilə). */
export function unknownWords(question: string): string[] {
  const words = question.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const out: string[] = [];
  for (const raw of words) {
    const t = normalize(raw);
    if (t.length < 3 || /\d/.test(t)) continue;
    if (FILLER_EXACT.has(t) || FILLER_STEMS.some((s) => t.startsWith(s))) continue;
    // "turu" → "tur", "bakida" → "baki": şəkilçisiz formaları da yoxlayırıq
    const forms = [t, ...SUFFIXES.filter((x) => t.endsWith(x) && t.length - x.length >= 3).map((x) => t.slice(0, -x.length))];
    if (forms.some((f) => QUERY_MATCHERS.some((m) => m(f, [f])))) continue;
    if (forms.some((f) => ALIAS_STEMS.some((a) => f.startsWith(a) && (a.length >= 4 || f === a)))) continue;
    if (forms.some(inCorpus)) continue;
    out.push(raw);
  }
  return out;
}

const NOT_FOUND_TIP = 'Başqa sözlə yazmağı və ya yazılışı yoxlamağı sınayın.';

/* ------------------------------------------------------------------ */
/* Qısa söhbət: salam, sağ ol, necəsən...                              */
/* ------------------------------------------------------------------ */

// Mətn normalize() ilə qatlanır (ə→e, ı→i, ş→s ...), ona görə sözlər də qatlanmış yazılıb
const SMALL_TALK: { kind: 'hello' | 'how' | 'thanks' | 'bye' | 'who'; words: string[] }[] = [
  { kind: 'hello', words: ['salam', 'slm', 'salamlar', 'aleykum', 'eleykum', 'hi', 'hey', 'hello', 'helo', 'privet', 'привет', 'здравствуйте', 'здравствуй', 'merhaba', 'sabahiniz', 'axsaminiz', 'gununuz', 'xeyir', 'good', 'morning', 'evening', 'ассалам'] },
  { kind: 'how', words: ['necesen', 'necesiz', 'nətərsən', 'netersen', 'neters', 'nece', 'necesen?', 'how', 'are', 'you', 'как', 'дела', 'ты', 'вы', 'nasilsin', 'yaxsiyam', 'yaxsi', 'sen', 'siz', 'ne', 'var'] },
  { kind: 'thanks', words: ['sagol', 'sag', 'ol', 'olun', 'sagolun', 'tesekkur', 'tesekkurler', 'tsk', 'cox', 'thanks', 'thank', 'thx', 'спасибо', 'благодарю', 'ela', 'super', 'ok', 'oldu', 'yaxsi', 'baa', 'basa', 'dusdum', 'aydindir'] },
  { kind: 'bye', words: ['helelik', 'sagolun', 'gorusenedek', 'bye', 'goodbye', 'пока', 'до', 'свидания', 'xudahafiz'] },
  { kind: 'who', words: ['sen', 'siz', 'kimsen', 'kimsiz', 'kim', 'nesen', 'ne', 'edirsen', 'ede', 'bilirsen', 'bilersen', 'komek', 'kömək', 'help', 'who', 'what', 'can', 'do', 'кто', 'что', 'умеешь', 'помощь', 'sual'] },
];
const SMALL_TALK_WORDS = new Set(SMALL_TALK.flatMap((g) => g.words.map(normalize)));

/** Mesaj yalnız salamlaşma/nəzakət sözlərindən ibarətdirsə, onun növünü qaytarır. */
export function smallTalk(question: string): (typeof SMALL_TALK)[number]['kind'] | null {
  const tokens = tokenize(normalize(question));
  if (!tokens.length || tokens.length > 6 || /\d/.test(question)) return null;
  if (!tokens.every((t) => SMALL_TALK_WORDS.has(t))) return null;
  const score = (kind: string) => {
    const g = SMALL_TALK.find((x) => x.kind === kind)!;
    const set = new Set(g.words.map(normalize));
    return tokens.filter((t) => set.has(t)).length;
  };
  // Ən çox söz uyğun gələn növ; bərabər olanda bu sıra ilə üstünlük
  const order = ['who', 'how', 'thanks', 'bye', 'hello'] as const;
  return order.reduce((best, k) => (score(k) > score(best) ? k : best), 'hello' as (typeof order)[number]);
}

const CAPABILITIES =
  'Sizə elan axtarmaqda, qiymətləri və rəyləri müqayisə etməkdə kömək edirəm. Məsələn soruşa bilərsiniz: “30 000 manata qədər etibarlı avtomobil”, “Bakıda 2 otaqlı kirayə mənzil” və ya “oyun üçün noutbuk 2000 AZN-ə qədər”.';

const SMALL_TALK_REPLY: Record<NonNullable<ReturnType<typeof smallTalk>>, string> = {
  hello: `Salam! 👋 Mən DataScope AI köməkçisiyəm. ${CAPABILITIES} Nə axtarırsınız?`,
  how: 'Yaxşıyam, sağ olun! 😊 Sizə necə kömək edə bilərəm? Hansı elanı axtarırsınız?',
  thanks: 'Dəyməz! Başqa sualınız olsa, yazın. 🙂',
  bye: 'Sağ olun, uğurlar! Yenə gözləyirik. 👋',
  who: `Mən DataScope AI-yam. ${CAPABILITIES}`,
};

export function answerQuestion(
  question: string,
  ctx: { lastItems: Item[]; category: CategoryId | null; deep: boolean },
): ChatAnswer {
  // Salam, sağ ol və s.: elan axtarmırıq, əvvəlki nəticələri də təkrar göstərmirik
  const chat = smallTalk(question);
  if (chat) return { text: SMALL_TALK_REPLY[chat], items: [], pool: [] };

  const norm = normalize(question);
  const tokens = tokenize(norm);
  const parsed = parseQuery(question, null);
  const f = parsed.filters;
  const newSubject = Boolean(f.category || f.terms.length || f.city || f.deal || f.rooms);
  const followUp = ctx.lastItems.length > 0 && (!newSubject || (REFERS_BACK(norm, tokens) && !f.category));

  let pool: Item[];
  if (followUp) {
    pool = ctx.lastItems.filter(
      (i) =>
        (f.maxPrice === undefined || i.price <= f.maxPrice) && (f.minPrice === undefined || i.price >= f.minPrice),
    );
    if (!pool.length) pool = ctx.lastItems;
  } else {
    if (!f.category && parsed.understood) f.category = ctx.category;
    // "ən yaxşı" tipli suallar süzgəc deyil, sıralama niyyətidir
    pool = runSearch({ ...f, positive: undefined });
  }

  const cat = getCategory(f.category);
  if (cat && categoryCount(cat.id) === 0) {
    const filled = CATEGORIES.filter((c) => categoryCount(c.id) > 0).map((c) => c.name.toLowerCase());
    return {
      text: `“${cat.name}” kateqoriyasında hələ elan yoxdur. Hazırda bu kateqoriyalar üzrə soruşa bilərsiniz: ${filled.join(', ')}.`,
      items: [],
    };
  }
  // Sorğuda bazada olmayan şey varsa (məs. "Ferrari"), oxşar elanlar göstərmək əvəzinə açıq deyirik
  if (!followUp) {
    const missing = unknownWords(question);
    if (missing.length) {
      const what = missing.map((w) => `“${w}”`).join(', ');
      const inCat = cat && categoryCount(cat.id) > 0 ? ` “${cat.name}” kateqoriyasında isə ${categoryCount(cat.id)} elan var, onlara baxmaq üçün sadəcə “${cat.name.toLowerCase()}” yazın.` : '';
      return { text: `Təəssüf ki, ${what} üzrə elan yoxdur.${inCat} ${NOT_FOUND_TIP}`.trim(), items: [], pool: [] };
    }
  }
  if (!parsed.understood && !followUp) {
    return {
      text: 'Sorğunu tam anlamadım. Kateqoriya və büdcəni yazın, məsələn: “1000 manata qədər ən yaxşı elektrik gitara” və ya “Bakıda 2 otaqlı kirayə mənzil”.',
      items: [],
    };
  }
  if (!pool.length) {
    return {
      text: 'Belə elan yoxdur: bu şərtlərə uyğun heç nə tapılmadı. Büdcəni artırmağı və ya şəhər süzgəcini çıxarmağı yoxlayın.',
      items: [],
      pool: [],
    };
  }

  const meta = metaForItems(pool);
  let ranked = pool;
  let intro: string;
  let outro = '';

  if (ASK_RELIABLE(norm, tokens)) {
    ranked = [...pool].sort((a, b) => b.reliability - a.reliability || b.rating - a.rating);
    const [a, b] = ranked;
    intro = `Etibarlılığa görə birinci yer: ${a.title} (${a.reliability}/100, ${a.reviews} rəy əsasında).`;
    if (a.reliability === 0) intro = 'Bu elanlar üçün etibarlılıq balı hələ hesablanmayıb, ona görə ümumi uyğunluğa görə sıralanıb.';
    else if (b) outro = [`${b.title} ${a.reliability - b.reliability} bal geridədir.`, sentence(`${a.title} üçün ən çox qeyd olunan üstünlük: `, [a.pros[0]])].filter(Boolean).join(' ');
  } else if (ASK_CHEAPEST(norm, tokens) || f.cheapFirst) {
    ranked = [...pool].sort((a, b) => a.price - b.price);
    const a = ranked[0];
    intro = `Ən ucuz seçim: ${a.title}, ${fmtAZN(a.price)}${a.priceUnit ?? ''}.`;
    outro = sentence('Diqqət: ', [a.cons[0]]);
  } else if (ASK_COMPARE(norm, tokens)) {
    const [a, b] = ranked;
    intro = b
      ? `${a.title} və ${b.title} müqayisəsi: qiymət fərqi ${fmtAZN(Math.abs(a.price - b.price))}` +
        (a.reliability > 0 && b.reliability > 0 ? `, etibarlılıq ${a.reliability} və ${b.reliability} bal.` : '.')
      : `Müqayisə üçün yalnız bir uyğun variant var: ${a.title}.`;
    if (meta && b && a.metric > 0 && b.metric > 0) {
      const better = (meta.lowerIsBetter ? a.metric <= b.metric : a.metric >= b.metric) ? a : b;
      outro = `${meta.metricLabel} üzrə ${better.title} öndədir (${fmtMetric(better.metric, meta.metricUnit)}). Tam cədvəl sağ paneldədir.`;
    }
  } else if (ASK_REVIEWS(norm, tokens)) {
    const a = ranked[0];
    const sent = avgSentiment(ranked.slice(0, 3));
    intro = `İlk üç variant üzrə rəylərin ${sent.positive}%-i müsbət, ${sent.negative}%-i mənfidir.`;
    outro = [sentence(`${a.title} haqqında ən çox təriflənən: `, [a.pros[0]]), sentence('Ən çox şikayət: ', [a.cons[0]])].filter(Boolean).join(' ');
    if (sent.positive + sent.negative === 0) intro = 'Bu variantlar üçün hələ rəy toplanmayıb.';
  } else {
    const a = ranked[0];
    const lead = f.maxPrice !== undefined ? `${fmtAZN(f.maxPrice)} büdcə daxilində ən yaxşı seçim` : 'Ən yaxşı seçim';
    intro = `${lead}: ${a.title} (${fmtAZN(a.price)}${a.priceUnit ?? ''}).`;
    outro = [sentence('Səbəb: ', [a.pros[0], a.pros[1]]), sentence('Nəzərə alın: ', [a.cons[0]])].filter(Boolean).join(' ');
  }

  const top = ranked.slice(0, 3);
  const list = top.map((i, n) => line(i, n + 1)).join('\n');
  const count = `Uyğun gələn ${pool.length} elandan ilk ${top.length}:`;
  let text = [intro, count, list, outro].filter(Boolean).join('\n\n');

  let sources: ChatSource[] | undefined;
  if (ctx.deep) {
    const reviews = pool.reduce((n, i) => n + i.reviews, 0);
    const scope = meta ? meta.name : 'Bütün kateqoriyalar';
    sources = [
      { label: `Elan bazası (${scope})`, count: pool.length },
      { label: 'İstifadəçi rəyləri', count: reviews },
      { label: 'Texniki göstəricilər', count: pool.length * 3 },
    ];
    const prices = pool.map((i) => i.price).sort((a, b) => a - b);
    const median = prices[Math.floor(prices.length / 2)];
    text += `\n\nDərin araşdırma: ${pool.length} elan və ${reviews} rəy təhlil olundu. Median qiymət ${fmtAZN(median)}, aralıq ${fmtAZN(prices[0])} – ${fmtAZN(prices[prices.length - 1])}.`;
  }

  return { text, items: top, pool: ranked.slice(0, 12), sources };
}

export function isDataCategory(id: CategoryId | null): id is DataCategoryId {
  return id !== null && (DATA_CATEGORIES as string[]).includes(id);
}

export const ALL_CATEGORY_IDS = CATEGORIES.map((c) => c.id);
