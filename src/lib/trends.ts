import { DATA_CATEGORIES, getItem } from '../data/mockData';
import type { DataCategoryId, PricePoint } from '../types';
import { t } from './i18n';

export type TrendRow = { month: string } & Partial<Record<DataCategoryId, number>>;

const MONTHS = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avq', 'sen', 'okt', 'noy', 'dek'];
const label = (iso: string) => {
  const [, m, d] = iso.split('-').map(Number);
  return `${d} ${t(MONTHS[(m || 1) - 1])}`;
};

/**
 * Qiymət tarixçəsindən kateqoriya üzrə indeks qurur: ilk qeyd günü = 100.
 * Hər gün üçün yalnız ilk gündə də qiyməti olan elanlar müqayisə olunur,
 * ona görə yeni əlavə olunan elanlar indeksi təhrif etmir.
 * İki fərqli gün yoxdursa, null qaytarır.
 */
export function buildTrend(points: PricePoint[]): TrendRow[] | null {
  const dates = [...new Set(points.map((p) => p.date))].sort();
  if (dates.length < 2) return null;
  const byDate = new Map<string, Map<string, number>>();
  for (const p of points) {
    if (!byDate.has(p.date)) byDate.set(p.date, new Map());
    byDate.get(p.date)!.set(p.itemId, p.price);
  }
  const rows: TrendRow[] = [];
  for (const date of dates.slice(-60)) {
    const row: TrendRow = { month: label(date) };
    const today = byDate.get(date)!;
    for (const cat of DATA_CATEGORIES) {
      // Hər elan üçün bazis: elanın qeyd olunduğu ilk gündəki qiyməti
      const ratios: number[] = [];
      for (const [itemId, price] of today) {
        if (getItem(itemId)?.category !== cat) continue;
        const firstDate = dates.find((d) => byDate.get(d)!.has(itemId));
        const base = firstDate ? byDate.get(firstDate)!.get(itemId) : undefined;
        if (base && base > 0) ratios.push(price / base);
      }
      if (ratios.length) row[cat] = Math.round((ratios.reduce((a, b) => a + b, 0) / ratios.length) * 1000) / 10;
    }
    rows.push(row);
  }
  return rows;
}

export function trendRange(points: PricePoint[]): { from: string; to: string } | null {
  const dates = [...new Set(points.map((p) => p.date))].sort();
  return dates.length ? { from: label(dates[0]), to: label(dates[dates.length - 1]) } : null;
}

/** Bazada hazır hesablanmış indeks (upgrade-v14.sql): iki fərqli gün yoxdursa, null */
export function serverTrend(points: { date: string; values: Partial<Record<DataCategoryId, number>> }[]): { rows: TrendRow[]; range: { from: string; to: string } } | null {
  if (points.length < 2) return null;
  return { rows: points.map((p) => ({ month: label(p.date), ...p.values })), range: { from: label(points[0].date), to: label(points[points.length - 1].date) } };
}
