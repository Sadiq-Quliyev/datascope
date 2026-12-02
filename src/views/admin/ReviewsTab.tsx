import { Loader2, Search, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { EmptyNote, Panel } from '../../components/Widgets';
import { getItem } from '../../data/mockData';
import { deleteReview } from '../../lib/api';
import { normalize } from '../../lib/searchEngine';
import type { Review } from '../../types';

const PAGE = 50;

interface Props {
  reviews: Review[];
  onReviewDeleted: (id: string) => void;
  onToast: (text: string) => void;
}

export function ReviewsTab({ reviews, onReviewDeleted, onToast }: Props) {
  const [filter, setFilter] = useState('');
  const [stars, setStars] = useState<'all' | 'low' | '1' | '2' | '3' | '4' | '5'>('all');
  const [shown, setShown] = useState(PAGE);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const rows = useMemo(() => {
    const q = normalize(filter);
    return reviews.filter((r) => {
      if (stars === 'low' ? r.rating > 2 : stars !== 'all' && r.rating !== Number(stars)) return false;
      return !q || normalize(`${r.author} ${r.text} ${r.city} ${getItem(r.itemId)?.title ?? ''}`).includes(q);
    });
  }, [reviews, filter, stars]);

  const avg = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;
  const counts = [5, 4, 3, 2, 1].map((n) => ({ n, c: reviews.filter((r) => r.rating === n).length }));

  const remove = async (r: Review) => {
    setBusyId(r.id);
    try {
      await deleteReview(r.id);
      onReviewDeleted(r.id);
      onToast('Rəy silindi');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Silmək alınmadı');
    } finally {
      setBusyId(null);
      setConfirmId(null);
    }
  };

  return (
    <Panel title="İstifadəçi rəyləri" hint={`${rows.length} / ${reviews.length} rəy${reviews.length ? `, orta ${avg.toFixed(1)}★` : ''}`}>
      {reviews.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2 text-xs">
          {counts.map(({ n, c }) => (
            <button
              key={n}
              type="button"
              onClick={() => setStars((s) => (s === String(n) ? 'all' : (String(n) as typeof s)))}
              className={`chip ${stars === String(n) ? '!border-sky2/60 !text-white' : ''}`}
              aria-pressed={stars === String(n)}
            >
              {n}★ <span className="num text-slate-500">{c}</span>
            </button>
          ))}
        </div>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        <label className="relative min-w-[200px] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <span className="sr-only">Rəylərdə axtar</span>
          <input
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setShown(PAGE);
            }}
            placeholder="Müəllif, mətn və ya elan"
            className="field w-full pl-9"
          />
        </label>
        <select
          value={stars}
          onChange={(e) => {
            setStars(e.target.value as typeof stars);
            setShown(PAGE);
          }}
          className="field"
          aria-label="Reytinq"
        >
          <option value="all">Bütün reytinqlər</option>
          <option value="low">Mənfi (1–2★)</option>
          {[5, 4, 3, 2, 1].map((n) => (
            <option key={n} value={String(n)}>
              {n}★
            </option>
          ))}
        </select>
      </div>

      {rows.length === 0 ? (
        <EmptyNote>{reviews.length ? 'Bu süzgəcə uyğun rəy yoxdur.' : 'Saytda hələ rəy yazılmayıb.'}</EmptyNote>
      ) : (
        <>
          <ul className="divide-y divide-line">
            {rows.slice(0, shown).map((r) => (
              <li key={r.id} className="flex items-start gap-3 py-3">
                <div className="min-w-0 flex-1 text-sm">
                  <div className="text-slate-200">
                    <span className="font-medium text-white">{r.author}</span>, {getItem(r.itemId)?.title ?? 'silinmiş elan'},{' '}
                    <span className={r.rating <= 2 ? 'text-rose-300' : r.rating >= 4 ? 'text-good' : ''}>{r.rating}/5</span>
                    {r.date && <span className="text-xs text-slate-500"> · {r.date}</span>}
                  </div>
                  <p className="mt-1 whitespace-pre-line text-xs text-slate-400">{r.text}</p>
                </div>
                {confirmId === r.id ? (
                  <div className="flex items-center gap-2">
                    <button type="button" className="btn-ghost !border-rose-500/50 !py-1.5 text-xs !text-rose-300" disabled={busyId === r.id} onClick={() => remove(r)}>
                      {busyId === r.id ? <Loader2 size={14} className="animate-spin" /> : 'Sil'}
                    </button>
                    <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => setConfirmId(null)}>
                      Xeyr
                    </button>
                  </div>
                ) : (
                  <button type="button" className="rounded-lg p-2 text-slate-400 hover:bg-rose-500/10 hover:text-rose-300" onClick={() => setConfirmId(r.id)} aria-label="Rəyi sil">
                    <Trash2 size={15} />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {rows.length > shown && (
            <button type="button" className="btn-ghost mt-3 w-full" onClick={() => setShown((n) => n + PAGE)}>
              Daha çox göstər ({rows.length - shown} qalıb)
            </button>
          )}
        </>
      )}
    </Panel>
  );
}
