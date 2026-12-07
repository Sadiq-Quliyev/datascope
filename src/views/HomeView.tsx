import { ArrowUpRight, Bot, Clock, Eye, MapPin, Search, ShieldCheck, Tags, Trash2, TrendingUp, MessageSquareQuote } from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { Cityscape } from '../components/Cityscape';
import { Panel } from '../components/Widgets';
import { CATEGORIES, EXAMPLE_QUERIES, ITEMS, POPULAR_SEARCHES, getCategory } from '../data/mockData';
import { t } from '../lib/i18n';
import { fmtNumber } from '../lib/format';
import type { CategoryId, Filters, ViewId } from '../types';

interface Props {
  city: string;
  recent: string[];
  onSearch: (query: string) => void;
  onCategory: (id: CategoryId) => void;
  onNavigate: (view: ViewId) => void;
  onQuick: (filters: Filters, label: string) => void;
  onRemoveRecent: (query: string) => void;
  onClearRecent: () => void;
}

export function HomeView({ city, recent, onSearch, onCategory, onNavigate, onQuick, onRemoveRecent, onClearRecent }: Props) {
  const [text, setText] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) onSearch(text.trim());
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-6">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-3xl border border-line">
          <Cityscape className="absolute inset-0 h-full w-full" />
          <div className="absolute inset-0 bg-gradient-to-r from-night via-night/80 to-transparent" />
          <div className="relative max-w-2xl px-5 py-9 sm:px-9 sm:py-12">
            <h1 className="text-3xl font-extrabold leading-[1.12] tracking-tight text-white sm:text-[42px]">
              {t('Daha ağıllı axtar,')}
              <br />
              {t('daha yaxşı qərar ver')}
            </h1>
            <p className="mt-3 max-w-lg text-sm leading-relaxed text-slate-300">
              {t('Sualını adi dildə yaz. DataScope AI qiymətləri, göstəriciləri və istifadəçi rəylərini müqayisə edib ən uyğun variantı izah edir.')}
            </p>

            <form onSubmit={submit} className="mt-6 flex flex-col gap-2 rounded-2xl border border-sky2/30 bg-night/80 p-2 shadow-glow backdrop-blur transition focus-within:border-sky2 sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sky2" />
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={t('Nə axtarmaq istəyirsən?')}
                  aria-label={t('Nə axtarmaq istəyirsən?')}
                  className="w-full rounded-xl bg-transparent py-3 pl-10 pr-3 text-[15px] text-white placeholder:text-slate-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="chip !border-sky2/30 !text-sky2">
                  <MapPin size={13} /> {city ? t(city) : t('Bütün şəhərlər')}
                </span>
                <button type="submit" className="btn-primary flex-1 sm:flex-none">
                  {t('Axtar')}
                </button>
              </div>
            </form>

            <div className="mt-4 flex flex-wrap gap-2">
              {EXAMPLE_QUERIES.map((q) => t(q)).map((q) => (
                <button key={q} type="button" onClick={() => onSearch(q)} className="chip transition hover:border-sky2/50 hover:text-white">
                  {q}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Kateqoriyalar */}
        <section>
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-lg font-semibold text-white">{t('Kateqoriyalar')}</h2>
            <span className="text-xs text-slate-500">{t('{n} elan, {k} kateqoriyada', { n: ITEMS.length, k: CATEGORIES.filter((c) => ITEMS.some((i) => i.category === c.id)).length })}</span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {CATEGORIES.map((c) => {
              const count = ITEMS.filter((i) => i.category === c.id).length;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onCategory(c.id)}
                  className="card card-hover group flex items-start gap-3 p-4 text-left"
                >
                  <span
                    className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl border transition ${
                      count > 0 ? 'border-sky2/30 bg-sky2/10 text-sky2 group-hover:bg-sky2/20' : 'border-line bg-white/[0.03] text-slate-500'
                    }`}
                  >
                    <c.icon size={20} />
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 text-sm font-semibold text-white">
                      {t(c.name)}
                      {count > 0 && <span className="num rounded-full bg-white/[0.06] px-1.5 text-[10px] font-medium text-slate-400">{count}</span>}
                    </span>
                    <span className="mt-1 block text-xs leading-relaxed text-slate-400">{count > 0 ? t(c.description) : t('Hələ elan yoxdur')}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Populyar axtarışlar */}
        <section>
          <h2 className="mb-3 text-lg font-semibold text-white">{t('Populyar axtarışlar')}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {POPULAR_SEARCHES.map((p) => {
              const cat = getCategory(p.category);
              return (
                <button key={p.query} type="button" onClick={() => onSearch(t(p.query))} className="card card-hover flex flex-col gap-3 p-4 text-left">
                  <span className="flex items-center justify-between text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1.5">{cat && <cat.icon size={14} className="text-sky2" />} {cat && t(cat.name)}</span>
                    <ArrowUpRight size={15} />
                  </span>
                  <span className="text-sm font-medium leading-snug text-white">{t(p.query)}</span>
                  <span className="num inline-flex items-center gap-1.5 text-xs text-slate-500">
                    <Eye size={13} /> {t('{n} baxış', { n: fmtNumber(p.views) })}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Sağ panel */}
      <aside className="space-y-5">
        <Panel title={t('Son axtarışlar')}>
          {recent.length === 0 ? (
            <p className="text-sm text-slate-400">{t('Hələ axtarış etməmisiniz. Yuxarıdakı nümunələrdən birini seçin.')}</p>
          ) : (
            <>
              <ul className="space-y-1">
                {recent.map((q) => (
                  <li key={q} className="group flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-white/[0.04]">
                    <Clock size={14} className="shrink-0 text-slate-500" />
                    <button type="button" onClick={() => onSearch(q)} className="min-w-0 flex-1 truncate text-left text-sm text-slate-200 hover:text-white">
                      {q}
                    </button>
                    <button type="button" onClick={() => onRemoveRecent(q)} aria-label={t('“{q}” axtarışını sil', { q })} className="rounded-md p-1 text-slate-500 hover:text-rose-400">
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={onClearRecent} className="mt-3 text-xs text-slate-500 hover:text-white">
                {t('Hamısını sil')}
              </button>
            </>
          )}
        </Panel>

        <Panel title={t('Sürətli analiz')}>
          <div className="grid gap-2">
            <button type="button" className="btn-ghost justify-start" onClick={() => onQuick({ category: 'cars', positive: true, terms: [] }, t('Ən etibarlı avtomobillər'))}>
              <ShieldCheck size={16} className="text-good" /> {t('Ən etibarlı avtomobillər')}
            </button>
            <button type="button" className="btn-ghost justify-start" onClick={() => onQuick({ category: 'electronics', cheapFirst: true, terms: [] }, t('Ən ucuz noutbuklar'))}>
              <Tags size={16} className="text-sky2" /> {t('Ən ucuz noutbuklar')}
            </button>
            <button type="button" className="btn-ghost justify-start" onClick={() => onNavigate('trends')}>
              <TrendingUp size={16} className="text-rate" /> {t('Qiymət trendləri')}
            </button>
            <button type="button" className="btn-ghost justify-start" onClick={() => onNavigate('reviews')}>
              <MessageSquareQuote size={16} className="text-sky2" /> {t('Rəylərin təhlili')}
            </button>
          </div>
        </Panel>

        <section className="rounded-2xl border border-sky2/30 bg-gradient-to-br from-brand/30 via-panel to-panel p-5">
          <div className="grid h-10 w-10 place-items-center rounded-xl bg-sky2/15 text-sky2">
            <Bot size={20} />
          </div>
          <h2 className="mt-3 text-base font-semibold text-white">{t('AI Sual-Cavab')}</h2>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-300">
            {t('“Bu modellərdən hansı daha etibarlıdır?” kimi əlavə suallar verin, cavabı cədvəl və qrafiklərlə alın.')}
          </p>
          <button type="button" className="btn-primary mt-4 w-full" onClick={() => onNavigate('chat')}>
            {t('Söhbətə başla')}
          </button>
        </section>
      </aside>
    </div>
  );
}
