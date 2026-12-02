import { createContext, useContext } from 'react';
import { COUNTRIES } from '../data/mockData';

/** İstifadəçinin bu brauzerdə saxlanan tənzimləmələri. */
export interface Settings {
  country: string;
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
    // Köhnəlmiş və ya səhv şəhər/ölkə saxlanıbsa, standarta qayıdırıq
    const country = COUNTRIES.find((c) => c.name === merged.country);
    if (!country) return { ...merged, country: DEFAULT_SETTINGS.country, city: DEFAULT_SETTINGS.city };
    if (!country.cities.includes(merged.city)) merged.city = country.cities[0];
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

export const SettingsContext = createContext<Settings>(DEFAULT_SETTINGS);
export const useSettings = () => useContext(SettingsContext);
