import { DICT } from './i18nDict';

/** Saytın interfeys dili */
export type Lang = 'az' | 'en' | 'ru';

export const LANGS: { id: Lang; short: string; name: string }[] = [
  { id: 'az', short: 'AZ', name: 'Azərbaycan' },
  { id: 'en', short: 'EN', name: 'English' },
  { id: 'ru', short: 'RU', name: 'Русский' },
];

let current: Lang = 'az';

export const isLang = (v: unknown): v is Lang => v === 'az' || v === 'en' || v === 'ru';

/** Dili dəyişir. App hər render-də çağırır, ona görə uşaq komponentlər həmişə cari dildə çəkilir. */
export function setLang(lang: Lang): void {
  current = lang;
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
}

export const getLang = (): Lang => current;

/**
 * Azərbaycanca mətni seçilmiş dilə çevirir. Açar mətnin özüdür; tərcümə yoxdursa, mətn olduğu kimi qalır.
 * {ad} yerlərinə vars-dakı dəyərlər qoyulur: t('{n} nəticə', { n: 5 })
 */
export function t(az: string, vars?: Record<string, string | number>): string {
  let text = az;
  if (current !== 'az') {
    const hit = DICT[az];
    if (hit) text = current === 'en' ? hit[0] : hit[1];
  }
  if (vars) text = text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
  return text;
}
