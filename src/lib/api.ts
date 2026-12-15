import { DATA_CATEGORIES } from '../data/mockData';
import { itemToRow } from './listingRow';
import type { CategoryId, CategoryStats, DataCategoryId, Filters, Item, ListingStatus, PriceAlert, PricePoint, Review, SearchResult, Sentiment, SortKey, Spec } from '../types';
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
    // Admin bal yazmayıbsa, bazanın hesabladığı bal (upgrade-v14.sql)
    reliability: num(row.reliability) || num(row.rel),
    reliabilityNotes: strList(row.rel_notes).length ? strList(row.rel_notes) : undefined,
    score: typeof row.score === 'number' ? row.score : undefined,
    metric: num(row.metric),
    specs: specs(row.specs),
    tags: strList(row.tags),
    sentiment: sentiment(row.sentiment),
    pros: strList(row.pros),
    cons: strList(row.cons),
    hue: num(row.hue, 210),
    deal: deal === 'rent' || deal === 'sale' ? deal : undefined,
    rooms: rooms > 0 ? rooms : undefined,
    sourceUrl: /^https?:\/\//i.test(str(row.source_url)) ? str(row.source_url) : undefined,
    image: /^https?:\/\//i.test(str(row.image_url)) ? str(row.image_url) : undefined,
    contact: str(row.contact) || undefined,
    status: row.status === 'pending' || row.status === 'rejected' || row.status === 'approved' ? row.status : undefined,
    ownerId: str(row.owner_id) || undefined,
  };
}

const PAGE_SIZE = 1000;
const MAX_HISTORY = 20000;

export async function fetchListings(): Promise<Item[]> {
  if (!supabase) return [];
  // Supabase bir sorğuya ən çox 1000 sətir qaytarır: hamısını səhifə-səhifə alırıq.
  // id-yə görə sıralama vacibdir, yoxsa səhifələr arasında elan təkrarlana və ya itə bilər.
  const data: Row[] = [];
  for (;;) {
    const { data: page, error } = await supabase.from('listings').select('*').order('id').range(data.length, data.length + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    data.push(...((page ?? []) as Row[]));
    if (!page || page.length < PAGE_SIZE) break;
  }
  // Saytda yalnız təsdiqlənmiş elanlar göstərilir (sahib və admin gözləyənləri də ala bilər)
  return data
    .map(rowToItem)
    .filter((i): i is Item => i !== null && (i.status === undefined || i.status === 'approved'));
}

/* ------------------------------------------------------------------ */
/* Bazada axtarış (upgrade-v14.sql)                                    */
/* ------------------------------------------------------------------ */

const obj = (v: unknown): Row => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : {});
const toItems = (v: unknown): Item[] => (Array.isArray(v) ? (v as Row[]).map(rowToItem).filter((i): i is Item => i !== null) : []);

async function callRpc(name: string, args: Record<string, unknown>): Promise<unknown> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}

async function fetchStat(key: 'meta' | 'trend'): Promise<unknown> {
  if (!supabase) return null;
  const { data, error } = await supabase.from('search_stats').select('value').eq('key', key).maybeSingle();
  if (error) {
    // Cədvəl yoxdur: upgrade-v14.sql işə salınmayıb. Başqa xətada (internet və s.) köhnə üsula keçmirik,
    // yoxsa bütün elanlar telefona yüklənərdi
    if (/PGRST205|42P01/.test(error.code ?? '') || /search_stats/.test(error.message)) return null;
    throw new Error(error.message);
  }
  return (data as Row | null)?.value ?? null;
}

/** Kateqoriya sayları və şəhərlər; upgrade-v14.sql işə salınmayıbsa, null */
export async function fetchSearchMeta(): Promise<{ categories: Partial<Record<CategoryId, CategoryStats>>; cities: string[] } | null> {
  const value = await fetchStat('meta');
  if (!value) return null;
  const categories: Partial<Record<CategoryId, CategoryStats>> = {};
  const orNull = (v: unknown) => (v === null || v === undefined ? null : num(v));
  for (const [id, raw] of Object.entries(obj(obj(value).categories))) {
    if (!(DATA_CATEGORIES as string[]).includes(id)) continue;
    const c = obj(raw);
    categories[id as CategoryId] = {
      count: num(c.count),
      min: num(c.min),
      median: num(c.median),
      max: num(c.max),
      avg: num(c.avg),
      avgRent: orNull(c.avgRent),
      rating: orNull(c.rating),
      reliability: orNull(c.reliability),
      incomplete: num(c.incomplete),
      student: c.student === true,
    };
  }
  return { categories, cities: strList(obj(value).cities) };
}

/** Gün üzrə qiymət indeksi: ilk qeyd günü = 100 */
export async function fetchTrend(): Promise<{ date: string; values: Partial<Record<CategoryId, number>> }[]> {
  const value = await fetchStat('trend');
  return (Array.isArray(value) ? (value as Row[]) : []).map((r) => ({ date: str(r.date), values: obj(r.values) as Partial<Record<CategoryId, number>> }));
}

export async function fetchSearch(filters: Filters, offset: number, limit: number, sort?: SortKey): Promise<SearchResult> {
  const r = obj(await callRpc('search_listings', { p_filters: filters, p_offset: offset, p_limit: limit, p_sort: sort ?? null }));
  const reviews = num(r.reviews);
  const positive = reviews ? Math.round(num(r.positive) / reviews) : 0;
  const negative = reviews ? Math.round(num(r.negative) / reviews) : 0;
  return {
    items: toItems(r.items),
    total: num(r.total),
    category: (str(r.category) || null) as CategoryId | null,
    reviews,
    sentiment: { positive, negative, neutral: reviews ? 100 - positive - negative : 0 },
    minPrice: num(r.minPrice),
    medianPrice: num(r.medianPrice),
    maxPrice: num(r.maxPrice),
  };
}

/** Süzgəc seçimlərinin yanında neçə elan qalacağı: { "4": 12, ... } */
export async function fetchFacets(filters: Filters): Promise<{ rating: Record<string, number>; reliability: Record<string, number> }> {
  const r = obj(await callRpc('search_facets', { p_filters: filters }));
  return { rating: obj(r.rating) as Record<string, number>, reliability: obj(r.reliability) as Record<string, number> };
}

export interface VocabWord {
  word: string;
  display: string;
  n: number;
  corpus: boolean;
  term: boolean;
  brand: boolean;
}

export async function fetchVocab(norm: string, tokens: string[], forms: string[]): Promise<VocabWord[]> {
  const data = await callRpc('search_vocab', { p_norm: norm, p_tokens: tokens, p_forms: forms });
  return (Array.isArray(data) ? (data as Row[]) : []).map((r) => ({
    word: str(r.word),
    display: str(r.display),
    n: num(r.n),
    corpus: r.corpus === true,
    term: r.term === true,
    brand: r.brand === true,
  }));
}

export async function fetchTermCategories(terms: string[]): Promise<CategoryId[]> {
  return strList(await callRpc('search_categories', { p_terms: terms })) as CategoryId[];
}

/** Elanın bütün şəkilləri (upgrade-v15.sql). Hələ yığılmayıbsa, boş siyahı */
export async function fetchPhotos(itemId: string): Promise<string[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('listing_photos').select('urls').eq('item_id', itemId).maybeSingle();
  return error ? [] : strList((data as Row | null)?.urls).filter((u) => /^https:\/\//i.test(u));
}

/** Elanları id-lərinə görə yükləyir (seçilmişlər, müqayisə, söhbət) */
export async function fetchItemsByIds(ids: string[]): Promise<Item[]> {
  if (!supabase) return [];
  const out: Item[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from('listings').select('*').in('id', ids.slice(i, i + 100));
    if (error) throw new Error(error.message);
    out.push(...toItems(data).filter((x) => x.status === undefined || x.status === 'approved'));
  }
  return out;
}

/** Admin elan dəyişəndən sonra bazadakı sayları (full: balları və söz siyahısını da) yeniləyir */
export async function refreshSearchIndex(full: boolean): Promise<void> {
  await callRpc('refresh_search_index', { p_full: full });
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

/* ------------------------------------------------------------------ */
/* Admin                                                               */
/* ------------------------------------------------------------------ */

export async function fetchIsAdmin(): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc('is_admin');
  if (error) return false; // upgrade-v2.sql hələ işə salınmayıb
  return data === true;
}

/**
 * member: istifadəçi admin siyahısındadır; verified: bu sessiyada 2FA kodu təsdiqlənib (aal2).
 * upgrade-v6.sql işə salınmayıbsa, köhnə is_admin() ilə yoxlanır.
 */
/** İstifadəçi admin siyahısındadırmı (ikinci addım doğrulaması upgrade-v10.sql ilə ləğv olunub). */
export async function fetchAdminStatus(): Promise<{ member: boolean }> {
  if (!supabase) return { member: false };
  const m = await supabase.rpc('is_admin_member');
  return { member: m.error ? await fetchIsAdmin() : m.data === true };
}

export { itemToRow };

/** Supabase xətasını istifadəçiyə aydın mətnə çevirir. */
function friendly(message: string): string {
  if (/row-level security|permission denied|violates row-level/i.test(message)) return 'Bunun üçün icazəniz yoxdur (admin olmalısınız).';
  if (/duplicate key|already exists/i.test(message)) return 'Bu artıq mövcuddur.';
  if (/\b(ai_|admin_ai_|admin_set_ai_)\w+/i.test(message) && /Could not find|does not exist/i.test(message))
    return 'Baza yenilənməyib: AI limitləri üçün supabase/upgrade-v12.sql faylını SQL Editor-da işə salın.';
  if (/admin_set_blocked/i.test(message) && /Could not find|does not exist/i.test(message))
    return 'Baza yenilənməyib: supabase/upgrade-v5.sql faylını SQL Editor-da işə salın.';
  if (/Could not find the function public\.admin_|function public\.admin_\w+.* does not exist/i.test(message))
    return 'Baza yenilənməyib: supabase/upgrade-v4.sql faylını SQL Editor-da işə salın.';
  if (/image_url/i.test(message) && /Could not find|does not exist|column/i.test(message))
    return 'Baza yenilənməyib: şəkillər üçün supabase/upgrade-v7.sql faylını SQL Editor-da işə salın.';
  if (/admin_set_listing_status|(owner_id|status|contact).*(Could not find|does not exist)|(Could not find|column).*(owner_id|status|contact)/i.test(message))
    return 'Baza yenilənməyib: istifadəçi elanları üçün supabase/upgrade-v9.sql faylını SQL Editor-da işə salın.';
  if (/Yoxlamada gözləyən elanlarınız çoxdur/.test(message)) return message.replace(/^.*?(Yoxlamada)/, '$1');
  if (/relation .* does not exist|Could not find the table/i.test(message)) return 'Baza yenilənməyib: supabase/upgrade-v2.sql faylını SQL Editor-da işə salın.';
  return message;
}

const IMAGE_BUCKET = 'listing-images';

/** Şəkli brauzerdə kiçildir (ən çox 1280 px, JPEG): yükləmə sürətli, saxlama ucuz olsun. */
async function shrinkImage(file: File): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && file.size < 400_000) return file;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    return blob && blob.size < file.size ? blob : file;
  } catch {
    return file;
  }
}

/**
 * Şəkli Supabase Storage-ə yükləyir və açıq linkini qaytarır.
 * userId verilsə, istifadəçinin öz qovluğuna (user/<id>/...) yüklənir: adi istifadəçilər üçün.
 */
export async function uploadListingImage(file: File, userId?: string): Promise<string> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  if (!file.type.startsWith('image/')) throw new Error('Yalnız şəkil faylı seçin (JPG, PNG, WEBP).');
  if (file.size > 10 * 1024 * 1024) throw new Error('Şəkil 10 MB-dan böyük olmamalıdır.');
  const body = await shrinkImage(file);
  const ext = body.type === 'image/jpeg' ? 'jpg' : (file.name.split('.').pop() ?? 'img').toLowerCase().replace(/[^a-z0-9]/g, '') || 'img';
  const name = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}.${ext}`;
  const path = userId ? `user/${userId}/${name}` : name;
  const { error } = await supabase.storage.from(IMAGE_BUCKET).upload(path, body, { contentType: body.type || file.type, cacheControl: '31536000', upsert: false });
  if (error) {
    if (/bucket not found/i.test(error.message)) throw new Error('Şəkil yeri hələ yaradılmayıb: supabase/upgrade-v7.sql faylını SQL Editor-da işə salın.');
    if (/row-level security|unauthorized|not allowed|403/i.test(error.message))
      throw new Error(
        userId
          ? 'Şəkil yüklənmədi: supabase/upgrade-v9.sql işə salınmayıb və ya hesabınız bloklanıb. Şəkil linki yapışdıra bilərsiniz.'
          : 'Şəkil yükləmək üçün admin kimi daxil olub 2FA kodunu təsdiqləyin.',
      );
    throw new Error(`Şəkil yüklənmədi: ${error.message}`);
  }
  return supabase.storage.from(IMAGE_BUCKET).getPublicUrl(path).data.publicUrl;
}

export async function saveListing(item: Item, isNew: boolean): Promise<void> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  const row = itemToRow(item);
  const { error } = isNew
    ? await supabase.from('listings').insert({ ...row, source: 'admin' })
    : await supabase.from('listings').update(row).eq('id', item.id);
  if (error) throw new Error(friendly(error.message));
}

/* ------------------------------------------------------------------ */
/* İstifadəçi elanları (upgrade-v9.sql)                                */
/* ------------------------------------------------------------------ */

/** Daxil olmuş istifadəçi elan yerləşdirir; elan admin yoxlayana qədər "pending" qalır. */
export async function submitListing(item: Item, userId: string): Promise<void> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  const row = { ...itemToRow(item), source: 'user', owner_id: userId, status: 'pending' };
  const { error } = await supabase.from('listings').insert(row);
  if (error)
    throw new Error(
      /row-level security/i.test(error.message)
        ? 'Elan yerləşdirmək alınmadı: supabase/upgrade-v9.sql işə salınmayıb və ya hesabınız bloklanıb.'
        : friendly(error.message),
    );
}

/**
 * Rədd edilmiş elanı düzəldilmiş məlumatla yenidən yoxlamaya göndərir (upgrade-v13.sql).
 * Elanın id-si və sahibi dəyişmir, statusu yenidən "pending" olur.
 */
export async function resubmitListing(id: string, item: Item, userId: string): Promise<void> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  const { id: _ignored, ...fields } = itemToRow(item);
  const row = { ...fields, source: 'user', owner_id: userId, status: 'pending' };
  const { data, error } = await supabase.from('listings').update(row).eq('id', id).eq('owner_id', userId).eq('status', 'rejected').select('id');
  if (error) throw new Error(friendly(error.message));
  // RLS icazə verməyəndə Supabase xəta yox, boş nəticə qaytarır
  if (!data?.length)
    throw new Error('Yenidən göndərmək alınmadı: elan artıq rədd edilmiş vəziyyətdə deyil, hesabınız bloklanıb və ya supabase/upgrade-v13.sql işə salınmayıb.');
}

/** İstifadəçinin öz elanları (bütün statuslarla), yenidən köhnəyə. */
export async function fetchMyListings(userId: string): Promise<Item[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('listings').select('*').eq('owner_id', userId).order('created_at', { ascending: false }).limit(200);
  if (error) throw new Error(friendly(error.message));
  return ((data ?? []) as Row[]).map(rowToItem).filter((i): i is Item => i !== null);
}

/** Admin üçün: yoxlama gözləyən istifadəçi elanları, köhnədən yeniyə. */
export async function fetchPendingListings(): Promise<Item[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('listings').select('*').eq('status', 'pending').order('created_at', { ascending: true }).limit(500);
  if (error) throw new Error(friendly(error.message));
  return ((data ?? []) as Row[]).map(rowToItem).filter((i): i is Item => i !== null);
}

export async function setListingStatus(id: string, status: ListingStatus): Promise<void> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  const { error } = await supabase.rpc('admin_set_listing_status', { target: id, new_status: status });
  if (error) throw new Error(friendly(error.message));
}

export async function deleteListing(id: string): Promise<void> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  const { error } = await supabase.from('listings').delete().eq('id', id);
  if (error) throw new Error(friendly(error.message));
}

export async function deleteListings(ids: string[]): Promise<number> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  if (!ids.length) return 0;
  const { data, error } = await supabase.from('listings').delete().in('id', ids).select('id');
  if (error) throw new Error(friendly(error.message));
  return (data ?? []).length;
}

/** Seçilmiş elanların qiymətini faizlə dəyişir (məs. -10 = 10% ucuz). */
export async function adjustPrices(ids: string[], percent: number): Promise<number> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  const { data, error } = await supabase.rpc('admin_adjust_prices', { ids, percent });
  if (error) throw new Error(friendly(error.message));
  return typeof data === 'number' ? data : 0;
}

/** JSON-dan gələn elanları bazaya yazır: id varsa yenilənir, yoxdursa əlavə olunur. */
export async function importListingsJson(items: Item[]): Promise<number> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  let done = 0;
  for (let i = 0; i < items.length; i += 200) {
    const chunk = items.slice(i, i + 200).map(itemToRow);
    const { error } = await supabase.from('listings').upsert(chunk, { onConflict: 'id' });
    if (error) throw new Error(friendly(error.message));
    done += chunk.length;
  }
  return done;
}

export interface AdminStats {
  users: number;
  usersWeek: number;
  admins: number;
  listings: number;
  listingsWeek: number;
  reviews: number;
  reviewsWeek: number;
  favorites: number;
  alerts: number;
  chatMessages: number;
  snapshotDays: number;
  lastSnapshot: string;
}

export async function fetchAdminStats(): Promise<AdminStats> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  const { data, error } = await supabase.rpc('admin_stats');
  if (error) throw new Error(friendly(error.message));
  const o = data && typeof data === 'object' ? (data as Row) : {};
  return {
    users: num(o.users),
    usersWeek: num(o.users_week),
    admins: num(o.admins),
    listings: num(o.listings),
    listingsWeek: num(o.listings_week),
    reviews: num(o.reviews),
    reviewsWeek: num(o.reviews_week),
    favorites: num(o.favorites),
    alerts: num(o.alerts),
    chatMessages: num(o.chat_messages),
    snapshotDays: num(o.snapshot_days),
    lastSnapshot: str(o.last_snapshot),
  };
}

export interface AdminUser {
  id: string;
  email: string;
  createdAt: string;
  lastSignIn: string;
  isAdmin: boolean;
  isSelf: boolean;
  reviews: number;
  favorites: number;
  alerts: number;
  isBlocked: boolean;
  blockedReason: string;
  blockedAt: string;
  /** Xüsusi AI limiti; null = standart limit işləyir (upgrade-v12.sql) */
  aiLimit: number | null;
  /** Bu gün verdiyi AI sualları */
  aiUsedToday: number;
}

export async function fetchAdminUsers(): Promise<AdminUser[]> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  const { data, error } = await supabase.rpc('admin_list_users');
  if (error) throw new Error(friendly(error.message));
  return ((data ?? []) as Row[]).map((r) => ({
    id: str(r.id),
    email: str(r.email, '—'),
    createdAt: str(r.created_at),
    lastSignIn: str(r.last_sign_in_at),
    isAdmin: r.is_admin === true,
    isSelf: r.is_self === true,
    reviews: num(r.reviews),
    favorites: num(r.favorites),
    alerts: num(r.alerts),
    isBlocked: r.is_blocked === true,
    blockedReason: str(r.blocked_reason),
    blockedAt: str(r.blocked_at),
    aiLimit: r.ai_limit === null || r.ai_limit === undefined ? null : num(r.ai_limit),
    aiUsedToday: num(r.ai_used_today),
  }));
}

/** İstifadəçini bloklayır və ya blokdan çıxarır. Silinən rəylərin sayını qaytarır. */
export async function setUserBlocked(userId: string, block: boolean, reason = '', deleteReviews = false): Promise<number> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  const { data, error } = await supabase.rpc('admin_set_blocked', { target: userId, block, reason, delete_reviews: deleteReviews });
  if (error) throw new Error(friendly(error.message));
  return typeof data === 'number' ? data : 0;
}

/* ------------------------------------------------------------------ */
/* AI söhbət: limitlər, ayarlar və statistika (upgrade-v12.sql)        */
/* ------------------------------------------------------------------ */

export interface AiSettings {
  enabled: boolean;
  defaultLimit: number;
  guestLimit: number;
  model: string;
  updatedAt: string;
}

export async function fetchAiSettings(): Promise<AiSettings> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  const { data, error } = await supabase.rpc('admin_ai_settings');
  if (error) throw new Error(friendly(error.message));
  const o = data && typeof data === 'object' ? (data as Row) : {};
  return {
    enabled: o.enabled !== false,
    defaultLimit: num(o.default_limit, 30),
    guestLimit: num(o.guest_limit, 5),
    model: str(o.model, 'claude-haiku-5-5'),
    updatedAt: str(o.updated_at),
  };
}

export async function saveAiSettings(s: Omit<AiSettings, 'updatedAt'>): Promise<void> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  const { error } = await supabase.rpc('admin_set_ai_settings', {
    p_enabled: s.enabled,
    p_default: s.defaultLimit,
    p_guest: s.guestLimit,
    p_model: s.model,
  });
  if (error) throw new Error(friendly(error.message));
}

/** İstifadəçiyə xüsusi gündəlik AI limiti; null standart limitə qaytarır. */
export async function setUserAiLimit(userId: string, limit: number | null): Promise<void> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  const { error } = await supabase.rpc('admin_set_ai_limit', { target: userId, p_limit: limit });
  if (error) throw new Error(friendly(error.message));
}

export interface AiStats {
  today: number;
  todayGuests: number;
  period: number;
  errors: number;
  noResult: number;
  liked: number;
  disliked: number;
  inputTokens: number;
  outputTokens: number;
  daily: { day: string; count: number; errors: number }[];
  topQuestions: { q: string; n: number }[];
  unanswered: { q: string; n: number }[];
  dislikedRecent: { q: string; at: string }[];
  topUsers: { email: string; n: number }[];
}

const rows = (v: unknown): Row[] => (Array.isArray(v) ? v.filter((x): x is Row => Boolean(x) && typeof x === 'object') : []);

export async function fetchAiStats(days = 14): Promise<AiStats> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  const { data, error } = await supabase.rpc('admin_ai_stats', { p_days: days });
  if (error) throw new Error(friendly(error.message));
  const o = data && typeof data === 'object' ? (data as Row) : {};
  return {
    today: num(o.today),
    todayGuests: num(o.today_guests),
    period: num(o.period),
    errors: num(o.errors),
    noResult: num(o.no_result),
    liked: num(o.liked),
    disliked: num(o.disliked),
    inputTokens: num(o.input_tokens),
    outputTokens: num(o.output_tokens),
    daily: rows(o.daily).map((d) => ({ day: str(d.day), count: num(d.count), errors: num(d.errors) })),
    topQuestions: rows(o.top_questions).map((d) => ({ q: str(d.q), n: num(d.n) })),
    unanswered: rows(o.unanswered).map((d) => ({ q: str(d.q), n: num(d.n) })),
    dislikedRecent: rows(o.disliked_recent).map((d) => ({ q: str(d.q), at: str(d.at) })),
    topUsers: rows(o.top_users).map((d) => ({ email: str(d.email), n: num(d.n) })),
  };
}

export async function setUserAdmin(userId: string, make: boolean): Promise<void> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  const { error } = await supabase.rpc('admin_set_admin', { target: userId, make });
  if (error) throw new Error(friendly(error.message));
}

export async function snapshotPrices(): Promise<number> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  const { data, error } = await supabase.rpc('snapshot_prices');
  if (error) throw new Error(friendly(error.message));
  return typeof data === 'number' ? data : 0;
}

/* ------------------------------------------------------------------ */
/* Rəylər                                                              */
/* ------------------------------------------------------------------ */

const toneOf = (rating: number): Review['tone'] => (rating >= 4 ? 'positive' : rating === 3 ? 'neutral' : 'negative');

const AZ_MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avqust', 'sentyabr', 'oktyabr', 'noyabr', 'dekabr'];
export function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getDate()} ${AZ_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

function rowToReview(r: Row): Review {
  const rating = Math.min(5, Math.max(1, num(r.rating, 3)));
  return {
    id: str(r.id),
    itemId: str(r.item_id),
    author: str(r.author_name, 'İstifadəçi'),
    city: str(r.city),
    rating,
    tone: toneOf(rating),
    text: str(r.body),
    date: fmtDate(str(r.created_at)),
    userId: str(r.user_id),
  };
}

export async function fetchReviews(): Promise<Review[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('reviews').select('*').order('created_at', { ascending: false }).limit(500);
  if (error) throw new Error(friendly(error.message));
  return ((data ?? []) as Row[]).map(rowToReview);
}

export async function addReview(input: { itemId: string; userId: string; author: string; city: string; rating: number; text: string }): Promise<Review> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  const { data, error } = await supabase
    .from('reviews')
    .insert({ item_id: input.itemId, user_id: input.userId, author_name: input.author, city: input.city, rating: input.rating, body: input.text })
    .select()
    .single();
  if (error)
    throw new Error(
      /duplicate key/i.test(error.message)
        ? 'Bu elana artıq rəy yazmısınız.'
        : /row-level security/i.test(error.message)
          ? 'Rəy yazmaq mümkün olmadı: hesabınız bloklanıb.'
          : friendly(error.message),
    );
  return rowToReview(data as Row);
}

export async function deleteReview(id: string): Promise<void> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  const { error } = await supabase.from('reviews').delete().eq('id', id);
  if (error) throw new Error(friendly(error.message));
}

/* ------------------------------------------------------------------ */
/* Qiymət tarixçəsi və xəbərdarlıqlar                                  */
/* ------------------------------------------------------------------ */

export async function fetchPriceHistory(): Promise<PricePoint[]> {
  if (!supabase) return [];
  // Ən yeni qeydlərdən başlayırıq ki, həddə çatanda köhnələr kənarda qalsın, bugünkü qiymətlər yox
  const data: Row[] = [];
  while (data.length < MAX_HISTORY) {
    const { data: page, error } = await supabase
      .from('price_history')
      .select('item_id, recorded_on, price')
      .order('recorded_on', { ascending: false })
      .order('item_id')
      .range(data.length, data.length + PAGE_SIZE - 1);
    if (error) return [];
    data.push(...((page ?? []) as Row[]));
    if (!page || page.length < PAGE_SIZE) break;
  }
  return data.reverse().map((r) => ({ itemId: str(r.item_id), date: str(r.recorded_on), price: num(r.price) }));
}

export async function fetchAlerts(userId: string): Promise<PriceAlert[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.from('price_alerts').select('item_id, target_price').eq('user_id', userId);
  if (error) throw new Error(friendly(error.message));
  return ((data ?? []) as Row[]).map((r) => ({ itemId: str(r.item_id), targetPrice: num(r.target_price) }));
}

export async function saveAlert(userId: string, alert: PriceAlert | { itemId: string; targetPrice: null }): Promise<void> {
  if (!supabase) return;
  const { error } =
    alert.targetPrice === null
      ? await supabase.from('price_alerts').delete().eq('user_id', userId).eq('item_id', alert.itemId)
      : await supabase.from('price_alerts').upsert({ user_id: userId, item_id: alert.itemId, target_price: alert.targetPrice });
  if (error) throw new Error(friendly(error.message));
}

/* ------------------------------------------------------------------ */
/* AI söhbət tarixçəsi                                                 */
/* ------------------------------------------------------------------ */

export interface StoredMessage {
  role: 'user' | 'assistant';
  text: string;
  itemIds: string[];
  engine?: 'ai' | 'rules';
}

/** Bir söhbət: başlıq ilk sualdan götürülür. */
export interface StoredConversation {
  id: string;
  title: string;
  updatedAt: number;
  messages: StoredMessage[];
}

/** upgrade-v8.sql-dən əvvəlki (söhbət id-si olmayan) mesajlar bu söhbətdə toplanır */
export const LEGACY_CHAT = 'legacy';

export function chatTitle(text: string): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > 60 ? `${t.slice(0, 57)}…` : t || 'Söhbət';
}

const missingConversationColumn = (message: string) => /conversation_id/i.test(message);

export async function fetchChats(userId: string): Promise<StoredConversation[]> {
  if (!supabase) return [];
  const query = (cols: string) =>
    supabase!.from('chat_messages').select(cols).eq('user_id', userId).order('created_at', { ascending: false }).limit(1500);
  let res = await query('role, body, item_ids, engine, created_at, conversation_id');
  // upgrade-v8.sql işə salınmayıb: hamısı bir söhbət kimi
  if (res.error && missingConversationColumn(res.error.message)) res = await query('role, body, item_ids, engine, created_at');
  if (res.error) return [];
  const groups = new Map<string, StoredConversation>();
  for (const r of ((res.data ?? []) as unknown as Row[]).reverse()) {
    const id = str(r.conversation_id) || LEGACY_CHAT;
    const msg: StoredMessage = {
      role: r.role === 'assistant' ? 'assistant' : 'user',
      text: str(r.body),
      itemIds: strList(r.item_ids),
      engine: r.engine === 'ai' || r.engine === 'rules' ? r.engine : undefined,
    };
    const at = new Date(str(r.created_at)).getTime() || 0;
    const g = groups.get(id);
    if (g) {
      g.messages.push(msg);
      g.updatedAt = Math.max(g.updatedAt, at);
    } else groups.set(id, { id, title: msg.role === 'user' ? chatTitle(msg.text) : 'Söhbət', updatedAt: at, messages: [msg] });
  }
  for (const g of groups.values()) {
    const first = g.messages.find((m) => m.role === 'user');
    if (first) g.title = chatTitle(first.text);
  }
  return [...groups.values()].sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function appendChat(userId: string, conversationId: string, msg: StoredMessage): Promise<void> {
  if (!supabase) return;
  const row = { user_id: userId, role: msg.role, body: msg.text, item_ids: msg.itemIds, engine: msg.engine ?? null };
  const { error } = await supabase.from('chat_messages').insert({ ...row, conversation_id: conversationId === LEGACY_CHAT ? null : conversationId });
  if (error && missingConversationColumn(error.message)) await supabase.from('chat_messages').insert(row);
}

/** Bir söhbəti silir. */
export async function deleteChatConversation(userId: string, conversationId: string): Promise<void> {
  if (!supabase) return;
  const base = supabase.from('chat_messages').delete().eq('user_id', userId);
  const { error } = conversationId === LEGACY_CHAT ? await base.is('conversation_id', null) : await base.eq('conversation_id', conversationId);
  // Sütun yoxdursa, bütün mesajlar onsuz da bir söhbətdir
  if (error && missingConversationColumn(error.message)) await clearChat(userId);
}

export async function clearChat(userId: string): Promise<void> {
  if (!supabase) return;
  await supabase.from('chat_messages').delete().eq('user_id', userId);
}

/** Cədvəldən gələn elanları bazaya yazır: eyni id varsa yenilənir, yoxdursa əlavə olunur. */
export async function importListings(rows: { item: Item; sourceUrl: string | null }[], onProgress?: (done: number) => void): Promise<number> {
  if (!supabase) throw new Error('Baza qoşulmayıb');
  const CHUNK = 200;
  let done = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const batch = rows.slice(i, i + CHUNK).map((r) => ({ ...itemToRow({ ...r.item, sourceUrl: r.sourceUrl ?? undefined }), source: 'csv' }));
    const { error } = await supabase.from('listings').upsert(batch, { onConflict: 'id' });
    if (error) throw new Error(`${done} elan yazıldı, sonra xəta: ${friendly(error.message)}`);
    done += batch.length;
    onProgress?.(done);
  }
  return done;
}
