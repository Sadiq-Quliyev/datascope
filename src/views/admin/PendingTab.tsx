import { Check, Loader2, Phone, RefreshCw, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ItemArt } from '../../components/ItemArt';
import { EmptyNote, Panel } from '../../components/Widgets';
import { getCategory } from '../../data/mockData';
import { deleteListing, fetchPendingListings, setListingStatus } from '../../lib/api';
import { fmtPrice } from '../../lib/format';
import type { Item } from '../../types';

interface Props {
  onChanged: () => Promise<void>;
  onCount: (n: number) => void;
  onToast: (text: string) => void;
}

/** İstifadəçilərin göndərdiyi, yoxlama gözləyən elanlar: təsdiqlə / rədd et / sil. */
export function PendingTab({ onChanged, onCount, onToast }: Props) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    fetchPendingListings()
      .then((list) => {
        setItems(list);
        onCount(list.length);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Yükləmək alınmadı'));
  }, [onCount]);

  useEffect(load, [load]);

  const act = async (item: Item, action: 'approved' | 'rejected' | 'delete') => {
    setBusyId(item.id);
    try {
      if (action === 'delete') await deleteListing(item.id);
      else await setListingStatus(item.id, action);
      setItems((list) => {
        const next = (list ?? []).filter((i) => i.id !== item.id);
        onCount(next.length);
        return next;
      });
      if (action === 'approved') await onChanged();
      onToast(action === 'approved' ? `“${item.title}” saytda göründü` : action === 'rejected' ? `“${item.title}” rədd edildi` : `“${item.title}” silindi`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Əməliyyat alınmadı');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Panel title="Yoxlama gözləyən elanlar" hint="İstifadəçi elanları təsdiqlənənə qədər saytda görünmür">
      <div className="-mt-2 mb-3 flex justify-end">
        <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={load}>
          <RefreshCw size={14} /> Yenilə
        </button>
      </div>
      {error ? (
        <p className="py-6 text-center text-sm text-rose-300">{error}</p>
      ) : !items ? (
        <div className="grid place-items-center py-10">
          <Loader2 className="animate-spin text-sky2" />
        </div>
      ) : !items.length ? (
        <EmptyNote>Yoxlama gözləyən elan yoxdur.</EmptyNote>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-start gap-3 py-4">
              <ItemArt item={item} className="h-20 w-28 shrink-0 overflow-hidden rounded-lg" />
              <div className="min-w-[200px] flex-1">
                <p className="text-sm font-semibold text-white">{item.title}</p>
                {item.subtitle && <p className="text-xs text-slate-400">{item.subtitle}</p>}
                <p className="num mt-1 text-xs text-slate-300">
                  {fmtPrice(item)} · {getCategory(item.category)?.name} · {item.city}
                  {item.brand ? ` · ${item.brand}` : ''}
                </p>
                {item.contact && (
                  <p className="mt-1 inline-flex items-center gap-1 text-xs text-slate-400">
                    <Phone size={12} /> {item.contact}
                  </p>
                )}
                {item.specs.length > 0 && (
                  <p className="mt-1 text-xs text-slate-500">{item.specs.map((s) => `${s.label}: ${s.value}`).join(' · ')}</p>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap gap-2">
                <button type="button" className="btn-primary !py-1.5 text-xs" disabled={busyId === item.id} onClick={() => act(item, 'approved')}>
                  {busyId === item.id ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Təsdiqlə
                </button>
                <button type="button" className="btn-ghost !py-1.5 text-xs" disabled={busyId === item.id} onClick={() => act(item, 'rejected')}>
                  <X size={14} /> Rədd et
                </button>
                <button
                  type="button"
                  className="btn-ghost !py-1.5 text-xs hover:!text-rose-300"
                  disabled={busyId === item.id}
                  onClick={() => act(item, 'delete')}
                  aria-label="Elanı sil"
                  title="Spam və ya qaydaya zidd elanı tamamilə silin"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
