import type { Item } from '../types';

/**
 * Elanın etibarlılıq balı (0–100), elanın öz məlumatlarından hesablanır.
 * Mənbə saytlar (turbo.az, tap.az və s.) belə bal vermir: ona görə bal elanın nə qədər tam və
 * inandırıcı olduğunu göstərir — mənbə, şəkil, şəhər, xüsusiyyətlər, qiymətin bazara uyğunluğu, reytinq.
 * Bu, satıcı və ya məhsul haqqında rəy deyil. Hər elanda balın səbəbləri (reliabilityNotes) saxlanılır.
 *
 * Elanda bal artıq varsa (admin yazıb və ya nümunə məlumatdır), ona toxunulmur.
 */

const BASE = 50;
const MIN_GROUP = 5; // qiyməti müqayisə etmək üçün qrupda ən az bu qədər elan olmalıdır

/**
 * Qiymət qrupu: kateqoriya + kirayə/satış + marka. Bütün kateqoriya ilə müqayisə ədalətsizdir
 * (köhnə Saipa ilə yeni Geely, noutbuk soyuducusu ilə noutbuk), ona görə yalnız eyni markanın
 * elanları müqayisə olunur; marka bilinmirsə, qiymətə görə bal verilmir və alınmır.
 */
const groupKey = (i: Item) => (i.brand ? `${i.category}:${i.deal ?? ''}:${i.brand.toLowerCase()}` : '');

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function scoreListings(items: Item[]): Item[] {
  const groups = new Map<string, number[]>();
  for (const i of items) if (i.price > 0 && groupKey(i)) groups.set(groupKey(i), [...(groups.get(groupKey(i)) ?? []), i.price]);
  const medians = new Map([...groups].filter(([, v]) => v.length >= MIN_GROUP).map(([k, v]) => [k, median(v)]));

  return items.map((item) => {
    if (item.reliability > 0) return item;
    let score = BASE;
    const notes: string[] = [];
    const add = (points: number, note: string) => {
      score += points;
      notes.push(note);
    };

    if (item.sourceUrl) add(15, 'Tanınmış elan saytından gəlir');
    else if (item.ownerId) add(10, 'Admin tərəfindən yoxlanılıb');
    else add(0, 'Mənbə linki yoxdur');

    add(item.image ? 10 : 0, item.image ? 'Şəkli var' : 'Şəkli yoxdur');
    add(item.city ? 5 : 0, item.city ? 'Şəhər göstərilib' : 'Şəhər göstərilməyib');

    const specCount = item.specs.length;
    if (specCount >= 3) add(10, 'Xüsusiyyətlər ətraflı yazılıb');
    else if (specCount > 0) add(5, 'Xüsusiyyətlər qismən yazılıb');
    else add(0, 'Xüsusiyyətlər yazılmayıb');

    const med = medians.get(groupKey(item));
    if (!med || item.price <= 0) add(5, 'Qiyməti müqayisə etmək üçün kifayət qədər elan yoxdur');
    else if (item.price < med * 0.2) add(-15, 'Qiymət eyni markanın elanlarından çox aşağıdır: diqqətli olun');
    else if (item.price > med * 6) add(-5, 'Qiymət eyni markanın elanlarından çox yüksəkdir');
    else add(10, 'Qiymət eyni markanın elanlarına uyğundur');

    if (item.reviews > 0) {
      if (item.rating >= 4.2) add(5, 'İstifadəçi reytinqi yüksəkdir');
      else if (item.rating < 3) add(-10, 'İstifadəçi reytinqi aşağıdır');
    }

    return { ...item, reliability: Math.max(1, Math.min(98, Math.round(score))), reliabilityNotes: notes };
  });
}
