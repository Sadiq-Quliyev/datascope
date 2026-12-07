import { Bell, ChevronDown, Globe, LogIn, LogOut, MapPin, Megaphone, Menu, Mic, Search, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { CATEGORIES, COUNTRIES, ITEMS } from '../data/mockData';
import type { CategoryId, Filters } from '../types';

interface Props {
  query: string;
  country: string;
  city: string;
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
  onCountry: (country: string) => void;
  onCity: (city: string) => void;
  onSearch: (query: string) => void;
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

function Select({ icon, value, options, onChange, label }: { icon: ReactNode; value: string; options: string[]; onChange: (v: string) => void; label: string }) {
  return (
    <label className="relative inline-flex items-center gap-1.5 rounded-xl border border-line bg-white/[0.03] py-2 pl-2.5 pr-7 text-sm text-slate-200 hover:border-sky2/40">
      <span className="text-sky2">{icon}</span>
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="cursor-pointer appearance-none bg-transparent outline-none">
        {options.map((o) => (
          <option key={o} value={o} className="bg-panel text-slate-100">
            {o}
          </option>
        ))}
      </select>
      <ChevronDown size={14} className="pointer-events-none absolute right-2 text-slate-500" />
    </label>
  );
}

export function Header({ query, country, city, filters, userEmail, isAdmin, notifications, onOpenNotification, onAdmin, onPostListing, onSignIn, onSignOut, onMenu, onCountry, onCity, onSearch, onApplyFilters, onToast }: Props) {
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
  const itemCities = filtersOpen ? [...new Set(ITEMS.map((i) => i.city).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'az')) : [];
  if (filters.city && filtersOpen && !itemCities.includes(filters.city)) itemCities.unshift(filters.city);

  const activeCount = [
    filters.category,
    filters.minPrice !== undefined || filters.maxPrice !== undefined,
    filters.city,
    filters.deal,
    filters.rooms,
    filters.positive,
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
      onToast('Bu brauzer səsli axtarışı dəstəkləmir. Chrome və ya Edge ilə yoxlayın.');
      return;
    }
    const rec = new Ctor();
    rec.lang = 'az-AZ';
    rec.interimResults = false;
    rec.onresult = (e) => {
      const said = e.results[0][0].transcript;
      setText(said);
      onSearch(said);
    };
    rec.onerror = () => onToast('Səs tanınmadı. Mikrofon icazəsini yoxlayın.');
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  };

  const cities = COUNTRIES.find((c) => c.name === country)?.cities ?? [];

  return (
    <header className="sticky top-0 z-20 print:hidden border-b border-line bg-night/85 backdrop-blur-md">
      <div className="flex flex-wrap items-center gap-2.5 px-4 py-3 sm:px-6">
        <button type="button" onClick={onMenu} className="btn-ghost hidden !px-2.5 sm:inline-flex lg:hidden" aria-label="Menyunu aç">
          <Menu size={18} />
        </button>

        <div className="mr-auto flex gap-2 sm:mr-0">
          <div className="hidden sm:contents">
            <Select icon={<Globe size={15} />} value={country} options={COUNTRIES.map((c) => c.name)} onChange={onCountry} label="Ölkə" />
          </div>
          <Select icon={<MapPin size={15} />} value={city} options={cities} onChange={onCity} label="Şəhər" />
        </div>

        <form onSubmit={submit} className="relative order-last flex min-w-0 basis-full items-center sm:order-none sm:flex-1 sm:basis-auto" role="search">
          <Search size={17} className="pointer-events-none absolute left-3.5 text-slate-500" />
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Təbii dildə soruşun: “30 000 AZN-dən ucuz avtomobillər”"
            aria-label="Axtarış sorğusu"
            className="field w-full !rounded-2xl py-2.5 pl-10 pr-36"
          />
          <div className="absolute right-1.5 flex items-center gap-1">
            <button
              type="button"
              onClick={voice}
              aria-label="Səsli axtarış"
              className={`grid h-8 w-8 place-items-center rounded-lg transition ${listening ? 'animate-pulse bg-rose-500/20 text-rose-300' : 'text-slate-400 hover:text-white'}`}
            >
              <Mic size={16} />
            </button>
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              aria-label="Süzgəclər"
              className={`relative grid h-8 w-8 place-items-center rounded-lg transition ${filtersOpen ? 'bg-sky2/15 text-sky2' : 'text-slate-400 hover:text-white'}`}
            >
              <SlidersHorizontal size={16} />
              {activeCount > 0 && (
                <span className="num absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-sky2 px-1 text-[10px] font-semibold text-night">{activeCount}</span>
              )}
            </button>
            <button type="submit" className="btn-primary !rounded-xl !px-3.5 !py-1.5 text-xs">
              Axtar
            </button>
          </div>
        </form>

        <div className="relative">
          <button type="button" onClick={() => setBellOpen((v) => !v)} aria-expanded={bellOpen} aria-label="Bildirişlər" className="btn-ghost relative !px-2.5">
            <Bell size={17} />
            {notifications.length > 0 && (
              <span className="num absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-good px-1 text-[10px] font-bold text-emerald-950 ring-2 ring-night">
                {notifications.length}
              </span>
            )}
          </button>
          {bellOpen && (
            <div className="card absolute right-0 top-12 z-30 w-72 animate-rise p-3 shadow-2xl">
              <p className="px-1 pb-2 text-xs font-semibold text-white">Bildirişlər</p>
{notifications.length === 0 ? (
                <p className="px-2 py-2 text-xs leading-relaxed text-slate-400">
                  Bildiriş yoxdur. Elanı açıb qiymət xəbərdarlığı qursanız, qiymət hədəfinizə düşəndə burada görünəcək.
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
        <button type="button" onClick={onPostListing} className="btn-primary !px-2.5 sm:!px-3" title="Öz elanınızı yerləşdirin">
          <Megaphone size={16} /> <span className="hidden md:inline">Elan yerləşdir</span>
        </button>
        {userEmail ? (
          <div className="relative">
            <button
              type="button"
              onClick={() => setUserOpen((v) => !v)}
              aria-expanded={userOpen}
              aria-label="Hesab menyusu"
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
                  <Megaphone size={15} className="text-sky2" /> Mənim elanlarım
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
                    <ShieldCheck size={15} className="text-good" /> Admin paneli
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
                  <LogOut size={15} /> Hesabdan çıx
                </button>
              </div>
            )}
          </div>
        ) : (
          <button type="button" onClick={onSignIn} className="btn-ghost">
            <LogIn size={16} /> <span className="hidden sm:inline">Daxil ol</span>
          </button>
        )}
      </div>

      {filtersOpen && (
        <div className="animate-rise border-t border-line px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-end gap-3 text-xs">
            <label className="grid gap-1 text-slate-400">
              Kateqoriya
              <select
                value={filters.category ?? ''}
                onChange={(e) => {
                  const category = (e.target.value || null) as CategoryId | null;
                  // Kirayə/satış və otaq sayı yalnız əmlaka aiddir
                  onApplyFilters(category === 'realestate' ? { category } : { category, deal: undefined, rooms: undefined });
                }}
                className="field !py-1.5"
              >
                <option value="">Hamısı</option>
                {CATEGORIES.filter((c) => c.hasData).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>

            <fieldset className="grid gap-1 text-slate-400">
              <legend className="mb-1">Qiymət (AZN)</legend>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  value={minPrice}
                  onChange={(e) => setMinPrice(e.target.value)}
                  onBlur={applyPrice}
                  onKeyDown={(e) => e.key === 'Enter' && applyPrice()}
                  placeholder="min"
                  aria-label="Minimum qiymət"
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
                  placeholder="maks"
                  aria-label="Maksimum qiymət"
                  className="field num w-24 !py-1.5"
                />
              </div>
            </fieldset>

            <label className="grid gap-1 text-slate-400">
              Şəhər
              <select value={filters.city ?? ''} onChange={(e) => onApplyFilters({ city: e.target.value || undefined })} className="field !py-1.5">
                <option value="">Hamısı</option>
                {itemCities.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="grid gap-1 text-slate-400">
              Reytinq
              <select value={filters.minRating ?? ''} onChange={(e) => onApplyFilters({ minRating: e.target.value ? Number(e.target.value) : undefined })} className="field !py-1.5">
                <option value="">İstənilən</option>
                <option value="3">3★ və yuxarı</option>
                <option value="4">4★ və yuxarı</option>
                <option value="4.5">4.5★ və yuxarı</option>
              </select>
            </label>

            <label className="grid gap-1 text-slate-400">
              AI etibarlılıq
              <select value={filters.minReliability ?? ''} onChange={(e) => onApplyFilters({ minReliability: e.target.value ? Number(e.target.value) : undefined })} className="field !py-1.5">
                <option value="">İstənilən</option>
                <option value="60">60+</option>
                <option value="70">70+</option>
                <option value="80">80+</option>
                <option value="90">90+</option>
              </select>
            </label>

            {(filters.category === 'realestate' || !filters.category) && (
              <>
                <label className="grid gap-1 text-slate-400">
                  Elan növü
                  <select
                    value={filters.deal ?? ''}
                    onChange={(e) => {
                      const deal = (e.target.value || undefined) as Filters['deal'];
                      onApplyFilters(deal ? { deal, category: 'realestate' } : { deal });
                    }}
                    className="field !py-1.5"
                  >
                    <option value="">Hamısı</option>
                    <option value="rent">Kirayə</option>
                    <option value="sale">Satılır</option>
                  </select>
                </label>
                <label className="grid gap-1 text-slate-400">
                  Otaq sayı
                  <select
                    value={filters.rooms ?? ''}
                    onChange={(e) => {
                      const rooms = e.target.value ? Number(e.target.value) : undefined;
                      onApplyFilters(rooms ? { rooms, category: 'realestate' } : { rooms });
                    }}
                    className="field !py-1.5"
                  >
                    <option value="">İstənilən</option>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n} otaq
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}

            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-line px-3 py-2 text-slate-300">
              <input type="checkbox" className="accent-sky-400" checked={Boolean(filters.cheapFirst)} onChange={(e) => onApplyFilters({ cheapFirst: e.target.checked || undefined })} />
              Əvvəlcə ucuz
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
                    minRating: undefined,
                    minReliability: undefined,
                    lowFuel: undefined,
                    cheapFirst: undefined,
                  })
                }
              >
                Süzgəcləri sıfırla
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
