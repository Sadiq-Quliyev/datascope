import { getItem, rememberItems, replaceItems, setServerStats } from '../data/mockData';
import type { Filters, Item, ParsedQuery, SearchResult, SortKey } from '../types';
import { fetchFacets, fetchItemsByIds, fetchListings, fetchSearch, fetchSearchMeta, fetchTermCategories, fetchVocab } from './api';
import { scoreListings } from './reliability';
import { correctTypos, mergeVocab, parseQuery, queryTerms, queryWords, rebuildIndex, runSearch, setTermCategories, toResult, useRemoteIndex } from './searchEngine';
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

/** Sorğunu təhlil etmək üçün lazım olan sözləri bazadan gətirir */
async function prepare(text: string): Promise<void> {
  await ready;
  if (!server) return;
  const { norm, tokens, forms } = queryWords(text);
  if (!tokens.length) return;
  mergeVocab(await fetchVocab(norm, tokens, forms));
  const terms = queryTerms(text);
  if (terms.length) setTermCategories(terms, await fetchTermCategories(terms));
}

export interface PreparedQuery {
  text: string;
  /** Düzəldilmiş sözlər: [yazılan, düzəldilmiş] */
  fixes: [string, string][];
  parsed: ParsedQuery;
}

/** Sorğunu süzgəclərə çevirir; fix: səhv yazılmış sözlər düzəldilsin ("mersedes" → "Mercedes") */
export async function understandQuery(raw: string, fix = true): Promise<PreparedQuery> {
  await prepare(raw);
  const { text, fixes } = fix ? correctTypos(raw) : { text: raw, fixes: [] };
  if (fixes.length) await prepare(text);
  return { text, fixes, parsed: parseQuery(text, null) };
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

