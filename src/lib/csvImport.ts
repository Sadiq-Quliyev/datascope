import { getCategory } from '../data/mockData';
import { normalize } from './searchEngine';
import type { DataCategoryId, Item } from '../types';

/**
 * Cədvəldən (CSV) toplu elan yükləmə.
 * Excel/Google Sheets-də doldurulan şablon CSV kimi saxlanılır və admin panelindən yüklənir.
 * Ayırıcı nöqtəli vergül (;) və ya vergül (,) ola bilər, ikisi də avtomatik tanınır.
 */

/** Şablondakı sütunlar, ardıcıllıqla. */
export const TEMPLATE_COLUMNS = [
  'kateqoriya',
  'başlıq',
  'qısa_təsvir',
  'brend',
  'qiymət',
  'şəhər',
  'elan_növü',
  'otaq',
  'göstərici',
  'reytinq',
  'rəy_sayı',
  'etibarlılıq',
  'xüsusiyyətlər',
  'açar_sözlər',
  'üstünlüklər',
  'çatışmazlıqlar',
  'mənbə_link',
  'şəkil_link',
  'id',
] as const;

type Column = (typeof TEMPLATE_COLUMNS)[number];

export interface ImportRow {
  item: Item;
  sourceUrl: string | null;
  line: number;
}

export interface ImportProblem {
  line: number;
  message: string;
}

export interface ImportResult {
  rows: ImportRow[];
  problems: ImportProblem[];
  /** Başlığı “NÜMUNƏ” ilə başlayan, qəsdən buraxılan şablon sətirləri */
  skipped: number;
}

/* ------------------------------------------------------------------ */
/* CSV oxuma                                                           */
/* ------------------------------------------------------------------ */

/** Dırnaqları, dırnaq içində ayırıcını və sətir keçidini düzgün oxuyan sadə CSV oxuyucu. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const delim = (firstLine.match(/;/g)?.length ?? 0) >= (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/* ------------------------------------------------------------------ */
/* Dəyərlərin çevrilməsi                                               */
/* ------------------------------------------------------------------ */

/** Sıra vacibdir: əvvəlcə daha dəqiq sözlər yoxlanır. */
const CATEGORY_WORDS: [string, DataCategoryId][] = [
  ['video oyun', 'games'],
  ['oyun', 'games'],
  ['game', 'games'],
  ['film', 'movies'],
  ['kino', 'movies'],
  ['eylence', 'movies'],
  ['movie', 'movies'],
  ['geyim', 'clothing'],
  ['paltar', 'clothing'],
  ['clothing', 'clothing'],
  ['is elan', 'jobs'],
  ['vakansiya', 'jobs'],
  ['maas', 'jobs'],
  ['job', 'jobs'],
  ['restoran', 'restaurants'],
  ['kafe', 'restaurants'],
  ['restaurant', 'restaurants'],
  ['seyahet', 'travel'],
  ['tur', 'travel'],
  ['travel', 'travel'],
  ['aviabilet', 'travel'],
  ['muzey', 'travel'],
  ['qoruq', 'travel'],
  ['cars', 'cars'],
  ['avtomobil', 'cars'],
  ['masin', 'cars'],
  ['realestate', 'realestate'],
  ['emlak', 'realestate'],
  ['ev', 'realestate'],
  ['menzil', 'realestate'],
  ['electronics', 'electronics'],
  ['elektronika', 'electronics'],
  ['noutbuk', 'electronics'],
  ['laptop', 'electronics'],
  ['guitars', 'guitars'],
  ['gitar', 'guitars'],
  ['musiqi', 'guitars'],
];

function category(raw: string): DataCategoryId | null {
  const n = normalize(raw);
  if (!n) return null;
  if (n === 'is' || n === 'iş') return 'jobs';
  const hit = CATEGORY_WORDS.find(([word]) => n === word || n.startsWith(word));
  return hit ? hit[1] : null;
}

function deal(raw: string): 'rent' | 'sale' | null | 'bad' {
  const n = normalize(raw);
  if (!n) return null;
  if (n.startsWith('kiray') || n === 'rent' || n.startsWith('icar')) return 'rent';
  if (n.startsWith('satil') || n.startsWith('satis') || n === 'sale') return 'sale';
  return 'bad';
}

/** "27 500", "27.500", "27500,50", "1 999 AZN" kimi yazılışları rəqəmə çevirir. Boşdursa null. */
export function parseNumber(raw: string): number | null | 'bad' {
  let s = raw.replace(/azn|manat|₼|\/ay|m²|m2/gi, '').replace(/[\s ]/g, '').trim();
  if (!s) return null;
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, ''); // minlik ayırıcı
  else s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : 'bad';
}

const list = (raw: string, sep: RegExp) => raw.split(sep).map((x) => x.trim()).filter(Boolean);

function slug(text: string): string {
  return normalize(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'elan';
}

/* ------------------------------------------------------------------ */
/* Cədvəl → elanlar                                                    */
/* ------------------------------------------------------------------ */

const HEADER_ALIASES: Record<string, Column> = {
  ...(Object.fromEntries(TEMPLATE_COLUMNS.map((c) => [normalize(c).replace(/[\s-]+/g, '_'), c])) as Record<string, Column>),
  // Şəkil sütununun başqa adları
  sekil: 'şəkil_link',
  image: 'şəkil_link',
  image_url: 'şəkil_link',
};

/**
 * CSV mətnini elanlara çevirir. Hər sətir ayrıca yoxlanır: səhv sətirlər problemlər
 * siyahısına düşür, düzgün olanlar yüklənməyə hazır olur.
 */
export function rowsFromCsv(text: string): ImportResult {
  const table = parseCsv(text).filter((r) => r.some((c) => c.trim()));
  const problems: ImportProblem[] = [];
  if (table.length === 0) return { rows: [], problems: [{ line: 1, message: 'Fayl boşdur.' }], skipped: 0 };

  const header = table[0].map((h) => HEADER_ALIASES[normalize(h).replace(/[\s-]+/g, '_')]);
  const missing = (['kateqoriya', 'başlıq', 'qiymət'] as Column[]).filter((c) => !header.includes(c));
  if (missing.length) {
    return {
      rows: [],
      problems: [{ line: 1, message: `Başlıq sətrində bu sütunlar yoxdur: ${missing.join(', ')}. Şablondakı başlıq sətrini dəyişməyin.` }],
      skipped: 0,
    };
  }

  const rows: ImportRow[] = [];
  const seen = new Set<string>();
  let skipped = 0;
  table.slice(1).forEach((cells, idx) => {
    const line = idx + 2; // Excel-dəki sətir nömrəsi
    const get = (c: Column) => {
      const i = header.indexOf(c);
      return i >= 0 ? (cells[i] ?? '').trim() : '';
    };
    const fail = (message: string) => problems.push({ line, message });

    if (normalize(get('başlıq')).startsWith('numune')) {
      skipped++;
      return;
    }
    const cat = category(get('kateqoriya'));
    if (!cat) return fail(`Kateqoriya tanınmadı: “${get('kateqoriya')}”. Yazın: Avtomobil, Əmlak, Elektronika, Musiqi alətləri, Oyun, Film, Geyim, İş, Restoran və ya Muzey.`);
    const title = get('başlıq');
    if (title.length < 3) return fail('Başlıq boşdur və ya çox qısadır.');
    const price = parseNumber(get('qiymət'));
    if (price === null || price === 'bad' || price <= 0) return fail(`Qiymət rəqəm deyil: “${get('qiymət')}”.`);

    const d = deal(get('elan_növü'));
    if (d === 'bad') return fail(`Elan növü “kirayə” və ya “satılır” olmalıdır: “${get('elan_növü')}”.`);
    if (cat === 'realestate' && !d) return fail('Əmlak üçün elan növünü yazın: kirayə və ya satılır.');

    const nums: Record<'otaq' | 'göstərici' | 'reytinq' | 'rəy_sayı' | 'etibarlılıq', number> = {
      otaq: 0,
      göstərici: 0,
      reytinq: 0,
      rəy_sayı: 0,
      etibarlılıq: 0,
    };
    for (const key of Object.keys(nums) as (keyof typeof nums)[]) {
      const v = parseNumber(get(key));
      if (v === 'bad') return fail(`“${key}” sütunu rəqəm olmalıdır: “${get(key)}”.`);
      nums[key] = v ?? 0;
    }
    if (nums.reytinq < 0 || nums.reytinq > 5) return fail('Reytinq 0 ilə 5 arasında olmalıdır.');
    if (nums.etibarlılıq < 0 || nums.etibarlılıq > 100) return fail('Etibarlılıq 0 ilə 100 arasında olmalıdır.');

    const specParts = list(get('xüsusiyyətlər'), /[;\n]/);
    const badSpec = specParts.find((p) => !p.includes(':'));
    if (badSpec) return fail(`Xüsusiyyət “Ad: dəyər” formasında olmalıdır: “${badSpec}”.`);

    const city = get('şəhər');
    const id = get('id') || `csv-${cat}-${slug(`${title} ${city}`)}`;
    if (seen.has(id)) return fail(`Bu elan faylda təkrarlanır (eyni kateqoriya, başlıq və şəhər): “${title}”.`);
    seen.add(id);

    const link = get('mənbə_link');
    const image = get('şəkil_link');
    rows.push({
      line,
      sourceUrl: /^https?:\/\//i.test(link) ? link : null,
      item: {
        id,
        category: cat,
        title,
        subtitle: get('qısa_təsvir'),
        brand: get('brend'),
        price,
        priceUnit: d === 'rent' ? '/ay' : getCategory(cat)?.priceUnit,
        city,
        rating: nums.reytinq,
        reviews: Math.round(nums.rəy_sayı),
        reliability: Math.round(nums.etibarlılıq),
        metric: nums.göstərici,
        specs: specParts.map((p) => {
          const i = p.indexOf(':');
          return { label: p.slice(0, i).trim(), value: p.slice(i + 1).trim() };
        }),
        tags: list(get('açar_sözlər'), /[,;]/).map((t) => t.toLowerCase()),
        sentiment: { positive: 0, neutral: 0, negative: 0 },
        pros: list(get('üstünlüklər'), /[;\n]/),
        cons: list(get('çatışmazlıqlar'), /[;\n]/),
        hue: [...id].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7),
        deal: d ?? undefined,
        rooms: cat === 'realestate' && nums.otaq > 0 ? Math.round(nums.otaq) : undefined,
        image: /^https?:\/\//i.test(image) ? image : undefined,
      },
    });
  });

  return { rows, problems, skipped };
}
