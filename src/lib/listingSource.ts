import { getItem, rememberItems, replaceItems, setServerStats } from '../data/mockData';
import type { Filters, Item, ParsedQuery, SearchResult, SortKey } from '../types';
import { fetchFacets, fetchItemsByIds, fetchListings, fetchSearch, fetchSearchMeta, fetchTermCategories, fetchVocab } from './api';
import { scoreListings } from './reliability';
import { correctTypos, mergeVocab, parseQuery, queryWords, rebuildIndex, runSearch, setTermCategories, toResult, unresolvedTerms, useRemoteIndex } from './searchEngine';
import type { ChatSearch } from './searchEngine';
import { supabase } from './supabase';

/**
 * Elanların mənbəyi. İki iş rejimi var:
 *   - baza: axtarış Supabase-də aparılır, brauzerə yalnız göstərilən elanlar gəlir (upgrade-v14.sql);
 *   - brauzer: bütün elanlar yaddaşdadır (demo məlumat və ya upgrade-v14.sql hələ işə salınmayıb).
 * Ekranlar yalnız bu faylın funksiyalarını çağırır və hansı rejimin işlədiyini bilmir.
 */
let server = false;
export const isServerSearch = () => server;

let markReady: () => void = () => undefined;
/** İlk yükləmə bitənə qədər axtarış gözləyir ki, demo elanlar real nəticə kimi göstərilməsin */
const ready: Promise<void> = supabase ? new Promise((resolve) => (markReady = resolve)) : Promise.resolve();

/** Bazaya qoşulur və ya məlumatı yeniləyir. Qaytarır: bazadakı elanların sayı */
export async function connectListings(): Promise<number> {
  try {
    const meta = await fetchSearchMeta();
    if (meta) {
      const total = Object.values(meta.categories).reduce((n, c) => n + (c?.count ?? 0), 0);
      if (!total) return 0; // baza boşdur: nümunə elanlar qalır
      server = true;
      replaceItems([]);
      missing.clear();
      vocabLoads.clear();
      setServerStats(meta);
      useRemoteIndex();
      return total;
    }
    const items = await fetchListings();
    if (items.length) {
      // Bazada balı olmayan elanlara etibarlılıq balı hesablanır
      replaceItems(scoreListings(items));
      rebuildIndex();
    }
    return items.length;
  } finally {
    markReady();
  }
}

export async function searchListings(filters: Filters, page: { offset?: number; limit: number; sort?: SortKey }): Promise<SearchResult> {
  await ready;
  const { offset = 0, limit, sort } = page;
  if (!server) return toResult(runSearch(filters, sort), offset, limit);
  const result = await fetchSearch(filters, offset, limit, sort);
  rememberItems(result.items);
  return result;
}

/** Süzgəcə uyğun bütün elanlar (admin panelində fayla yükləmək üçün) */
export async function fetchAllMatching(filters: Filters, sort?: SortKey): Promise<Item[]> {
  const out: Item[] = [];
  for (;;) {
    const { items } = await searchListings(filters, { offset: out.length, limit: 1000, sort });
    out.push(...items);
    if (items.length < 1000) return out;
  }
}

export const RATING_STEPS = [3, 4, 4.5];
export const RELIABILITY_STEPS = [60, 70, 80, 90];

/** Süzgəc panelində hər seçimin yanında neçə elan qalacağı */
export async function facetCounts(filters: Filters): Promise<{ rating: Record<string, number>; reliability: Record<string, number> }> {
  await ready;
  if (server) return fetchFacets(filters);
  const count = (steps: number[], key: 'minRating' | 'minReliability') => Object.fromEntries(steps.map((n) => [String(n), runSearch({ ...filters, [key]: n }).length]));
  return { rating: count(RATING_STEPS, 'minRating'), reliability: count(RELIABILITY_STEPS, 'minReliability') };
}

/** Sorğu → lüğətin yüklənməsi: eyni sorğunun sözləri bir dəfə gətirilir */
const vocabLoads = new Map<string, Promise<void>>();

function loadVocab(text: string): Promise<void> {
  const { norm, tokens, forms } = queryWords(text);
  if (!tokens.length) return Promise.resolve();
  let load = vocabLoads.get(norm);
  if (!load) {
    load = fetchVocab(norm, tokens, forms).then(mergeVocab);
    load.catch(() => vocabLoads.delete(norm));
    vocabLoads.set(norm, load);
  }
  return load;
}

async function loadTermCategories(text: string): Promise<void> {
  const terms = unresolvedTerms(text);
  if (terms.length) setTermCategories(terms, await fetchTermCategories(terms));
}

/** Sorğunu təhlil etmək üçün lazım olan sözləri bazadan gətirir */
async function prepare(text: string): Promise<void> {
  await ready;
  if (!server) return;
  await loadVocab(text);
  await loadTermCategories(text);
}

let warmed = false;
/**
 * İstifadəçi yazarkən çağırılır: sözlər əvvəlcədən gətirilir ki, "Axtar" basılanda yalnız nəticələr gözlənilsin.
 * Birinci dəfə axtarış funksiyalarına da yüngül sorğu gedir: brauzerin icazə yoxlaması (CORS) qabaqcadan bitir.
 */
export function warmQuery(text: string): void {
  if (!server) return;
  if (!warmed) {
    warmed = true;
    // offset > 0: baza ümumi sayları hesablamır
    fetchSearch({ category: null, terms: [] }, 1, 1).catch(() => undefined);
    fetchTermCategories([]).catch(() => undefined);
  }
  if (text.trim().length >= 3) loadVocab(text).catch(() => undefined);
}

export interface PreparedQuery {
  text: string;
  /** Düzəldilmiş sözlər: [yazılan, düzəldilmiş] */
  fixes: [string, string][];
  parsed: ParsedQuery;
  /** parsed.filters üzrə nəticələrin ilk səhifəsi; yoxdursa, ayrıca axtarılmalıdır */
  result?: SearchResult;
}

/**
 * Sorğunu süzgəclərə çevirir və nəticələri gətirir; fix: səhv yazılmış sözlər düzəldilsin ("mersedes" → "Mercedes").
 * Bazaya gedən sorğular paralel göndərilir, çünki vaxtın çoxunu baza yox, internet aparır.
 */
export async function understandQuery(raw: string, options: { fix: boolean; limit: number; cheapFirst?: boolean }): Promise<PreparedQuery> {
  await ready;
  const parse = (text: string): ParsedQuery => {
    const parsed = parseQuery(text, null);
    const { filters } = parsed;
    if (options.cheapFirst && filters.cheapFirst === undefined && !filters.bestFirst) filters.cheapFirst = true;
    return parsed;
  };
  if (server) await loadVocab(raw);
  const { text, fixes } = options.fix ? correctTypos(raw) : { text: raw, fixes: [] };
  if (!server) return { text, fixes, parsed: parse(text) };

  const run = () => {
    const { filters } = parse(text);
    // Açar sözlər tək kateqoriyadadırsa, həmin süzgəc nəticəni dəyişmir: kateqoriyanı gözləmədən axtarmaq olar
    const page = Promise.all([fetchSearch(filters, 0, options.limit), loadTermCategories(text)]).then(
      ([result]) => result,
      () => undefined, // ekran nəticəni özü yenidən istəyəcək və xətanı göstərəcək
    );
    return { filters, page };
  };
  // Kateqoriya açar sözlərdən tapılıb sonradan əlavə oluna bilər: nəticə eyni qalır, ona görə müqayisə edilmir
  const same = (a: Filters, b: Filters) => JSON.stringify({ ...a, category: null }) === JSON.stringify({ ...b, category: null });
  let search = run();
  if (fixes.length) {
    // Düzəldilmiş sözlərin lüğəti süzgəcləri dəyişsə, axtarış təkrarlanır
    await loadVocab(text);
    if (!same(parse(text).filters, search.filters)) search = run();
  }
  const result = await search.page;
  const parsed = parse(text);
  if (!result || !same(parsed.filters, search.filters)) return { text, fixes, parsed };
  rememberItems(result.items);
  return { text, fixes, parsed, result };
}

export const chatSearch: ChatSearch = {
  prepare,
  search: (filters, limit, sort) => searchListings(filters, { limit, sort }),
};

/** Bazada artıq olmayan elanlar: təkrar soruşulmur */
const missing = new Set<string>();

/** id-si verilən elanları yaddaşa yükləyir. Yeni elan gəldisə, true */
export async function ensureItems(ids: string[]): Promise<boolean> {
  await ready;
  if (!server) return false;
  const wanted = [...new Set(ids)].filter((id) => !getItem(id) && !missing.has(id));
  if (!wanted.length) return false;
  const items = await fetchItemsByIds(wanted);
  rememberItems(items);
  for (const id of wanted) if (!getItem(id)) missing.add(id);
  return items.length > 0;
}

