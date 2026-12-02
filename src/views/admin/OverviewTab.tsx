import { Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { EmptyNote, Panel } from '../../components/Widgets';
import { DATA_CATEGORIES, ITEMS, getCategory, getItem } from '../../data/mockData';
import { fetchAdminStats, fmtDate } from '../../lib/api';
import type { AdminStats } from '../../lib/api';
import { fmtAZN } from '../../lib/format';
import type { Review } from '../../types';

function Tile({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="card px-4 py-3">
      <div className="text-xs text-slate-400">{label}</div>
      <div className="num mt-1 text-2xl font-semibold text-white">{value}</div>
      {note && <div className="mt-0.5 text-[11px] text-slate-500">{note}</div>}
    </div>
  );
}

const week = (n: number) => (n > 0 ? `son 7 gündə +${n}` : 'son 7 gündə yeni yoxdur');

interface Props {
  reviews: Review[];
  dataVersion: number;
}

export function OverviewTab({ reviews, dataVersion }: Props) {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchAdminStats()
      .then((s) => !cancelled && setStats(s))
      .catch((err) => !cancelled && setError(err instanceof Error ? err.message : 'Statistikanı yükləmək alınmadı'));
    return () => {
      cancelled = true;
    };
  }, [dataVersion, reviews.length]);

  const byCategory = useMemo(
    () =>
      DATA_CATEGORIES.map((id) => {
        const list = ITEMS.filter((i) => i.category === id);
        const prices = list.map((i) => i.price).sort((a, b) => a - b);
        const rated = list.filter((i) => i.rating > 0);
        return {
          id,
          name: getCategory(id)?.name ?? id,
          count: list.length,
          min: prices[0] ?? 0,
          median: prices.length ? prices[Math.floor(prices.length / 2)] : 0,
          max: prices[prices.length - 1] ?? 0,
          rating: rated.length ? rated.reduce((s, i) => s + i.rating, 0) / rated.length : 0,
          incomplete: list.filter((i) => !i.city || !i.specs.length || !i.tags.length).length,
        };
      }),
    // dataVersion: elanlar dəyişəndə yenidən hesablanır
    [dataVersion],
  );

  const mostReviewed = useMemo(() => {
    const counts = new Map<string, number>();
    reviews.forEach((r) => counts.set(r.itemId, (counts.get(r.itemId) ?? 0) + 1));
    return [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([id, n]) => ({ title: getItem(id)?.title ?? 'silinmiş elan', n }));
  }, [reviews, dataVersion]);

  return (
    <div className="space-y-5">
      {error ? (
        <p className="rounded-xl border border-rate/40 bg-rate/10 px-4 py-3 text-sm text-amber-100">{error}</p>
      ) : !stats ? (
        <div className="grid place-items-center py-6 text-slate-400">
          <Loader2 className="animate-spin" />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Tile label="İstifadəçilər" value={stats.users} note={week(stats.usersWeek)} />
          <Tile label="Elanlar" value={stats.listings} note={week(stats.listingsWeek)} />
          <Tile label="Rəylər" value={stats.reviews} note={week(stats.reviewsWeek)} />
          <Tile label="Adminlər" value={stats.admins} />
          <Tile label="Seçilmişlərə əlavə" value={stats.favorites} />
          <Tile label="Qiymət xəbərdarlıqları" value={stats.alerts} />
          <Tile label="AI söhbət mesajları" value={stats.chatMessages} />
          <Tile label="Qiymət qeydləri" value={`${stats.snapshotDays} gün`} note={stats.lastSnapshot ? `sonuncu: ${fmtDate(stats.lastSnapshot)}` : 'hələ qeyd yoxdur'} />
        </div>
      )}

      <Panel title="Kateqoriyalar üzrə" hint="qiymətlər AZN">
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500">
                <th className="py-2 font-normal">Kateqoriya</th>
                <th className="py-2 text-right font-normal">Elan</th>
                <th className="py-2 text-right font-normal">Ən ucuz</th>
                <th className="py-2 text-right font-normal">Median</th>
                <th className="py-2 text-right font-normal">Ən baha</th>
                <th className="py-2 text-right font-normal">Orta reytinq</th>
                <th className="py-2 text-right font-normal" title="Şəhəri, xüsusiyyətləri və ya açar sözləri olmayan elanlar">
                  Natamam
                </th>
              </tr>
            </thead>
            <tbody className="num divide-y divide-line text-slate-200">
              {byCategory.map((c) => (
                <tr key={c.id}>
                  <td className="py-2 font-sans text-white">{c.name}</td>
                  <td className="py-2 text-right">{c.count}</td>
                  <td className="py-2 text-right">{c.count ? fmtAZN(c.min) : '—'}</td>
                  <td className="py-2 text-right">{c.count ? fmtAZN(c.median) : '—'}</td>
                  <td className="py-2 text-right">{c.count ? fmtAZN(c.max) : '—'}</td>
                  <td className="py-2 text-right">{c.rating ? c.rating.toFixed(1) : '—'}</td>
                  <td className={`py-2 text-right ${c.incomplete ? 'text-rate' : ''}`}>{c.incomplete}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Ən çox rəy yazılan elanlar">
        {mostReviewed.length === 0 ? (
          <EmptyNote>Saytda hələ rəy yazılmayıb.</EmptyNote>
        ) : (
          <ol className="divide-y divide-line text-sm">
            {mostReviewed.map((r, i) => (
              <li key={i} className="flex items-center gap-3 py-2">
                <span className="num w-5 text-slate-500">{i + 1}</span>
                <span className="flex-1 truncate text-slate-200">{r.title}</span>
                <span className="num text-slate-400">{r.n} rəy</span>
              </li>
            ))}
          </ol>
        )}
      </Panel>
    </div>
  );
}
