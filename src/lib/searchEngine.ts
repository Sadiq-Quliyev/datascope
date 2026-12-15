import { CATEGORIES, COUNTRIES, DATA_CATEGORIES, ITEMS, categoryCount, categoryStats, getCategory } from '../data/mockData';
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
  SearchResult,
  Sentiment,
  SortKey,
} from '../types';
import { CHAT_TEXTS, chatLang } from './chatI18n';
import type { ChatTexts } from './chatI18n';
import { fmtAZN, fmtMetric } from './format';
import { t as tr } from './i18n';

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
/** Axtarış lüğətindəki sözlər (səhv yazılışı düzəltmək üçün): normallaşdırılmış → ekranda göstərilən forma */
const STEM_WORDS = new Map<string, string>();

function makeMatcher(stems: string[]) {
  const prepared = stems.map((raw) => {
    const exact = raw.startsWith('=');
    const value = normalize(exact ? raw.slice(1) : raw);
    if (!exact && !value.includes(' ') && value.length >= 4 && /^\p{L}+$/u.test(value) && !STEM_WORDS.has(value)) STEM_WORDS.set(value, exact ? raw.slice(1) : raw);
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
  guitars: ['gitar', 'guitar', 'гитар', 'musiqi alət', 'musical instrument', 'музыкальные инструмент', 'музыкальный инструмент'],
  games: ['video oyun', 'videooyun', 'video game', 'videogame', 'видеоигр', 'playstation', '=ps5'],
  movies: ['film', 'serial', 'movie', 'kino', 'фильм', 'сериал'],
  clothing: ['geyim', 'paltar', 'clothes', 'clothing', 'одежд'],
  jobs: ['iş elan', 'vakansiya', '=job', '=jobs', 'vacancy', 'ваканси', 'работ'],
  restaurants: ['restoran', 'restaurant', 'ресторан', 'kafe'],
  travel: ['səyahət', '=tur', 'travel', 'aviabilet', 'otel', 'hotel', 'путешеств', 'отел', 'muzey', 'museum', 'музе', 'qoruq', 'заповедн'],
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
/** Reytinq açıq istənilir: reytinqi olmayan elanlar göstərilmir */
const POSITIVE = makeMatcher(['müsbət', 'yaxşı rəy', 'yüksək reytinq', 'top rated', 'good review', 'положительн', 'хорошие отзыв', 'высокий рейтинг']);
/** Ümumi "yaxşısını göstər": toplanan elanların çoxunda reytinq yoxdur, ona görə süzgəc yox, sıralamadır */
const BEST = makeMatcher(['ən yaxşı', 'etibarlı', 'keyfiyyətli', 'reliable', '=best', 'надежн', 'надёжн', 'лучш', 'качествен']);
const CHEAP = makeMatcher(['ucuz', 'sərfəli', 'büdcə', 'cheap', 'budget', 'affordable', 'дешев', 'дешёв', 'недорог', 'бюджет']);
const MIN_WORDS = makeMatcher(['baha', 'yuxarı', '=artıq', 'dən çox', '=over', 'above', 'more than', 'at least', '=от', 'дороже', 'выше', 'больше']);
const MAX_WORDS = makeMatcher(['ucuz', 'qədər', 'aşağı', 'kimi', 'under', 'below', 'up to', 'less', '=max', '=до', 'дешевле', 'ниже', 'меньше']);

/** Rus/ingilis variantlarının bazadakı açar sözə çevrilməsi. */
const TERM_ALIASES: [string, string][] = [
  // Bölmədə başqa alətlər də var: "gitara" yalnız gitaraları göstərsin
  ['gitar', 'gitara'], ['guitar', 'gitara'], ['гитар', 'gitara'],
  ['noutbuk', 'noutbuk'], ['laptop', 'noutbuk'], ['notebook', 'noutbuk'], ['ноутбук', 'noutbuk'], ['лэптоп', 'noutbuk'],
  ['тойот', 'toyota'], ['хендай', 'hyundai'], ['хундай', 'hyundai'], ['киа', 'kia'], ['мерседес', 'mercedes'], ['мерс', 'mercedes'], ['=benz', 'mercedes'], ['=mers', 'mercedes'], ['бенц', 'mercedes'],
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

/** Adında "gitara" yazılmayan gitaralar (məs. "Fender Player Stratocaster") */
const GUITAR_HINT = /gitar|guitar|fender|squier|ibanez|epiphone|gibson|strat|telecaster|les paul|pacifica|harley benton|jackson|\bcort\b/;

/** Adında "noutbuk" yazılmayan noutbuklar (məs. "Lenovo LOQ 15IRX9") */
const LAPTOP_HINT =
  /noutbuk|laptop|notebook|macbook|thinkpad|thinkbook|ideapad|legion|\bloq\b|yoga|latitude|inspiron|vostro|\bxps\b|probook|elitebook|zbook|omnibook|pavilion|victus|\bomen\b|vivobook|zenbook|expertbook|\btuf\b|\brog\b|aspire|nitro|predator|swift|cyborg|katana|crosshair|msi modern|matebook/;
/** Satıcılar "oyun üçün" yazmır, modeli və ya video kartı yazır */
const GAMING_HINT = /gaming|gamer|\brtx|\bgtx|\btuf\b|\brog\b|legion|\bloq\b|victus|\bomen\b|nitro|predator|cyborg|katana|crosshair|alienware/;
const COMPUTER_HINT = /komputer|\bpc\b|monoblok/;
/** Noutbuk və telefon bölmələrinə düşən ucuz aksesuarlar və ehtiyat hissələri (bazada: accessory_hint) */
const ACCESSORY_HINT =
  /canta|backpack|cooler|soyuducu|altli[qg]|kabel|cexol|uzluk|adapter|klaviatura|keyboard|\bmouse\b|arxali[qg]|arxa sus|\bqab(i|lar|lari)?\b|\bcase\b|qoruyucu|ekran(i|lar|lari)\b|ehtiyat hisse|power ?bank|magsafe|zaryadka|stilus|\b(s|pro) pen\b|\bhub\b|watch band|\bstend\b|televizor ayaq/;
const ACCESSORY_MAX_PRICE = 150; // bundan baha elanda "çanta hədiyyə" kimi qeyd ola bilər

const isAccessory = (item: Item) =>
  item.category === 'electronics' && item.price < ACCESSORY_MAX_PRICE && ACCESSORY_HINT.test(normalize(item.title));

function itemHaystack(item: Item): string {
  const text = normalize([item.title, item.brand, ...item.tags].join(' | '));
  const extra: string[] = [];
  if (item.category === 'guitars' && GUITAR_HINT.test(text)) extra.push('gitara');
  if (item.category === 'electronics' && !isAccessory(item)) {
    const laptop = LAPTOP_HINT.test(text);
    if (laptop) extra.push('noutbuk');
    if ((laptop || COMPUTER_HINT.test(text)) && GAMING_HINT.test(text)) extra.push('oyun');
  }
  return [text, ...extra].join(' | ');
}

/** Bölmənin öz adı: kateqoriyanı seçir, amma açar söz deyil (tap.az elanlarında belə teq var) */
const SECTION_NAMES = ['musiqi alət', 'musical instrument', 'музыкальные инструмент', 'музыкальный инструмент'].map(normalize);

const HAYSTACKS = new Map<string, string>();

/** Açar söz elanda sözün əvvəlindən keçirmi? "gitara" → "gitaralar" bəli, "iphone" → "Epiphone" yox */
function hasTerm(hay: string, term: string): boolean {
  for (let at = hay.indexOf(term); at >= 0; at = hay.indexOf(term, at + 1)) {
    if (at === 0 || !/[\p{L}\p{N}]/u.test(hay[at - 1])) return true;
  }
  return false;
}

/** Bazadakı elanlarda keçən bütün sözlər: sorğudakı söz heç birində yoxdursa, belə elan yoxdur. */
let CORPUS: string[] = [];
/** Bazadakı söz → ekrandakı forma və neçə dəfə keçdiyi */
const CORPUS_WORDS = new Map<string, { display: string; n: number }>();

const TITLE_STOP = new Set(['hybrid', 'standard', 'classic', 'player', 'modern', 'gaming', 'plus', 'vibe', 'legend', 'slim']);

/** Normallaşdırılmış açar söz → ekranda göstərilən forma. */
const TERM_LABELS = new Map<string, string>();
/** Brend və teqlərdən gələn açar sözlər (başlıqdan gələnlərdən fərqli olaraq həmişə etibarlıdır). */
const BRAND_TAG_TERMS = new Set<string>();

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
  BRAND_TAG_TERMS.clear();
  RANGES.clear();
  const corpus = new Set<string>();
  CORPUS_WORDS.clear();
  for (const item of ITEMS) {
    const text = [item.title, item.subtitle, item.brand, item.city, ...item.tags, ...item.specs.map((x) => `${x.label} ${x.value}`)].join(' ');
    for (const raw of text.split(/[^\p{L}\p{N}]+/u)) {
      const w = normalize(raw);
      if (w.length < 3 || /\d/.test(w)) continue;
      corpus.add(w);
      const seen = CORPUS_WORDS.get(w);
      if (seen) seen.n++;
      else CORPUS_WORDS.set(w, { display: raw, n: 1 });
    }
    for (const c of CATEGORIES) if (c.id === item.category) for (const w of tokenize(normalize(c.name))) corpus.add(w);
    HAYSTACKS.set(item.id, itemHaystack(item));
    for (const word of [item.brand, ...item.tags]) {
      const n = normalize(word);
      if (n) BRAND_TAG_TERMS.add(n);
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

/* ------------------------------------------------------------------ */
/* Axtarış bazada aparılanda (upgrade-v14.sql)                          */
/* ------------------------------------------------------------------ */

/** true: elanlar brauzerdə deyil, sözlər hər sorğu üçün bazadan gətirilir (bax: listingSource.ts) */
let remote = false;
/** Açar sözlər → həmin sözləri olan elanların kateqoriyaları */
const TERM_CATEGORIES = new Map<string, CategoryId[]>();

/** Brauzerdəki indeksi boşaldır: bundan sonra söz siyahısı mergeVocab() ilə yığılır */
export function useRemoteIndex(): void {
  if (!remote) {
    HAYSTACKS.clear();
    TERM_LABELS.clear();
    BRAND_TAG_TERMS.clear();
    RANGES.clear();
    CORPUS_WORDS.clear();
    VOCAB = [];
    CORPUS = [];
  }
  remote = true;
  TERM_CATEGORIES.clear();
  const names = CATEGORIES.filter((c) => categoryCount(c.id) > 0).flatMap((c) => tokenize(normalize(c.name)));
  CORPUS = [...new Set([...CORPUS, ...names])];
}

/** Sorğuya aid sözləri (bazadakı search_words cədvəlindən) indeksə əlavə edir */
export function mergeVocab(words: { word: string; display: string; n: number; corpus: boolean; term: boolean; brand: boolean }[]): void {
  const corpus = new Set(CORPUS);
  for (const w of words) {
    if (w.corpus) {
      corpus.add(w.word);
      CORPUS_WORDS.set(w.word, { display: w.display, n: w.n });
    }
    if (w.term) TERM_LABELS.set(w.word, w.display);
    if (w.brand) BRAND_TAG_TERMS.add(w.word);
  }
  CORPUS = [...corpus];
  VOCAB = [...TERM_LABELS.keys()].sort((x, y) => y.length - x.length);
}

/** Sorğunun sözləri və onların şəkilçisiz formaları: bazadan lüğət istəmək üçün */
export function queryWords(query: string): { norm: string; tokens: string[]; forms: string[] } {
  const norm = normalize(query);
  const tokens = [...new Set(tokenize(norm))];
  const forms = tokens.flatMap((t) => SUFFIXES.filter((x) => t.endsWith(x) && t.length - x.length >= 3).map((x) => t.slice(0, -x.length)));
  return { norm, tokens, forms: [...new Set(forms)] };
}

/** Kateqoriyası hələ bilinməyən sorğunun açar sözləri: kateqoriya bazadan soruşulmalıdır. Lazım deyilsə, boş siyahı */
export function unresolvedTerms(query: string): string[] {
  const { category, terms } = parseQuery(query).filters;
  return category || TERM_CATEGORIES.has(terms.join('|')) ? [] : terms;
}

export function setTermCategories(terms: string[], categories: CategoryId[]): void {
  TERM_CATEGORIES.set(terms.join('|'), categories);
}

function extractTerms(norm: string, tokens: string[]): string[] {
  const found = new Set<string>();
  const sectionWords = SECTION_NAMES.filter((n) => norm.includes(n)).flatMap((n) => n.split(' '));
  for (const word of VOCAB) {
    if (sectionWords.some((w) => word.startsWith(w))) continue;
    // "AZN-dən" yazılışından qopan şəkilçi və ayrıca süzgəc olan şəhər adı açar söz deyil
    if (SUFFIXES.includes(word) || CITY_MATCHERS.some((c) => c.match(word, [word]))) continue;
    // Başlıqdan gələn adi sözlər ("Noutbuk yaxşı vəziyyətdədir" → "yaxşı") sorğuda açar söz sayılmır,
    // yoxsa "ən yaxşı avtomobil" yalnız başlığında "yaxşı" olan elanları axtarır
    if (!BRAND_TAG_TERMS.has(word) && isQueryFiller(word)) continue;
    if (word.includes(' ')) {
      if (norm.includes(word)) found.add(word);
      // Köməkçi sözün özü uyğunlaşdırılmır: "hansıdır" sorğusu "Hans" markasını axtarmasın
    } else if (tokens.some((t) => t === word || (word.length >= 4 && t.startsWith(word) && !isQueryFiller(t)))) {
      found.add(word);
    }
  }
  for (const [alias, term] of TERM_ALIASES) {
    const exact = alias.startsWith('=');
    const a = normalize(exact ? alias.slice(1) : alias);
    const hit = a.includes(' ') ? norm.includes(a) : tokens.some((t) => (exact ? t === a : t.startsWith(a) && (a.length >= 4 || t === a)));
    if (hit) found.add(normalize(term));
    // "laptop", "noutbuklar", "guitar" → tək forma, yoxsa yalnız həmin yazılışda olan elanlar tapılır
    if (hit && (term === 'gitara' || term === 'noutbuk')) for (const w of [...found]) if (w !== term && !w.includes(' ') && w.startsWith(a)) found.delete(w);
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
  if (BEST(norm, tokens)) filters.bestFirst = true;
  if (CHEAP(norm, tokens) && prices.length === 0) filters.cheapFirst = true;

  filters.terms = extractTerms(norm, tokens);
  // "restoran", "avtomobil" bölmənin öz adıdır, elanların adında yazılmır: bölmə seçilibsə açar söz deyil.
  // "noutbuk" və "gitara" isə qalır, çünki həmin bölmələrdə başqa məhsullar da var
  if (cat && (cat.id === 'restaurants' || cat.id === 'cars')) filters.terms = filters.terms.filter((t) => !cat.match(t, [t]));
  // Satıcılar "tələbə üçün" yazmır: bölmədə belə elan yoxdursa, bu söz nəticəni boşaltmasın
  const student = normalize('tələbə');
  const forStudents = () => (remote ? categoryStats('electronics')?.student : ITEMS.some((i) => i.category === 'electronics' && hasTerm(HAYSTACKS.get(i.id) ?? '', student)));
  if (cat?.id === 'electronics' && !forStudents()) filters.terms = filters.terms.filter((t) => t !== student);

  // Kateqoriya açıq yazılmayıbsa, kontekstdən çıxarılır
  if (!filters.category) {
    if (filters.deal || filters.rooms) filters.category = 'realestate';
    else if (filters.lowFuel) filters.category = 'cars';
    else if (filters.terms.length) {
      const cats = new Set<CategoryId>(
        remote ? TERM_CATEGORIES.get(filters.terms.join('|')) : ITEMS.filter((i) => filters.terms.every((t) => hasTerm(HAYSTACKS.get(i.id) ?? '', t))).map((i) => i.category),
      );
      if (cats.size === 1) filters.category = [...cats][0];
    }
  }

  const parsedCat = getCategory(filters.category);
  if (parsedCat && !parsedCat.hasData) filters.terms = [];

  const understood = Boolean(
    filters.category || filters.city || filters.maxPrice || filters.minPrice || filters.terms.length ||
      filters.positive || filters.bestFirst || filters.cheapFirst,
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
  // 0: yanacaq sərfi məlum deyil — "az sərf edən" sayılmır
  if (f.lowFuel && !(item.category === 'cars' && item.metric > 0 && item.metric <= LOW_FUEL_LIMIT)) return false;
  if (f.positive && item.rating < POSITIVE_RATING) return false;
  if (f.minRating && item.rating < f.minRating) return false;
  if (f.minReliability && item.reliability < f.minReliability) return false;
  const hay = HAYSTACKS.get(item.id) ?? '';
  if (f.text) {
    const q = normalize(f.text);
    if (!hay.includes(q) && !normalize(`${item.city} ${item.id}`).includes(q)) return false;
  }
  return f.terms.every((t) => hasTerm(hay, t));
}

const unit = (v: number, min: number, max: number) => (max === min ? 0.5 : (v - min) / (max - min));

/** AI uyğunluq balı (0–100): etibarlılıq, reytinq, əsas göstərici və qiymət üstünlüyü. */
export function matchScore(item: Item): number {
  if (item.score !== undefined) return item.score;
  const r = RANGES.get(groupKey(item));
  const meta = getCategory(item.category);
  if (!r || !meta) return 0;
  const priceAdv = 1 - unit(item.price, r.minPrice, r.maxPrice);
  const m = unit(item.metric, r.minMetric, r.maxMetric);
  const metricAdv = meta.lowerIsBetter ? 1 - m : m;
  const score = 0.32 * (item.reliability / 100) + 0.26 * (item.rating / 5) + 0.22 * metricAdv + 0.2 * priceAdv;
  return Math.round(score * 100);
}

const SORTS: Record<SortKey, (a: Item, b: Item) => number> = {
  title: (a, b) => a.title.localeCompare(b.title, 'az'),
  'price-asc': (a, b) => a.price - b.price,
  'price-desc': (a, b) => b.price - a.price,
  rating: (a, b) => b.rating - a.rating,
  reliability: (a, b) => b.reliability - a.reliability || b.rating - a.rating,
};

/** Brauzerdəki elanlarda axtarış. Bazadakı search_listings() funksiyası ilə eyni qaydada işləyir. */
export function runSearch(filters: Filters, sort?: SortKey): Item[] {
  const found = ITEMS.filter((i) => matches(i, filters));
  if (sort) return found.sort(SORTS[sort]);
  // Çanta axtarılmırsa, aksesuarlar məhsulların arxasında göstərilir
  const wantsAccessory = filters.terms.some((t) => ACCESSORY_HINT.test(t));
  const last = (i: Item) => (!wantsAccessory && isAccessory(i) ? 1 : 0);
  if (filters.cheapFirst) return found.sort((a, b) => last(a) - last(b) || a.price - b.price || matchScore(b) - matchScore(a));
  const tier = (i: Item) => (!filters.bestFirst ? 0 : i.rating >= POSITIVE_RATING ? 2 : i.rating > 0 ? 0 : 1);
  return found.sort((a, b) => last(a) - last(b) || tier(b) - tier(a) || matchScore(b) - matchScore(a) || b.rating - a.rating);
}

/** Nəticə siyahısını saylarla birlikdə qaytarır; limit verilibsə, yalnız həmin səhifənin elanları */
export function toResult(all: Item[], offset = 0, limit = all.length): SearchResult {
  const prices = all.map((i) => i.price).sort((a, b) => a - b);
  return {
    items: all.slice(offset, offset + limit),
    total: all.length,
    category: metaForItems(all)?.id ?? null,
    reviews: all.reduce((n, i) => n + i.reviews, 0),
    sentiment: avgSentiment(all),
    minPrice: prices[0] ?? 0,
    medianPrice: prices[Math.floor(prices.length / 2)] ?? 0,
    maxPrice: prices[prices.length - 1] ?? 0,
  };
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
  const t = tr;
  const chips: FilterChip[] = [];
  const cat = getCategory(f.category);
  if (cat) chips.push({ key: 'category', label: `${t('Kateqoriya')}: ${t(cat.name)}` });
  if (f.minPrice !== undefined && f.maxPrice !== undefined) {
    chips.push({ key: 'priceRange', label: `${t('Qiymət')}: ${fmtAZN(f.minPrice)} – ${fmtAZN(f.maxPrice)}` });
  } else if (f.maxPrice !== undefined) {
    chips.push({ key: 'maxPrice', label: `${t('Qiymət')}: ${t('{p}-dən aşağı', { p: fmtAZN(f.maxPrice) })}` });
  } else if (f.minPrice !== undefined) {
    chips.push({ key: 'minPrice', label: `${t('Qiymət')}: ${t('{p}-dən yuxarı', { p: fmtAZN(f.minPrice) })}` });
  }
  if (f.city) chips.push({ key: 'city', label: `${t('Şəhər')}: ${t(f.city)}` });
  if (f.deal) chips.push({ key: 'deal', label: `${t('Elan növü')}: ${f.deal === 'rent' ? t('Kirayə') : t('Satılır')}` });
  if (f.rooms) chips.push({ key: 'rooms', label: `${t('Otaq sayı')}: ${f.rooms}` });
  if (f.lowFuel) chips.push({ key: 'lowFuel', label: t('Yanacaq sərfiyyatı: Az') });
  if (f.positive) chips.push({ key: 'positive', label: t('Reytinq: Müsbət') });
  if (f.bestFirst && !f.cheapFirst) chips.push({ key: 'bestFirst', label: t('Sıralama: Əvvəlcə ən yaxşı') });
  if (f.minRating) chips.push({ key: 'minRating', label: `${t('Reytinq')}: ${t('{n}★ və yuxarı', { n: f.minRating })}` });
  if (f.minReliability) chips.push({ key: 'minReliability', label: `${t('Etibarlılıq')}: ${f.minReliability}+` });
  if (f.cheapFirst) chips.push({ key: 'cheapFirst', label: t('Sıralama: Əvvəlcə ucuz') });
  for (const t of f.terms) chips.push({ key: `term:${t}`, label: `${tr('Açar söz')}: ${TERM_LABELS.get(t) ?? t}` });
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
  else if (key === 'bestFirst') delete next.bestFirst;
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
  /** Cavabın dili */
  lang?: QueryLang;
  /** Səhv yazılış düzəldilibsə, düzəldilmiş sual və bu barədə qeyd */
  query?: string;
  note?: string;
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

const line = (t: ChatTexts, i: Item, n: number) =>
  `${n}. ${i.title} — ${fmtAZN(i.price)}${t.unit(i.priceUnit)}` +
  (i.reviews > 0 ? t.rating(i.rating.toFixed(1)) : t.noReviewsYet) +
  (i.reliability > 0 ? t.reliability(i.reliability) : '');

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
  // Bazanın/saytın özünə istinad: "bazadakı", "saytda olan bütün..."
  'baza', 'bazada*', 'bazadan', 'bazan*', 'sayt*', 'platforma*', 'movcud*', 'butun', 'hamisi*', 'siyahi*',
  // EN
  'i', 'me', 'my', 'a', 'an', 'the', 'for', 'with', 'in', 'of', 'to', 'and', 'or', 'want', 'need', 'find', 'show', 'best', 'good', 'top',
  'cheap*', 'price*', 'under', 'up', 'some', 'any', 'look*', 'buy', 'new', 'used', 'which', 'what', 'is', 'are', 'there', 'please',
  'listing*', 'year', 'around', 'about', 'than', 'less', 'more', 'most', 'recommend*', 'room*', 'bedroom*',
  'database', 'site', 'website', 'available', 'all', 'list',
  // RU
  'я', 'мне', 'хоч*', 'нуж*', 'найд*', 'покаж*', 'для', 'с', 'в', 'на', 'и', 'или', 'до', 'от', 'лучш*', 'как*', 'есть', 'цен*',
  'куп*', 'нов*', 'недорог*', 'дешев*', 'пожалуйста', 'объявл*', 'модел*', 'год*', 'рубл*', 'манат*', 'комнат*', 'самы*',
  'баз*', 'сайт*', 'все', 'всех', 'список',
];
const FILLER_EXACT = new Set(FILLER.filter((w) => !w.endsWith('*')).map(normalize));
const FILLER_STEMS = FILLER.filter((w) => w.endsWith('*')).map((w) => normalize(w.slice(0, -1)));
// Açar söz süzgəci üçün qısa köklər (məs. "ver*") götürülmür: "Verna" kimi model adları itməsin
const FILLER_LONG_STEMS = FILLER_STEMS.filter((s) => s.length >= 4);

/** Söz sorğularda keçən adi köməkçi sözdürmü ("yaxşı", "göstər", "ucuz")? */
function isQueryFiller(word: string): boolean {
  return FILLER_EXACT.has(word) || FILLER_LONG_STEMS.some((s) => word.startsWith(s));
}

const QUERY_MATCHERS = [
  ...CATEGORY_MATCHERS.map((c) => c.match),
  ...CITY_MATCHERS.map((c) => c.match),
  RENT, SALE, LOW_FUEL, POSITIVE, BEST, CHEAP, MIN_WORDS, MAX_WORDS,
];
// "=" ilə başlayan ləqəb yalnız tam söz kimi sayılır ("=mers" → "mersedes" deyil)
const ALIAS_STEMS = TERM_ALIASES.map(([a]) => ({ exact: a.startsWith('='), value: normalize(a.replace(/^=/, '')) })).filter((a) => !a.value.includes(' '));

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
    if (forms.some((f) => ALIAS_STEMS.some((a) => (a.exact ? f === a.value : f.startsWith(a.value) && (a.value.length >= 4 || f === a.value))))) continue;
    if (forms.some(inCorpus)) continue;
    out.push(raw);
  }
  return out;
}


/* ------------------------------------------------------------------ */
/* Səhv yazılmış sözlərin düzəldilməsi: "avtomobl" → "avtomobil"       */
/* ------------------------------------------------------------------ */

/** Damerau–Levenshtein məsafəsi (yerdəyişmə də 1 səhv sayılır); max-dan böyükdürsə max+1 */
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev2: number[] = new Array(b.length + 1).fill(0);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur.push(v);
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    for (let j = 0; j <= b.length; j++) prev2[j] = prev[j];
    prev = cur;
  }
  return prev[b.length];
}

/** Neçə səhvə icazə var: qısa sözlərdə 1, uzunlarda 2 */
const allowed = (len: number) => (len >= 9 ? 2 : 1);

/** Söz üçün ən yaxın düzgün forma (yoxdursa null). İlk hərf eyni olmalıdır: belə səhvlər nadirdir, "iphone" → "phone" kimi yanlış düzəlişlərin qarşısını alır. */
function suggest(word: string): string | null {
  const t = normalize(word);
  if (t.length < 4) return null;
  let best: { text: string; d: number; n: number } | null = null;
  const offer = (text: string, d: number, n: number) => {
    if (!best || d < best.d || (d === best.d && n > best.n)) best = { text, d, n };
  };
  // Bazadakı tam sözlər: "prius", "noutbuk", "mənzil"
  for (const [w, info] of CORPUS_WORDS) {
    if (w[0] !== t[0] || w.length < 4) continue;
    const d = editDistance(t, w, allowed(Math.min(t.length, w.length)));
    if (d > 0 && d <= allowed(Math.min(t.length, w.length))) offer(info.display, d, info.n);
  }
  // Axtarış kökləri (sonra şəkilçi gələ bilər): "avtomobl|lər" → "avtomobil|lər".
  // Kökdən sonra qalan hissə məlum şəkilçi olmalıdır, yoxsa "Ferrari" → "fərq|rari" kimi səhvlər çıxır
  for (const [stem, display] of STEM_WORDS) {
    if (stem[0] !== t[0] || stem.length < 5) continue;
    const max = allowed(stem.length);
    for (let k = stem.length - max; k <= Math.min(t.length, stem.length + max); k++) {
      if (k < 4) continue;
      const rest = t.slice(k);
      if (rest && !SUFFIXES.includes(rest)) continue;
      const d = editDistance(t.slice(0, k), stem, max);
      if (d > 0 && d <= max) offer(display + word.slice(k), d, 1000);
    }
  }
  // Salamlaşma sözləri: "salm" → "salam"
  for (const w of SMALL_TALK_WORDS) {
    if (w[0] !== t[0] || w.length < 4) continue;
    const d = editDistance(t, w, 1);
    if (d === 1) offer(w, d, 500);
  }
  const found = best as { text: string; d: number; n: number } | null;
  return found && normalize(found.text) !== t ? found.text : null;
}

/** Sorğudakı tanınmayan sözləri düzəldir. fixes: [yazılan, düzəldilmiş] */
export function correctTypos(question: string): { text: string; fixes: [string, string][] } {
  const fixes: [string, string][] = [];
  let text = question;
  for (const word of unknownWords(question)) {
    const fix = suggest(word);
    // Düzəliş özü də tanınmırsa (heç bir elanda yoxdursa), ondan istifadə etmirik
    if (!fix || (unknownWords(fix).length > 0 && !SMALL_TALK_WORDS.has(normalize(fix)))) continue;
    fixes.push([word, fix]);
    text = text.replace(new RegExp(`(^|[^\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^\\p{L}\\p{N}])`, 'u'), `$1${fix}`);
  }
  return { text, fixes };
}

/* ------------------------------------------------------------------ */
/* Qısa söhbət: salam, sağ ol, necəsən...                              */
/* ------------------------------------------------------------------ */

// Mətn normalize() ilə qatlanır (ə→e, ı→i, ş→s ...), ona görə sözlər də qatlanmış yazılıb
const SMALL_TALK: { kind: 'hello' | 'how' | 'thanks' | 'bye' | 'who'; words: string[] }[] = [
  { kind: 'hello', words: ['salam', 'slm', 'salamlar', 'aleykum', 'eleykum', 'hi', 'hey', 'hello', 'helo', 'privet', 'привет', 'здравствуйте', 'здравствуй', 'merhaba', 'sabahiniz', 'axsaminiz', 'gununuz', 'xeyir', 'good', 'morning', 'evening', 'ассалам'] },
  { kind: 'how', words: ['necesen', 'necesiz', 'nətərsən', 'netersen', 'neters', 'nece', 'necesen?', 'how', 'are', 'you', 'как', 'дела', 'ты', 'вы', 'nasilsin', 'yaxsiyam', 'yaxsi', 'sen', 'siz', 'ne', 'var'] },
  { kind: 'thanks', words: ['sagol', 'sag', 'ol', 'olun', 'sagolun', 'tesekkur', 'tesekkurler', 'tsk', 'cox', 'thanks', 'thank', 'thx', 'спасибо', 'благодарю', 'ela', 'super', 'ok', 'oldu', 'yaxsi', 'baa', 'basa', 'dusdum', 'aydindir'] },
  { kind: 'bye', words: ['helelik', 'sagolun', 'gorusenedek', 'bye', 'goodbye', 'пока', 'до', 'свидания', 'xudahafiz'] },
  { kind: 'who', words: ['sen', 'siz', 'kimsen', 'kimsiz', 'kim', 'nesen', 'ne', 'edirsen', 'ede', 'bilirsen', 'bilersen', 'komek', 'kömək', 'help', 'who', 'what', 'can', 'do', 'are', 'you', 'кто', 'что', 'умеешь', 'помощь', 'sual'] },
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

/** Elanların mənbəyi: brauzerdəki siyahı və ya baza (listingSource.ts) */
export interface ChatSearch {
  prepare: (text: string) => Promise<void>;
  search: (filters: Filters, limit: number, sort?: SortKey) => Promise<SearchResult>;
}

type ChatContext = { lastItems: Item[]; category: CategoryId | null; deep: boolean; prevLang?: QueryLang; source: ChatSearch };

/** AI-yə göndərilən namizədlərin sayı */
const POOL = 12;

export async function answerQuestion(question: string, ctx: ChatContext): Promise<ChatAnswer> {
  // Cavab sualın dilində verilir (az/en/ru); dil bilinmirsə əvvəlki sualın dili
  const lang = chatLang(question, ctx.prevLang);
  // Səhv yazılmış sözlər düzəldilir və cavabın əvvəlində bildirilir
  const talk = smallTalk(question);
  if (!talk) await ctx.source.prepare(question);
  const { text: fixed, fixes } = talk ? { text: question, fixes: [] } : correctTypos(question);
  if (fixes.length) await ctx.source.prepare(fixed);
  const answer = await answerCore(fixed, ctx, lang);
  if (!fixes.length) return answer;
  const note = smallTalk(fixed) ? '' : CHAT_TEXTS[lang].corrected(fixes);
  return { ...answer, text: note ? `${note}\n\n${answer.text}` : answer.text, query: fixed, note };
}

async function answerCore(question: string, ctx: ChatContext, lang: QueryLang): Promise<ChatAnswer> {
  const t = CHAT_TEXTS[lang];

  // Salam, sağ ol və s.: elan axtarmırıq, əvvəlki nəticələri də təkrar göstərmirik
  const chat = smallTalk(question);
  if (chat) return { text: t[chat], items: [], pool: [], lang };

  const norm = normalize(question);
  const tokens = tokenize(norm);
  const parsed = parseQuery(question, null);
  const f = parsed.filters;
  const newSubject = Boolean(f.category || f.terms.length || f.city || f.deal || f.rooms);
  const followUp = ctx.lastItems.length > 0 && (!newSubject || (REFERS_BACK(norm, tokens) && !f.category));

  let found: SearchResult;
  if (followUp) {
    const inBudget = ctx.lastItems.filter(
      (i) =>
        (f.maxPrice === undefined || i.price <= f.maxPrice) && (f.minPrice === undefined || i.price >= f.minPrice),
    );
    found = toResult(inBudget.length ? inBudget : ctx.lastItems);
  } else {
    if (!f.category && parsed.understood) f.category = ctx.category;
    // "ən yaxşı" tipli suallar süzgəc deyil, sıralama niyyətidir
    found = await ctx.source.search({ ...f, positive: undefined, bestFirst: undefined }, POOL);
  }
  const pool = found.items;

  const cat = getCategory(f.category);
  if (cat && categoryCount(cat.id) === 0) {
    const filled = CATEGORIES.filter((c) => categoryCount(c.id) > 0).map((c) => t.categoryName(c.id).toLowerCase());
    return { text: t.emptyCategory(t.categoryName(cat.id), filled), items: [], lang };
  }
  // Sorğuda bazada olmayan şey varsa (məs. "Ferrari"), oxşar elanlar göstərmək əvəzinə açıq deyirik
  if (!followUp) {
    const missing = unknownWords(question);
    if (missing.length) {
      const what = missing.map((w) => (lang === 'ru' ? `«${w}»` : `“${w}”`)).join(', ');
      const inCat = cat && categoryCount(cat.id) > 0 ? { name: t.categoryName(cat.id), count: categoryCount(cat.id) } : undefined;
      return { text: t.missing(what, inCat), items: [], pool: [], lang };
    }
  }
  if (!parsed.understood && !followUp) return { text: t.notUnderstood, items: [], lang };
  if (!pool.length) return { text: t.noneFound, items: [], pool: [], lang };

  const meta = getCategory(found.category);
  let ranked = pool;
  let intro: string;
  let outro = '';

  if (ASK_RELIABLE(norm, tokens)) {
    ranked = followUp ? [...pool].sort(SORTS.reliability) : (await ctx.source.search({ ...f, positive: undefined, bestFirst: undefined }, POOL, 'reliability')).items;
    const [a, b] = ranked;
    intro = t.reliableTop(a.title, a.reliability, a.reviews);
    if (a.reliability === 0) intro = t.reliableNoData;
    else if (b) outro = [t.behind(b.title, a.reliability - b.reliability), sentence(t.topPro(a.title), [a.pros[0]])].filter(Boolean).join(' ');
  } else if (ASK_CHEAPEST(norm, tokens) || f.cheapFirst) {
    ranked = followUp ? [...pool].sort((a, b) => a.price - b.price) : (await ctx.source.search({ ...f, positive: undefined, bestFirst: undefined, cheapFirst: true }, POOL)).items;
    const a = ranked[0];
    intro = t.cheapest(a.title, `${fmtAZN(a.price)}${t.unit(a.priceUnit)}`);
    outro = sentence(t.caution, [a.cons[0]]);
  } else if (ASK_COMPARE(norm, tokens)) {
    const [a, b] = ranked;
    intro = b
      ? t.compare(a.title, b.title, fmtAZN(Math.abs(a.price - b.price)), a.reliability > 0 && b.reliability > 0 ? [a.reliability, b.reliability] : undefined)
      : t.compareOnlyOne(a.title);
    if (meta && b && a.metric > 0 && b.metric > 0) {
      const better = (meta.lowerIsBetter ? a.metric <= b.metric : a.metric >= b.metric) ? a : b;
      outro = t.metricLead(t.metricLabel(meta.id), better.title, fmtMetric(better.metric, meta.metricUnit));
    }
  } else if (ASK_REVIEWS(norm, tokens)) {
    const a = ranked[0];
    const sent = avgSentiment(ranked.slice(0, 3));
    intro = t.reviewStats(sent.positive, sent.negative);
    outro = [sentence(t.mostPraised(a.title), [a.pros[0]]), sentence(t.mostComplaint, [a.cons[0]])].filter(Boolean).join(' ');
    if (sent.positive + sent.negative === 0) intro = t.noReviews;
  } else {
    const a = ranked[0];
    intro = t.best(a.title, `${fmtAZN(a.price)}${t.unit(a.priceUnit)}`, f.maxPrice !== undefined ? fmtAZN(f.maxPrice) : undefined);
    outro = [sentence(t.reason, [a.pros[0], a.pros[1]]), sentence(t.consider, [a.cons[0]])].filter(Boolean).join(' ');
  }

  const top = ranked.slice(0, 3);
  const list = top.map((i, n) => line(t, i, n + 1)).join('\n');
  let text = [intro, t.count(found.total, top.length), list, outro].filter(Boolean).join('\n\n');

  let sources: ChatSource[] | undefined;
  if (ctx.deep) {
    const scope = meta ? t.categoryName(meta.id) : t.allCategories;
    sources = [
      { label: t.sourceListings(scope), count: found.total },
      { label: t.sourceReviews, count: found.reviews },
      { label: t.sourceSpecs, count: found.total * 3 },
    ];
    text += `\n\n${t.deep(found.total, found.reviews, fmtAZN(found.medianPrice), fmtAZN(found.minPrice), fmtAZN(found.maxPrice))}`;
  }

  return { text, items: top, pool: ranked.slice(0, POOL), sources, lang };
}

export function isDataCategory(id: CategoryId | null): id is DataCategoryId {
  return id !== null && (DATA_CATEGORIES as string[]).includes(id);
}

export const ALL_CATEGORY_IDS = CATEGORIES.map((c) => c.id);
