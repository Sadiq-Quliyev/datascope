import type { Item } from '../types';
import { t } from './i18n';

const NBSP = ' ';

export function fmtNumber(n: number): string {
  const [int, frac] = String(n).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return frac ? `${grouped}.${frac}` : grouped;
}

export function fmtAZN(n: number): string {
  return `${fmtNumber(Math.round(n))}${NBSP}AZN`;
}

export function fmtPrice(item: Item): string {
  return fmtAZN(item.price) + fmtUnit(item.priceUnit);
}

/** Qiymət vahidi seçilmiş dildə: "/ay" → "/mo" */
export function fmtUnit(unit?: string): string {
  return unit ? t(unit) : '';
}

export function fmtCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace('.0', '')} ${t('mln')}`;
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1).replace('.0', '')} ${t('min')}`;
  return String(n);
}

/** "4.3 L/100km", "65 m²", "88/100" */
export function fmtMetric(value: number, unit: string): string {
  if (!unit) return String(value);
  return unit.startsWith('/') ? `${value}${unit}` : `${value}${NBSP}${unit}`;
}
