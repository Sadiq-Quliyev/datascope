import { DATA_CATEGORIES } from '../data/mockData';
import type { DataCategoryId, Item, Sentiment, Spec } from '../types';
import { supabase } from './supabase';

type Row = Record<string, unknown>;

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback = 0): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
};
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function specs(v: unknown): Spec[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((x) => (x && typeof x === 'object' ? (x as Row) : null))
    .filter((x): x is Row => x !== null)
    .map((x) => ({ label: str(x.label), value: str(x.value) }))
    .filter((x) => x.label && x.value);
}

function sentiment(v: unknown): Sentiment {
  const o = v && typeof v === 'object' ? (v as Row) : {};
  return { positive: num(o.positive), neutral: num(o.neutral), negative: num(o.negative) };
}

/** "listings" cədvəlinin sətrini tətbiqin Item tipinə çevirir; yararsız sətirlər atılır. */
export function rowToItem(row: Row): Item | null {
  const category = str(row.category);
  if (!(DATA_CATEGORIES as string[]).includes(category)) return null;
  const id = str(row.id);
  const title = str(row.title);
  const price = num(row.price, NaN);
  if (!id || !title || !Number.isFinite(price)) return null;
  const deal = str(row.deal);
  const rooms = num(row.rooms, 0);
  return {
    id,
    category: category as DataCategoryId,
    title,
    subtitle: str(row.subtitle),
    brand: str(row.brand),
    price,
    priceUnit: str(row.price_unit) || undefined,
    city: str(row.city),
    rating: num(row.rating),
    reviews: num(row.reviews),
    reliability: num(row.reliability),
    metric: num(row.metric),
    specs: specs(row.specs),
    tags: strList(row.tags),
    sentiment: sentiment(row.sentiment),
    pros: strList(row.pros),
    cons: strList(row.cons),
    hue: num(row.hue, 210),
    deal: deal === 'rent' || deal === 'sale' ? deal : undefined,
    rooms: rooms > 0 ? rooms : undefined,
  };
}

export async function fetchListings(): Promise<Item[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('listings').select('*').limit(5000);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Row[]).map(rowToItem).filter((i): i is Item => i !== null);
}

export async function fetchFavorites(userId: string): Promise<string[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('favorites').select('item_id').eq('user_id', userId);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Row[]).map((r) => str(r.item_id)).filter(Boolean);
}

export async function setFavorite(userId: string, itemId: string, on: boolean): Promise<void> {
  if (!supabase) return;
  if (on) {
    const { error } = await supabase.from('favorites').upsert({ user_id: userId, item_id: itemId });
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from('favorites').delete().eq('user_id', userId).eq('item_id', itemId);
    if (error) throw new Error(error.message);
  }
}
