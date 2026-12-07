import type { Item } from '../types';

// Bu fayl supabase.ts-dən asılı deyil: scripts/sync-listings.ts də Node-da istifadə edir

/** Item-i "listings" cədvəlinin sətrinə çevirir (admin paneli və avtomatik sinxronizasiya üçün). */
export function itemToRow(item: Item): Record<string, unknown> {
  return {
    id: item.id,
    category: item.category,
    title: item.title,
    subtitle: item.subtitle,
    brand: item.brand,
    price: item.price,
    price_unit: item.priceUnit ?? null,
    city: item.city,
    rating: item.rating,
    reviews: item.reviews,
    reliability: item.reliability,
    metric: item.metric,
    specs: item.specs,
    tags: item.tags,
    sentiment: item.sentiment,
    pros: item.pros,
    cons: item.cons,
    hue: item.hue,
    deal: item.deal ?? null,
    rooms: item.rooms ?? null,
    source_url: item.sourceUrl ?? null,
    // Şəkil sütunu upgrade-v7.sql ilə gəlir: şəkil verilməyibsə, köhnə bazada da saxlamaq işləsin
    ...(item.image !== undefined ? { image_url: item.image || null } : {}),
    // Əlaqə sütunu upgrade-v9.sql ilə gəlir: yalnız verilibsə göndərilir
    ...(item.contact !== undefined ? { contact: item.contact || null } : {}),
    updated_at: new Date().toISOString(),
  };
}
