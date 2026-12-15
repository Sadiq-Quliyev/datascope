import { CheckCircle2, ShieldCheck, ThumbsDown, ThumbsUp, Trophy } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import type { CategoryMeta, Item, Sentiment } from '../types';
import { fmtCompact, fmtMetric, fmtPrice } from '../lib/format';
import { avgSentiment, matchScore } from '../lib/searchEngine';
import { t } from '../lib/i18n';
import { ItemArt } from './ItemArt';
import { Stars } from './ItemCard';

export function Panel({ title, hint, children, className = '' }: { title: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`card p-4 sm:p-5 ${className}`}>
      <header className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold text-white">{title}</h2>
        {hint && <span className="text-[11px] text-slate-500">{hint}</span>}
      </header>
      {children}
    </section>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-line px-4 py-6 text-center text-sm text-slate-400">{children}</p>;
}

/* ------------------------------------------------------------------ */
/* Müqayisə cədvəli                                                    */
/* ------------------------------------------------------------------ */

export function ComparisonTable({ items, meta, title = t('Müqayisə cədvəli') }: { items: Item[]; meta: CategoryMeta | null; title?: string }) {
  const cols = items.slice(0, 3);
  if (!cols.length) {
    return (
      <Panel title={title}>
        <EmptyNote>{t('Müqayisə üçün nəticə kartlarında “Müqayisə et” seçin.')}</EmptyNote>
      </Panel>
    );
  }

  const minPrice = Math.min(...cols.map((i) => i.price));
  const maxRating = Math.max(...cols.map((i) => i.rating));
  const maxRel = Math.max(...cols.map((i) => i.reliability));
  const metrics = cols.map((i) => i.metric).filter((m) => m > 0);
  const bestMetric = meta && metrics.length ? (meta.lowerIsBetter ? Math.min(...metrics) : Math.max(...metrics)) : null;
  const mark = (best: boolean) => (best && cols.length > 1 ? 'font-semibold text-good' : 'text-slate-200');

  const rows: { label: string; cells: { text: string; best: boolean }[] }[] = [
    { label: t('Qiymət'), cells: cols.map((i) => ({ text: fmtPrice(i), best: i.price === minPrice })) },
  ];
  if (meta) {
    // Xüsusiyyətlər adına görə düzülür: elanlarda fərqli sıra və ya fərqli sahələr ola bilər
    const labels = [...new Set(cols.flatMap((i) => i.specs.map((sp) => sp.label)))].slice(0, 8);
    for (const label of labels) {
      rows.push({ label, cells: cols.map((i) => ({ text: i.specs.find((sp) => sp.label === label)?.value ?? '—', best: false })) });
    }
    if (!labels.includes(meta.metricLabel) && cols.some((i) => i.metric > 0)) {
      rows.push({
        label: t(meta.metricLabel),
        cells: cols.map((i) => ({ text: i.metric > 0 ? fmtMetric(i.metric, meta.metricUnit) : '—', best: i.metric > 0 && i.metric === bestMetric })),
      });
    }
  } else {
    rows.push({ label: t('Kateqoriya'), cells: cols.map((i) => ({ text: i.subtitle, best: false })) });
  }
  rows.push(
    { label: t('Reytinq'), cells: cols.map((i) => ({ text: i.reviews > 0 ? `${i.rating.toFixed(1)} (${t('{n} rəy', { n: i.reviews })})` : t('Rəy yoxdur'), best: i.reviews > 0 && i.rating === maxRating })) },
    { label: t('AI etibarlılıq balı'), cells: cols.map((i) => ({ text: i.reliability > 0 ? `${i.reliability}/100` : '—', best: i.reliability > 0 && i.reliability === maxRel })) },
    { label: t('AI uyğunluq balı'), cells: cols.map((i) => ({ text: `${matchScore(i)}/100`, best: false })) },
  );

  return (
    <Panel title={title} hint={t('{n} variant', { n: cols.length })}>
      <div className="scroll-thin -mx-1 overflow-x-auto px-1">
        <table className="w-full min-w-[420px] border-separate border-spacing-0 text-left text-xs">
          <thead>
            <tr>
              <th className="w-28 pb-3 font-normal text-slate-500">{t('Göstərici')}</th>
              {cols.map((i) => (
                <th key={i.id} className="pb-3 pl-3 align-bottom font-semibold text-white">
                  <div className="mb-2 h-12 w-20 overflow-hidden rounded-lg border border-line">
                    <ItemArt item={i} className="h-full w-full" />
                  </div>
                  {i.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <th scope="row" className="border-t border-line py-2.5 font-normal text-slate-400">
                  {row.label}
                </th>
                {row.cells.map((cell, idx) => (
                  <td key={cols[idx].id} className={`num border-t border-line py-2.5 pl-3 ${mark(cell.best)}`}>
                    {cell.text}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {cols.length > 1 && <p className="mt-3 text-[11px] text-slate-500">{t('Yaşıl rəng həmin sətirdə ən yaxşı dəyəri göstərir.')}</p>}
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Səpələnmə qrafiki                                                   */
/* ------------------------------------------------------------------ */

interface Point {
  id: string;
  title: string;
  price: number;
  y: number;
  priceText: string;
}

function ScatterTip({ active, payload, yLabel, yUnit }: { active?: boolean; payload?: { payload: Point }[]; yLabel: string; yUnit: string }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-xl border border-line bg-night/95 px-3 py-2 text-xs shadow-xl">
      <div className="font-semibold text-white">{p.title}</div>
      <div className="num mt-1 text-slate-300">{p.priceText}</div>
      <div className="num text-slate-400">
        {yLabel}: {fmtMetric(p.y, yUnit)}
      </div>
    </div>
  );
}

export function ScatterWidget({ items, meta, highlightId }: { items: Item[]; meta: CategoryMeta | null; highlightId?: string }) {
  // Kateqoriyanın göstəricisi doldurulmayıbsa, reytinqə keçirik; o da yoxdursa, qrafik çəkilmir
  const useMetric = Boolean(meta) && items.some((i) => i.metric > 0);
  const useRating = !useMetric && items.some((i) => i.rating > 0);
  const yLabel = useMetric && meta ? t(meta.metricLabel) : t('Reytinq');
  const yUnit = useMetric && meta ? meta.metricUnit : '';
  const title = useMetric && meta ? t(meta.scatterTitle) : t('Qiymət vs Reytinq');
  const data: Point[] = items
    .filter((i) => (useMetric ? i.metric > 0 : i.rating > 0))
    .map((i) => ({
      id: i.id,
      title: i.title,
      price: i.price,
      y: useMetric ? i.metric : i.rating,
      priceText: fmtPrice(i),
    }));

  return (
    <Panel title={title} hint={useMetric && meta ? (meta.lowerIsBetter ? t('Aşağı və solda olan daha sərfəlidir') : t('Yuxarı və solda olan daha sərfəlidir')) : undefined}>
      {!useMetric && !useRating ? (
        <EmptyNote>{t('Bu nəticələr üçün müqayisə göstəricisi (və ya reytinq) hələ yoxdur.')}</EmptyNote>
      ) : data.length < 2 ? (
        <EmptyNote>{t('Qrafik üçün ən azı iki nəticə lazımdır.')}</EmptyNote>
      ) : (
        <>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 8, right: 12, bottom: 18, left: 0 }}>
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 4" />
                <XAxis
                  type="number"
                  dataKey="price"
                  name={t('Qiymət')}
                  domain={['auto', 'auto']}
                  tickFormatter={(v: number) => fmtCompact(v)}
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  stroke="#1E293B"
                  label={{ value: t('Qiymət (AZN)'), position: 'insideBottom', offset: -12, fill: '#64748B', fontSize: 11 }}
                />
                <YAxis
                  type="number"
                  dataKey="y"
                  name={yLabel}
                  domain={['auto', 'auto']}
                  tick={{ fill: '#94A3B8', fontSize: 11 }}
                  stroke="#1E293B"
                  width={40}
                />
                <ZAxis range={[110, 110]} />
                <Tooltip cursor={{ stroke: '#38BDF8', strokeDasharray: '3 3' }} content={<ScatterTip yLabel={yLabel} yUnit={yUnit} />} />
                <Scatter data={data}>
                  {data.map((p) => (
                    <Cell key={p.id} fill={p.id === highlightId ? '#10B981' : '#38BDF8'} stroke="#060B19" strokeWidth={2} />
                  ))}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <i className="h-2.5 w-2.5 rounded-full bg-good" /> {t('Ən yaxşı tövsiyə')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <i className="h-2.5 w-2.5 rounded-full bg-sky2" /> {t('Digər nəticələr')}
            </span>
            <span className="ml-auto">
              {t('Şaquli ox')}: {yLabel}
              {yUnit ? ` (${yUnit})` : ''}
            </span>
          </div>
        </>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Rəylərin AI təhlili                                                 */
/* ------------------------------------------------------------------ */

const TONES: { key: keyof Sentiment; label: string; color: string }[] = [
  { key: 'positive', label: 'Müsbət', color: '#10B981' },
  { key: 'neutral', label: 'Neytral', color: '#64748B' },
  { key: 'negative', label: 'Mənfi', color: '#F43F5E' },
];

/** summary: siyahının yalnız bir hissəsi yüklənibsə, bütün nəticələr üzrə rəy sayları */
export function SentimentDonut({ items, summary, focus }: { items: Item[]; summary?: { reviews: number; sentiment: Sentiment }; focus?: Item | null }) {
  const sentiment = summary?.sentiment ?? avgSentiment(items);
  const total = summary?.reviews ?? items.reduce((n, i) => n + i.reviews, 0);
  const data = TONES.map((x) => ({ ...x, label: t(x.label), value: sentiment[x.key] }));
  const lead = focus ?? items[0];

  return (
    <Panel title={t('İstifadəçi rəylərinin AI təhlili')} hint={total ? t('{n} rəy', { n: fmtCompact(total) }) : undefined}>
      {!items.length ? (
        <EmptyNote>{t('Təhlil üçün nəticə yoxdur.')}</EmptyNote>
      ) : total === 0 ? (
        <EmptyNote>{t('Bu elanlar üçün hələ rəy toplanmayıb.')}</EmptyNote>
      ) : (
        <>
          <div className="flex items-center gap-4">
            <div className="relative h-32 w-32 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data} dataKey="value" nameKey="label" innerRadius={42} outerRadius={60} paddingAngle={3} startAngle={90} endAngle={-270} stroke="none">
                    {data.map((d) => (
                      <Cell key={d.key} fill={d.color} />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                <div>
                  <div className="num text-xl font-bold text-white">{sentiment.positive}%</div>
                  <div className="text-[10px] text-slate-400">{t('müsbət')}</div>
                </div>
              </div>
            </div>
            <ul className="flex-1 space-y-2 text-sm">
              {data.map((d) => (
                <li key={d.key} className="flex items-center gap-2">
                  <i className="h-2.5 w-2.5 rounded-full" style={{ background: d.color }} />
                  <span className="text-slate-300">{d.label}</span>
                  <span className="num ml-auto font-semibold text-white">{d.value}%</span>
                </li>
              ))}
            </ul>
          </div>
          {lead && lead.pros.length + lead.cons.length > 0 && (
            <div className="mt-4 grid gap-3 border-t border-line pt-4 text-xs">
              <p className="text-slate-500">{t('{q} haqqında rəylərin xülasəsi', { q: lead.title })}</p>
              <div>
                <p className="mb-1.5 inline-flex items-center gap-1.5 font-semibold text-good">
                  <ThumbsUp size={13} /> {t('Üstünlüklər')}
                </p>
                <ul className="space-y-1 text-slate-300">
                  {lead.pros.map((p) => (
                    <li key={p}>+ {p}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="mb-1.5 inline-flex items-center gap-1.5 font-semibold text-rose-400">
                  <ThumbsDown size={13} /> {t('Çatışmazlıqlar')}
                </p>
                <ul className="space-y-1 text-slate-300">
                  {lead.cons.map((c) => (
                    <li key={c}>− {c}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ */
/* Ən yaxşı tövsiyə                                                    */
/* ------------------------------------------------------------------ */

export function TopPick({ item, action }: { item: Item | null; action?: ReactNode }) {
  if (!item) {
    return (
      <Panel title={t('Ən yaxşı tövsiyə')}>
        <EmptyNote>{t('Tövsiyə üçün uyğun nəticə yoxdur.')}</EmptyNote>
      </Panel>
    );
  }
  return (
    <section className="relative overflow-hidden rounded-2xl border border-good/40 bg-gradient-to-br from-emerald-500/10 via-panel to-panel p-4 sm:p-5">
      <header className="mb-3 flex items-center gap-2 text-sm font-semibold text-good">
        <Trophy size={16} /> {t('Ən yaxşı tövsiyə')}
        <span className="num ml-auto rounded-full bg-good/15 px-2 py-0.5 text-[11px]">{t('Uyğunluq')} {matchScore(item)}/100</span>
      </header>
      <div className="flex gap-3">
        <div className="h-16 w-24 shrink-0 overflow-hidden rounded-xl border border-line">
          <ItemArt item={item} className="h-full w-full" />
        </div>
        <div className="min-w-0">
          <h3 className="truncate text-[15px] font-semibold text-white">{item.title}</h3>
          <div className="num mt-0.5 text-sm font-bold text-white">{fmtPrice(item)}</div>
          <div className="mt-1 flex items-center gap-3 text-xs text-slate-400">
            {item.reviews > 0 ? <Stars rating={item.rating} /> : <span>{t('Hələ rəy yoxdur')}</span>}
            {item.reliability > 0 && (
              <span className="num inline-flex items-center gap-1">
                <ShieldCheck size={13} className="text-sky2" /> {item.reliability}/100
              </span>
            )}
          </div>
        </div>
      </div>
      <ul className="mt-4 space-y-2 text-[13px] text-slate-200">
        {item.pros.map((p) => (
          <li key={p} className="flex gap-2">
            <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-good" /> {p}
          </li>
        ))}
      </ul>
      {action && <div className="mt-4">{action}</div>}
    </section>
  );
}
