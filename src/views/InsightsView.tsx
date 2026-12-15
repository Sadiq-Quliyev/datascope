import { Link2, Printer, Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ItemCard } from '../components/ItemCard';
import { ComparisonTable, EmptyNote, Panel, ScatterWidget, SentimentDonut, TopPick } from '../components/Widgets';
import { POPULAR_SEARCHES, PRICE_TRENDS, REVIEWS, categoryStats, filledCategories, getCategory, getItem, totalCount } from '../data/mockData';
import { fetchTrend } from '../lib/api';
import { fmtAZN, fmtCompact, fmtNumber } from '../lib/format';
import { t, t as tr } from '../lib/i18n';
import { isServerSearch, searchListings } from '../lib/listingSource';
import { matchScore, metaForItems } from '../lib/searchEngine';
import { buildTrend, serverTrend, trendRange } from '../lib/trends';
import type { DataCategoryId, Item, PricePoint, Review, SearchResult, ViewId } from '../types';

type Mode = Exclude<ViewId, 'home' | 'search' | 'chat' | 'favorites' | 'admin'>;

interface Props {
  mode: Mode;
  live: boolean;
  reviews: Review[];
  history: PricePoint[];
  compareItems: Item[];
  results: Item[];
  /** Elanlar yenilənəndə artır */
  dataVersion: number;
  favorites: string[];
  compareIds: string[];
  onToggleFavorite: (id: string) => void;
  onToggleCompare: (id: string) => void;
  onClearCompare: () => void;
  onSearch: (query: string) => void;
  onCategory: (id: DataCategoryId) => void;
  onToast: (text: string) => void;
}

const TITLES: Record<Mode, { title: string; lead: string }> = {
  compare: { title: 'Müqayisə', lead: 'Seçdiyiniz 3-ə qədər variantı yan-yana müqayisə edin.' },
  analytics: { title: 'Analizlər', lead: 'Kateqoriya üzrə qiymət, reytinq və etibarlılıq göstəriciləri.' },
  trends: { title: 'Trendlər', lead: 'Son 12 ayın qiymət indeksi və ən çox axtarılan sorğular.' },
  recommendations: { title: 'Tövsiyələr', lead: 'Hər kateqoriyada AI uyğunluq balı ən yüksək olan variant.' },
  reviews: { title: 'Reylər', lead: 'İstifadəçi rəyləri və onların ümumi əhval təhlili.' },
};

const SERIES: { key: DataCategoryId; color: string }[] = [
  { key: 'cars', color: '#38BDF8' },
  { key: 'realestate', color: '#10B981' },
  { key: 'electronics', color: '#F59E0B' },
  { key: 'guitars', color: '#A78BFA' },
  { key: 'games', color: '#F472B6' },
  { key: 'movies', color: '#FB7185' },
  { key: 'clothing', color: '#2DD4BF' },
  { key: 'jobs', color: '#FACC15' },
  { key: 'restaurants', color: '#FB923C' },
  { key: 'travel', color: '#4ADE80' },
];

/** Analizdə qrafikə düşən elanlar: yüzlərlə sütun oxunmur */
const CHART_ITEMS = 30;

/** Kateqoriyanın (null: hamısının) ən uyğun elanları və sayları */
function useTop(category: DataCategoryId | null, limit: number, dataVersion: number): SearchResult | null {
  const [state, setState] = useState<{ key: string; result: SearchResult } | null>(null);
  const key = `${category}:${limit}:${dataVersion}`;
  useEffect(() => {
    let cancelled = false;
    searchListings({ category, terms: [] }, { limit })
      .then((result) => !cancelled && setState({ key, result }))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [key]);
  return state?.key === key ? state.result : null;
}

const axisTick = { fill: '#94A3B8', fontSize: 11 };
const tipStyle = { background: 'rgb(var(--c-panel))', border: '1px solid rgb(var(--c-line))', borderRadius: 12, fontSize: 12, color: 'rgb(var(--c-text))' };

function CategoryTabs({ value, onChange }: { value: DataCategoryId; onChange: (v: DataCategoryId) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="tablist">
      {filledCategories().map((id) => {
        const c = getCategory(id);
        if (!c) return null;
        const active = id === value;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(id)}
            className={`chip transition ${active ? '!border-sky2/60 !bg-sky2/10 !text-sky2' : 'hover:text-white'}`}
          >
            <c.icon size={14} /> {t(c.name)}
          </button>
        );
      })}
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <div className="card p-4">
      <div className="text-xs text-slate-400">{label}</div>
      <div className="num mt-1 text-2xl font-bold text-white">{value}</div>
    </div>
  );
}

function Analytics({ dataVersion }: { dataVersion: number }) {
  const [chosen, setCat] = useState<DataCategoryId | null>(null);
  const filled = filledCategories();
  const cat: DataCategoryId = chosen && filled.includes(chosen) ? chosen : filled[0] ?? 'cars';
  const meta = getCategory(cat);
  const stats = categoryStats(cat);
  const top = useTop(cat, CHART_ITEMS, dataVersion);
  if (!stats) return <EmptyNote>{t('Analiz üçün hələ elan yoxdur.')}</EmptyNote>;
  const items = top?.items ?? [];
  const byPrice = [...items].sort((a, b) => a.price - b.price).map((i) => ({ name: i.title, price: i.price, deal: i.deal }));
  const byRel = [...items].sort((a, b) => b.reliability - a.reliability).map((i) => ({ name: i.title, reliability: i.reliability }));
  const best = items[0];
  const mixed = cat === 'realestate';

  return (
    <div className="space-y-5">
      <CategoryTabs value={cat} onChange={setCat} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label={t('Elan sayı')} value={String(stats.count)} />
        <Kpi label={mixed ? t('Orta kirayə (aylıq)') : t('Orta qiymət')} value={mixed ? (stats.avgRent === null ? '—' : fmtAZN(stats.avgRent)) : fmtAZN(stats.avg)} />
        <Kpi label={t('Orta reytinq')} value={stats.rating === null ? '—' : stats.rating.toFixed(2)} />
        <Kpi label={t('Orta AI etibarlılıq balı')} value={stats.reliability === null ? '—' : `${Math.round(stats.reliability)}/100`} />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 2xl:grid-cols-2">
        <Panel title={t('Elanlar üzrə qiymət (AZN)')} hint={mixed ? t('Kirayə aylıq, satış tam qiymətlə; loqarifmik şkala') : t('Ən uyğun {n} elan, ucuzdan bahaya', { n: byPrice.length })}>
          <div style={{ height: Math.max(260, byPrice.length * 30) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byPrice} layout="vertical" margin={{ left: 8, right: 16 }}>
                <CartesianGrid stroke="#1E293B" horizontal={false} />
                <XAxis type="number" scale={mixed ? 'log' : 'linear'} domain={mixed ? [100, 'auto'] : [0, 'auto']} tick={axisTick} stroke="#1E293B" tickFormatter={(v: number) => fmtCompact(v)} />
                <YAxis type="category" dataKey="name" width={170} tick={axisTick} stroke="#1E293B" />
                <Tooltip cursor={{ fill: 'rgba(56,189,248,0.06)' }} contentStyle={tipStyle} formatter={(v) => [fmtAZN(Number(v)), t('Qiymət')]} />
                <Bar dataKey="price" radius={[0, 6, 6, 0]} barSize={14}>
                  {byPrice.map((d) => (
                    <Cell key={d.name} fill={d.deal === 'sale' ? '#10B981' : '#38BDF8'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          {mixed && (
            <div className="mt-2 flex gap-4 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-sky2" /> {t('Kirayə')}</span>
              <span className="inline-flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-full bg-good" /> {t('Satılır')}</span>
            </div>
          )}
        </Panel>
        <Panel title={t('AI etibarlılıq balı')} hint={t('Ən uyğun {n} elan', { n: byRel.length })}>
          <div style={{ height: Math.max(260, byRel.length * 30) }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={byRel} layout="vertical" margin={{ left: 8, right: 16 }}>
                <CartesianGrid stroke="#1E293B" horizontal={false} />
                <XAxis type="number" domain={[0, 100]} tick={axisTick} stroke="#1E293B" />
                <YAxis type="category" dataKey="name" width={170} tick={axisTick} stroke="#1E293B" />
                <Tooltip cursor={{ fill: 'rgba(56,189,248,0.06)' }} contentStyle={tipStyle} formatter={(v) => [`${v}/100`, t('Etibarlılıq')]} />
                <Bar dataKey="reliability" fill="#2563EB" radius={[0, 6, 6, 0]} barSize={14} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 2xl:grid-cols-2">
        <ScatterWidget items={items} meta={meta} highlightId={best?.id} />
        <SentimentDonut items={items} summary={top ?? undefined} focus={best} />
      </div>
    </div>
  );
}

function Trends({ onSearch, live, history }: { onSearch: (q: string) => void; live: boolean; history: PricePoint[] }) {
  const server = live && isServerSearch();
  const [ready, setReady] = useState<ReturnType<typeof serverTrend>>(null);
  const [loading, setLoading] = useState(server);
  useEffect(() => {
    if (!server) return;
    let cancelled = false;
    setLoading(true);
    fetchTrend()
      .then((points) => !cancelled && setReady(serverTrend(points)))
      .catch(() => undefined)
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [server]);
  if (loading) return <EmptyNote>{t('Yüklənir...')}</EmptyNote>;
  const real = server ? (ready?.rows ?? null) : live ? buildTrend(history) : null;
  const data: Record<string, number | string>[] = real ?? PRICE_TRENDS;
  const range = server ? (ready?.range ?? null) : real ? trendRange(history) : null;
  const first = data[0];
  const last = data[data.length - 1];
  const series = SERIES.filter((s) => data.some((r) => typeof r[s.key] === 'number'));
  const values = data.flatMap((r) => series.map((s) => r[s.key])).filter((v): v is number => typeof v === 'number');
  const lo = Math.floor(Math.min(100, ...values) / 2) * 2 - 2;
  const hi = Math.ceil(Math.max(100, ...values) / 2) * 2 + 2;
  return (
    <div className="space-y-5">
      {!real && (
        <p className="rounded-xl border border-rate/40 bg-rate/10 px-4 py-3 text-sm text-amber-100">
          {live
            ? t('Qrafik hələ nümunə məlumatdır. Real trend üçün admin paneldə “Bugünkü qiymətləri qeyd et” düyməsini ən azı iki fərqli gündə basın (və ya README-dəki gündəlik avtomatik qeydi qurun).')
            : t('Bu səhifədəki qiymət indeksi nümunə məlumatdır.')}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {series.map((s) => {
          const start = typeof first[s.key] === 'number' ? (first[s.key] as number) : 100;
          const end = typeof last[s.key] === 'number' ? (last[s.key] as number) : null;
          if (end === null) return null;
          const change = Math.round((end - start) * 10) / 10;
          return (
            <div key={s.key} className="card p-4">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <i className="h-2.5 w-2.5 rounded-full" style={{ background: s.color }} /> {t(getCategory(s.key)?.name ?? '')}
              </div>
              <div className={`num mt-1 text-2xl font-bold ${change >= 0 ? 'text-white' : 'text-good'}`}>
                {change >= 0 ? '+' : '−'}
                {Math.abs(change)}%
              </div>
              <div className="text-[11px] text-slate-500">{range ? t('{from} – {to} arası dəyişim', { from: range.from, to: range.to }) : t('12 ayda orta qiymət dəyişimi')}</div>
            </div>
          );
        })}
      </div>
      <Panel title={t('Qiymət indeksi')} hint={range ? `${range.from} = 100` : t('Dekabr = 100, nümunə')}>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#1E293B" strokeDasharray="3 4" />
              <XAxis dataKey="month" tickFormatter={(m: string) => t(m)} tick={axisTick} stroke="#1E293B" />
              <YAxis domain={[lo, hi]} tick={axisTick} stroke="#1E293B" width={36} />
              <Tooltip contentStyle={tipStyle} labelFormatter={(m) => t(String(m))} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: '#CBD5E1' }} />
              {series.map((s) => (
                <Line key={s.key} connectNulls type="monotone" dataKey={s.key} name={t(getCategory(s.key)?.name ?? '')} stroke={s.color} strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </Panel>
      <Panel title={t('Ən çox axtarılanlar')}>
        <ol className="divide-y divide-line">
          {[...POPULAR_SEARCHES].sort((a, b) => b.views - a.views).map((p, i) => (
            <li key={p.query}>
              <button type="button" onClick={() => onSearch(t(p.query))} className="flex w-full items-center gap-3 py-3 text-left text-sm hover:text-white">
                <span className="num w-5 text-slate-500">{i + 1}</span>
                <span className="flex-1 text-slate-200">{t(p.query)}</span>
                <span className="num text-xs text-slate-500">{t('{n} baxış', { n: fmtNumber(p.views) })}</span>
              </button>
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}

function Recommendation({ id, dataVersion, onCategory }: { id: DataCategoryId; dataVersion: number; onCategory: (id: DataCategoryId) => void }) {
  const cat = getCategory(id);
  const top = useTop(id, 1, dataVersion);
  return (
    <div className="space-y-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-white">{cat && <cat.icon size={16} className="text-sky2" />} {cat && t(cat.name)}</h2>
      {top ? (
        <TopPick
          item={top.items[0] ?? null}
          action={
            <button type="button" className="btn-ghost w-full" onClick={() => onCategory(id)}>
              {t('Bu kateqoriyanın bütün nəticələri')}
            </button>
          }
        />
      ) : (
        <div className="card h-40 animate-pulse" role="status" aria-label={t('Yüklənir...')} />
      )}
    </div>
  );
}

function Recommendations({ onCategory, dataVersion }: { onCategory: (id: DataCategoryId) => void; dataVersion: number }) {
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      {filledCategories().map((id) => (
        <Recommendation key={id} id={id} dataVersion={dataVersion} onCategory={onCategory} />
      ))}
    </div>
  );
}

const TONE_LABEL: Record<Review['tone'] | 'all', string> = { all: 'Hamısı', positive: 'Müsbət', neutral: 'Neytral', negative: 'Mənfi' };
const TONE_CLASS: Record<Review['tone'], string> = {
  positive: 'bg-good/15 text-good',
  neutral: 'bg-slate-500/20 text-slate-300',
  negative: 'bg-rose-500/15 text-rose-300',
};

function Reviews({ live, realReviews, dataVersion }: { live: boolean; realReviews: Review[]; dataVersion: number }) {
  const top = useTop(null, 1, dataVersion);
  const source = live ? realReviews : REVIEWS;
  const [tone, setTone] = useState<Review['tone'] | 'all'>('all');
  const list = source.filter((r) => tone === 'all' || r.tone === tone);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {(Object.keys(TONE_LABEL) as (Review['tone'] | 'all')[]).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tone === t}
              onClick={() => setTone(t)}
              className={`chip transition ${tone === t ? '!border-sky2/60 !bg-sky2/10 !text-sky2' : 'hover:text-white'}`}
            >
              {tr(TONE_LABEL[t])}
              <span className="num text-slate-500">{t === 'all' ? source.length : source.filter((r) => r.tone === t).length}</span>
            </button>
          ))}
        </div>
        {list.length === 0 && (
          <EmptyNote>{source.length === 0 ? t('Saytda hələ rəy yazılmayıb. Elanı açıb “Rəy yazın” bölməsindən ilk rəyi yazın.') : t('Bu növdə rəy yoxdur.')}</EmptyNote>
        )}
        {list.map((r) => {
          const item = getItem(r.itemId);
          return (
            <article key={r.id} className="card p-4">
              <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-white/[0.06] text-xs font-semibold text-slate-200">{r.author.charAt(0)}</span>
                <div className="mr-auto leading-tight">
                  <div className="text-sm font-medium text-white">{r.author}</div>
                  <div className="text-[11px] text-slate-500">
                    {[r.city, r.date].filter(Boolean).join(', ')}
                  </div>
                </div>
                <span className="inline-flex text-rate" aria-label={t('{n} ulduz', { n: r.rating })}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star key={n} size={13} fill={n <= r.rating ? 'currentColor' : 'none'} strokeWidth={n <= r.rating ? 0 : 1.5} className={n <= r.rating ? '' : 'text-slate-600'} />
                  ))}
                </span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${TONE_CLASS[r.tone]}`}>{t(TONE_LABEL[r.tone])}</span>
              </header>
              <p className="mt-3 text-sm leading-relaxed text-slate-200">{r.text}</p>
              {item && (
                <p className="mt-3 text-xs text-slate-500">
                  {t('Elan')}: <span className="text-slate-300">{item.title}</span>, {t(getCategory(item.category)?.name ?? '')}
                </p>
              )}
            </article>
          );
        })}
      </div>
      <aside>
        {top && <SentimentDonut items={top.items} summary={top} focus={top.items[0]} />}
      </aside>
    </div>
  );
}

export function InsightsView(p: Props) {
  const head = { title: t(TITLES[p.mode].title), lead: t(TITLES[p.mode].lead) };
  const usingSelection = p.compareItems.length >= 2;
  const table = usingSelection ? p.compareItems : p.results.slice(0, 3);
  const pool = usingSelection ? p.compareItems : p.results.slice(0, 6);

  const shareCompare = async () => {
    const url = `${window.location.origin}${window.location.pathname}?compare=${encodeURIComponent(table.map((i) => i.id).join(','))}`;
    try {
      await navigator.clipboard.writeText(url);
      p.onToast(t('Müqayisə linki kopyalandı'));
    } catch {
      window.prompt(t('Linki kopyalayın:'), url);
    }
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-xl font-bold text-white">{head.title}</h1>
        <p className="mt-1 text-sm text-slate-400">{head.lead}</p>
      </header>

      {p.mode === 'compare' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3 text-sm text-slate-300">
            {usingSelection ? (
              <>
                <span>{t('{n} variant seçilib.', { n: p.compareItems.length })}</span>
                <button type="button" className="btn-ghost !py-1.5 text-xs print:hidden" onClick={p.onClearCompare}>
                  {t('Seçimi təmizlə')}
                </button>
              </>
            ) : (
              <span>{t('Hələ ən azı iki variant seçilməyib, ona görə son axtarışın ilk nəticələri göstərilir. Kartlardakı “Müqayisə et” ilə öz seçiminizi edin.')}</span>
            )}
            {table.length > 1 && (
              <div className="ml-auto flex gap-2 print:hidden">
                <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={shareCompare}>
                  <Link2 size={14} /> {t('Linki kopyala')}
                </button>
                <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => window.print()}>
                  <Printer size={14} /> {t('Çap et / PDF')}
                </button>
              </div>
            )}
          </div>
          {table.length === 0 ? (
            <EmptyNote>{t('Müqayisə üçün əvvəlcə axtarış edin və ya sol menyudan kateqoriya seçin.')}</EmptyNote>
          ) : (
            <>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-5 2xl:grid-cols-2">
                <ComparisonTable items={table} meta={metaForItems(table)} />
                <ScatterWidget items={pool} meta={metaForItems(pool)} highlightId={[...table].sort((a, b) => matchScore(b) - matchScore(a))[0]?.id} />
              </div>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 print:hidden">
                {pool.map((item) => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    favorite={p.favorites.includes(item.id)}
                    compared={p.compareIds.includes(item.id)}
                    compareDisabled={p.compareIds.length >= 3}
                    onToggleFavorite={p.onToggleFavorite}
                    onToggleCompare={p.onToggleCompare}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      )}
      {p.mode === 'analytics' && <Analytics dataVersion={p.dataVersion} />}
      {p.mode === 'trends' && <Trends onSearch={p.onSearch} live={p.live} history={p.history} />}
      {p.mode === 'recommendations' && <Recommendations onCategory={p.onCategory} dataVersion={p.dataVersion} />}
      {p.mode === 'reviews' && <Reviews live={p.live} realReviews={p.reviews} dataVersion={p.dataVersion} />}
      <p className="text-[11px] text-slate-600">
        {p.live
          ? t('Elanlar, saytda yazılmış rəylər və qiymət tarixçəsi canlı bazadan gəlir ({n} elan).', { n: totalCount() })
          : t('Bütün rəqəmlər nümayiş üçün hazırlanmış süni məlumatdır. {k} kateqoriya üzrə {n} elan.', { k: filledCategories().length, n: totalCount() })}
      </p>
    </div>
  );
}
