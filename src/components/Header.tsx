import { Bell, ChevronDown, Globe, Languages, LogIn, LogOut, MapPin, Megaphone, Menu, Mic, Search, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { CATEGORIES, COUNTRIES, categoryStats, itemCities as knownCities } from '../data/mockData';
import { LANGS, t } from '../lib/i18n';
import { RATING_STEPS, RELIABILITY_STEPS, facetCounts, warmQuery } from '../lib/listingSource';
import type { Lang } from '../lib/i18n';
import type { CategoryId, Filters } from '../types';

interface Props {
  query: string;
  country: string;
  city: string;
  lang: Lang;
  filters: Filters;
  userEmail: string | null;
  isAdmin: boolean;
  notifications: { id: string; text: string }[];
  onOpenNotification: (id: string) => void;
  onAdmin: () => void;
  onPostListing: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onMenu: () => void;
  onCity: (city: string) => void;
  onLang: (lang: Lang) => void;
  onSearch: (query: string) => void;
  /** Elanlar yenilənəndə artır */
  dataVersion: number;
  onApplyFilters: (patch: Partial<Filters>) => void;
  onToast: (text: string) => void;
}

/** Brauzerin nitq tanıma interfeysi (yalnız dəstəklənən brauzerlərdə). */
interface SpeechRec {
  lang: string;
  interimResults: boolean;
  onresult: ((e: { results: { 0: { 0: { transcript: string } } } }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
}

function Select({ icon, value, options, onChange, label, display = t }: { icon: ReactNode; value: string; options: string[]; onChange: (v: string) => void; label: string; display?: (v: string) => string }) {
  return (
    <label className="relative inline-flex items-center gap-1.5 rounded-xl border border-line bg-white/[0.03] py-2 pl-2.5 pr-7 text-sm text-slate-200 hover:border-sky2/40">
      <span className="text-sky2">{icon}</span>
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="cursor-pointer appearance-none bg-transparent outline-none">
        {options.map((o) => (
          <option key={o} value={o} className="bg-panel text-slate-100">
            {display(o)}
          </option>
        ))}
      </select>
      <ChevronDown size={14} className="pointer-events-none absolute right-2 text-slate-500" />
    </label>
  );
}

export function Header({ query, country, city, filters, userEmail, isAdmin, notifications, onOpenNotification, onAdmin, onPostListing, onSignIn, onSignOut, onMenu, onCity, onLang, lang, onSearch, dataVersion, onApplyFilters, onToast }: Props) {
  const [text, setText] = useState(query);
  const [listening, setListening] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [userOpen, setUserOpen] = useState(false);
  const [maxPrice, setMaxPrice] = useState('');
  const [minPrice, setMinPrice] = useState('');

  useEffect(() => setText(query), [query]);
  useEffect(() => setMaxPrice(filters.maxPrice ? String(filters.maxPrice) : ''), [filters.maxPrice]);
  useEffect(() => setMinPrice(filters.minPrice ? String(filters.minPrice) : ''), [filters.minPrice]);

  const applyPrice = () => {
    const toNum = (v: string) => (v.trim() && Number(v) > 0 ? Number(v) : undefined);
    let min = toNum(minPrice);
    let max = toNum(maxPrice);
    if (min !== undefined && max !== undefined && min > max) [min, max] = [max, min];
    if (min !== filters.minPrice || max !== filters.maxPrice) onApplyFilters({ minPrice: min, maxPrice: max });
  };

  // Elanlarda rast gəlinən şəhərlər (süzgəc paneli üçün)
  const itemCities = filtersOpen ? knownCities() : [];
  if (filters.city && filtersOpen && !itemCities.includes(filters.city)) itemCities.unshift(filters.city);

  // Yazmağa fasilə veriləndə sorğunun sözləri əvvəlcədən yüklənir: axtarış daha tez açılır
  useEffect(() => {
    if (!text.trim() || text === query) return;
    const timer = setTimeout(() => warmQuery(text), 250);
    return () => clearTimeout(timer);
  }, [text, query]);

  // Süzgəc seçimlərinin yanında neçə elan qalacağı göstərilir; 0 olan seçim deaktiv olur
  const [counts, setCounts] = useState<Awaited<ReturnType<typeof facetCounts>> | null>(null);
  useEffect(() => {
    if (!filtersOpen) return;
    let cancelled = false;
    setCounts(null);
    facetCounts(filters)
      .then((c) => !cancelled && setCounts(c))
      .catch(() => undefined); // saylar yüklənməsə, süzgəclər saysız işləyir
    return () => {
      cancelled = true;
    };
  }, [filtersOpen, filters, dataVersion]);
  const hasRating = filtersOpen && CATEGORIES.some((c) => (categoryStats(c.id)?.rating ?? 0) > 0);
  const hasReliability = filtersOpen && CATEGORIES.some((c) => (categoryStats(c.id)?.reliability ?? 0) > 0);
  const ratingOptions = RATING_STEPS.map((n) => ({ n, count: counts?.rating[String(n)] }));
  const reliabilityOptions = RELIABILITY_STEPS.map((n) => ({ n, count: counts?.reliability[String(n)] }));

  const activeCount = [
    filters.category,
    filters.minPrice !== undefined || filters.maxPrice !== undefined,
    filters.city,
    filters.deal,
    filters.rooms,
    filters.positive,
    filters.bestFirst,
    filters.minRating,
    filters.minReliability,
    filters.lowFuel,
    filters.cheapFirst,
  ].filter(Boolean).length;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) onSearch(text.trim());
  };

  const voice = () => {
    const w = window as unknown as { SpeechRecognition?: new () => SpeechRec; webkitSpeechRecognition?: new () => SpeechRec };
    const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Ctor) {
      onToast(t('Bu brauzer səsli axtarışı dəstəkləmir. Chrome və ya Edge ilə yoxlayın.'));
      return;
    }
    const rec = new Ctor();
    rec.lang = lang === 'en' ? 'en-US' : lang === 'ru' ? 'ru-RU' : 'az-AZ';
    rec.interimResults = false;
    rec.onresult = (e) => {
      const said = e.results[0][0].transcript;
      setText(said);
      onSearch(said);
    };
    rec.onerror = () => onToast(t('Səs tanınmadı. Mikrofon icazəsini yoxlayın.'));
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  };

  const cities = COUNTRIES.find((c) => c.name === country)?.cities ?? [];

  return (
    <header className="sticky top-0 z-20 print:hidden border-b border-line bg-night/85 backdrop-blur-md">
      <div className="flex flex-wrap items-center gap-2.5 px-4 py-3 sm:px-6">
        <button type="button" onClick={onMenu} className="btn-ghost hidden !px-2.5 sm:inline-flex lg:hidden" aria-label={t('Menyunu aç')}>
          <Menu size={18} />
        </button>

        <div className="mr-auto flex gap-2 sm:mr-0">
          <span className="hidden items-center gap-1.5 rounded-xl border border-line bg-white/[0.03] px-2.5 py-2 text-sm text-slate-200 sm:inline-flex">
            <Globe size={15} className="text-sky2" />
            <span className="sr-only">{t('Ölkə')}</span>
            {t(country)}
          </span>
          <Select icon={<MapPin size={15} />} value={city} options={['', ...cities]} display={(v) => (v ? t(v) : t('Hamısı'))} onChange={onCity} label={t('Şəhər')} />
          <Select
            icon={<Languages size={15} />}
            value={lang}
            options={LANGS.map((l) => l.id)}
            display={(v) => LANGS.find((l) => l.id === v)?.short ?? v}
            onChange={(v) => onLang(v as Lang)}
            label={t('Saytın dili')}
          />
        </div>

        <form onSubmit={submit} className="relative order-last flex min-w-0 basis-full items-center sm:order-none sm:flex-1 sm:basis-auto" role="search">
          <Search size={17} className="pointer-events-none absolute left-3.5 text-slate-500" />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('Təbii dildə soruşun: “30 000 AZN-dən ucuz avtomobillər”')}
            aria-label={t('Axtarış sorğusu')}
            className="field w-full !rounded-2xl py-2.5 pl-10 pr-36"
          />
          <div className="absolute right-1.5 flex items-center gap-1">
            <button
              type="button"
              onClick={voice}
              aria-label={t('Səsli axtarış')}
              className={`grid h-8 w-8 place-items-center rounded-lg transition ${listening ? 'animate-pulse bg-rose-500/20 text-rose-300' : 'text-slate-400 hover:text-white'}`}
            >
              <Mic size={16} />
            </button>
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              aria-label={t('Süzgəclər')}
              className={`relative grid h-8 w-8 place-items-center rounded-lg transition ${filtersOpen ? 'bg-sky2/15 text-sky2' : 'text-slate-400 hover:text-white'}`}
            >
              <SlidersHorizontal size={16} />
              {activeCount > 0 && (
                <span className="num absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-sky2 px-1 text-[10px] font-semibold text-night">{activeCount}</span>
              )}
            </button>
            <button type="submit" className="btn-primary !rounded-xl !px-3.5 !py-1.5 text-xs">
              {t('Axtar')}
            </button>
          </div>
        </form>

        <div className="relative">
          <button type="button" onClick={() => setBellOpen((v) => !v)} aria-expanded={bellOpen} aria-label={t('Bildirişlər')} className="btn-ghost relative !px-2.5">
            <Bell size={17} />
            {notifications.length > 0 && (
              <span className="num absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-good px-1 text-[10px] font-bold text-emerald-950 ring-2 ring-night">
                {notifications.length}
              </span>
            )}
          </button>
          {bellOpen && (
            <div className="card absolute right-0 top-12 z-30 w-72 animate-rise p-3 shadow-2xl">
              <p className="px-1 pb-2 text-xs font-semibold text-white">{t('Bildirişlər')}</p>
{notifications.length === 0 ? (
                <p className="px-2 py-2 text-xs leading-relaxed text-slate-400">
                  {t('Bildiriş yoxdur. Elanı açıb qiymət xəbərdarlığı qursanız, qiymət hədəfinizə düşəndə burada görünəcək.')}
                </p>
              ) : (
                <ul className="space-y-1">
                  {notifications.map((n) => (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setBellOpen(false);
                          onOpenNotification(n.id);
                        }}
                        className="w-full rounded-lg px-2 py-2 text-left text-xs leading-relaxed text-slate-300 hover:bg-white/[0.04] hover:text-white"
                      >
                        {n.text}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
        <button type="button" onClick={onPostListing} className="btn-primary !px-2.5 sm:!px-3" title={t('Öz elanınızı yerləşdirin')}>
          <Megaphone size={16} /> <span className="hidden md:inline">{t('Elan yerləşdir')}</span>
        </button>
        {userEmail ? (
          <div className="relative">
            <button
              type="button"
              onClick={() => setUserOpen((v) => !v)}
              aria-expanded={userOpen}
              aria-label={t('Hesab menyusu')}
              className="flex items-center gap-2 rounded-xl border border-line py-1.5 pl-1.5 pr-2 hover:border-sky2/40 sm:pr-3"
            >
              <span className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-brand to-sky2 text-[11px] font-bold uppercase text-white">
                {userEmail.charAt(0)}
              </span>
              <span className="hidden max-w-[120px] truncate text-sm text-slate-200 sm:block">{userEmail.split('@')[0]}</span>
            </button>
            {userOpen && (
              <div className="card absolute right-0 top-12 z-30 w-60 animate-rise p-3 shadow-2xl">
                <p className="truncate px-1 text-xs text-slate-400">{userEmail}</p>
                <button
                  type="button"
                  className="btn-ghost mt-2 w-full justify-start"
                  onClick={() => {
                    setUserOpen(false);
                    onPostListing();
                  }}
                >
                  <Megaphone size={15} className="text-sky2" /> {t('Mənim elanlarım')}
                </button>
                {isAdmin && (
                  <button
                    type="button"
                    className="btn-ghost mt-2 w-full justify-start"
                    onClick={() => {
                      setUserOpen(false);
                      onAdmin();
                    }}
                  >
                    <ShieldCheck size={15} className="text-good" /> {t('Admin paneli')}
                  </button>
                )}
                <button
                  type="button"
                  className="btn-ghost mt-2 w-full justify-start"
                  onClick={() => {
                    setUserOpen(false);
                    onSignOut();
                  }}
                >
                  <LogOut size={15} /> {t('Hesabdan çıx')}
                </button>
              </div>
            )}
          </div>
        ) : (
          <button type="button" onClick={onSignIn} className="btn-ghost">
            <LogIn size={16} /> <span className="hidden sm:inline">{t('Daxil ol')}</span>
          </button>
        )}
      </div>

      {filtersOpen && (
        <div className="animate-rise border-t border-line px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-end gap-3 text-xs">
            <label className="grid gap-1 text-slate-400">
              {t('Kateqoriya')}
              <select
                value={filters.category ?? ''}
                onChange={(e) => {
                  const category = (e.target.value || null) as CategoryId | null;
                  // Kirayə/satış və otaq sayı yalnız əmlaka aiddir
                  onApplyFilters(category === 'realestate' ? { category } : { category, deal: undefined, rooms: undefined });
                }}
                className="field !py-1.5"
              >
                <option value="">{t('Hamısı')}</option>
                {CATEGORIES.filter((c) => c.hasData).map((c) => (
                  <option key={c.id} value={c.id}>
                    {t(c.name)}
                  </option>
                ))}
              </select>
            </label>

            <fieldset className="grid gap-1 text-slate-400">
              <legend className="mb-1">{t('Qiymət (AZN)')}</legend>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  value={minPrice}
                  onChange={(e) => setMinPrice(e.target.value)}
                  onBlur={applyPrice}
                  onKeyDown={(e) => e.key === 'Enter' && applyPrice()}
                  placeholder="min"
                  aria-label={t('Minimum qiymət')}
                  className="field num w-24 !py-1.5"
                />
                <span className="text-slate-500">–</span>
                <input
                  type="number"
                  min={0}
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  onBlur={applyPrice}
                  onKeyDown={(e) => e.key === 'Enter' && applyPrice()}
                  placeholder={t('maks')}
                  aria-label={t('Maksimum qiymət')}
                  className="field num w-24 !py-1.5"
                />
              </div>
            </fieldset>

            <label className="grid gap-1 text-slate-400">
              {t('Şəhər')}
              <select value={filters.city ?? ''} onChange={(e) => onApplyFilters({ city: e.target.value || undefined })} className="field !py-1.5">
                <option value="">{t('Hamısı')}</option>
                {itemCities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-1 text-slate-400">
              {t('Reytinq')}
              <select
                value={filters.minRating ?? ''}
                disabled={!hasRating && !filters.minRating}
                title={hasRating ? undefined : t('Elanlarda hələ bu məlumat yoxdur')}
                onChange={(e) => onApplyFilters({ minRating: e.target.value ? Number(e.target.value) : undefined })}
                className="field !py-1.5 disabled:opacity-50"
              >
                <option value="">{hasRating ? t('İstənilən') : t('Məlumat yoxdur')}</option>
                {ratingOptions.map(({ n, count }) => (
                  <option key={n} value={n} disabled={count === 0 && filters.minRating !== n}>
                    {t('{n}★ və yuxarı', { n })} {count !== undefined && `(${count})`}
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-1 text-slate-400">
              {t('AI etibarlılıq')}
              <select
                value={filters.minReliability ?? ''}
                disabled={!hasReliability && !filters.minReliability}
                title={hasReliability ? undefined : t('Elanlarda hələ bu məlumat yoxdur')}
                onChange={(e) => onApplyFilters({ minReliability: e.target.value ? Number(e.target.value) : undefined })}
                className="field !py-1.5 disabled:opacity-50"
              >
                <option value="">{hasReliability ? t('İstənilən') : t('Məlumat yoxdur')}</option>
                {reliabilityOptions.map(({ n, count }) => (
                  <option key={n} value={n} disabled={count === 0 && filters.minReliability !== n}>
                    {n}+ {count !== undefined && `(${count})`}
                  </option>
                ))}
              </select>
            </label>

            {(filters.category === 'realestate' || !filters.category) && (
              <>
                <label className="grid gap-1 text-slate-400">
                  {t('Elan növü')}
                  <select
                    value={filters.deal ?? ''}
                    onChange={(e) => {
                      const deal = (e.target.value || undefined) as Filters['deal'];
                      onApplyFilters(deal ? { deal, category: 'realestate' } : { deal });
                    }}
                    className="field !py-1.5"
                  >
                    <option value="">{t('Hamısı')}</option>
                    <option value="rent">{t('Kirayə')}</option>
                    <option value="sale">{t('Satılır')}</option>
                  </select>
                </label>
                <label className="grid gap-1 text-slate-400">
                  {t('Otaq sayı')}
                  <select
                    value={filters.rooms ?? ''}
                    onChange={(e) => {
                      const rooms = e.target.value ? Number(e.target.value) : undefined;
                      onApplyFilters(rooms ? { rooms, category: 'realestate' } : { rooms });
                    }}
                    className="field !py-1.5"
                  >
                    <option value="">{t('İstənilən')}</option>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {t('{n} otaq', { n })}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-line px-3 py-2 text-slate-300">
              <input type="checkbox" className="accent-sky-400" checked={Boolean(filters.cheapFirst)} onChange={(e) => onApplyFilters({ cheapFirst: e.target.checked || undefined })} />
              {t('Əvvəlcə ucuz')}
            </label>

            {activeCount > 0 && (
              <button
                type="button"
                className="px-1 py-2 text-slate-400 underline-offset-2 hover:text-white hover:underline"
                onClick={() =>
                  onApplyFilters({
                    category: null,
                    minPrice: undefined,
                    maxPrice: undefined,
                    city: undefined,
                    deal: undefined,
                    rooms: undefined,
                    positive: undefined,
                    bestFirst: undefined,
                    minRating: undefined,
                    minReliability: undefined,
                    lowFuel: undefined,
                    cheapFirst: undefined,
                  })
                }
              >
                {t('Süzgəcləri sıfırla')}
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
