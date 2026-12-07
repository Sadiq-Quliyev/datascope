import { createContext, useContext } from 'react';
import { COUNTRIES } from '../data/mockData';
import { isLang } from './i18n';
import type { Lang } from './i18n';

export type Theme = 'dark' | 'light' | 'system';

/** İstifadəçinin bu brauzerdə saxlanan tənzimləmələri. */
export interface Settings {
  /** Görünüş: tünd, açıq və ya cihazın temasına uyğun */
  theme: Theme;
  /** Saytın dili: az, en, ru */
  lang: Lang;
  country: string;
  /** Boş: bütün şəhərlər */
  city: string;
  /** Elanın mənbəsi varsa (turbo.az və s.), kartdakı şəkil və başlıq birbaşa həmin saytı açsın */
  openSource: boolean;
  /** Yeni axtarışlarda nəticələr əvvəlcə ucuzdan sıralansın */
  cheapFirst: boolean;
  /** Qiymət hədəfə düşəndə zəng ikonunda bildiriş göstərilsin */
  alertNotifications: boolean;
  /** Son axtarışlar ana səhifədə saxlanılsın */
  saveHistory: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  lang: 'az',
  country: COUNTRIES[0].name,
  city: COUNTRIES[0].cities[0],
  openSource: true,
  cheapFirst: false,
  alertNotifications: true,
  saveHistory: true,
};

const KEY = 'datascope.settings';

export function loadSettings(): Settings {
  try {
    const raw = window.localStorage.getItem(KEY);
    const saved = raw ? (JSON.parse(raw) as Partial<Settings>) : {};
    const merged = { ...DEFAULT_SETTINGS, ...saved };
    if (!isLang(merged.lang)) merged.lang = DEFAULT_SETTINGS.lang;
    // Köhnəlmiş və ya səhv şəhər/ölkə saxlanıbsa, standarta qayıdırıq
    const country = COUNTRIES.find((c) => c.name === merged.country);
    if (!country) return { ...merged, country: DEFAULT_SETTINGS.country, city: DEFAULT_SETTINGS.city };
    if (merged.city && !country.cities.includes(merged.city)) merged.city = country.cities[0];
    return merged;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(s: Settings): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* yaddaş əlçatan deyilsə, tənzimləmələr yalnız bu sessiyada qalır */
  }
}

/** Temanı səhifəyə tətbiq edir (index.html-dəki ilkin skript də eyni qaydanı işlədir). */
export function applyTheme(theme: Theme): void {
  const light = theme === 'light' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: light)').matches);
  document.documentElement.classList.toggle('light', light);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#F1F5F9' : '#060B19');
}

export const SettingsContext = createContext<Settings>(DEFAULT_SETTINGS);
export const useSettings = () => useContext(SettingsContext);
