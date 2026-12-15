import { Copy, Download, FileJson, Loader2, Percent, Pencil, Search, Trash2, Upload, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { EmptyNote, Panel } from '../../components/Widgets';
import { DATA_CATEGORIES, getCategory, getItem, totalCount } from '../../data/mockData';
import { adjustPrices, deleteListing, deleteListings, importListingsJson, itemToRow, rowToItem } from '../../lib/api';
import { fmtPrice } from '../../lib/format';
import { ensureItems, fetchAllMatching, searchListings } from '../../lib/listingSource';
import type { DataCategoryId, Filters, Item, SortKey } from '../../types';
import { ListingForm } from './ListingForm';

const SORTS: { id: SortKey; label: string }[] = [
  { id: 'title', label: 'Ada görə' },
  { id: 'price-asc', label: 'Əvvəlcə ucuz' },
  { id: 'price-desc', label: 'Əvvəlcə baha' },
  { id: 'rating', label: 'Reytinqə görə' },
  { id: 'reliability', label: 'Etibarlılığa görə' },
];

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

const CSV_COLS = ['id', 'category', 'title', 'subtitle', 'brand', 'price', 'price_unit', 'city', 'deal', 'rooms', 'rating', 'reviews', 'reliability', 'metric', 'tags', 'source_url', 'image_url'] as const;

function toCsv(items: Item[]): string {
  const cell = (v: unknown) => {
    const s = Array.isArray(v) ? v.join(', ') : v === null || v === undefined ? '' : String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = items.map((i) => {
    const r = itemToRow(i);
    return CSV_COLS.map((c) => cell(r[c])).join(',');
  });
  // BOM: Excel Azərbaycan hərflərini düzgün göstərsin
  return '﻿' + [CSV_COLS.join(','), ...rows].join('\n');
}

const today = () => new Date().toISOString().slice(0, 10);

interface Props {
  dbEmpty: boolean;
  dataVersion: number;
  onChanged: () => Promise<void>;
  onToast: (text: string) => void;
}

/** Cədvəldə bir dəfəyə göstərilən sətirlər */
const STEP = 100;

export function ListingsTab({ dbEmpty, dataVersion, onChanged, onToast }: Props) {
  const [filter, setFilter] = useState('');
  const [cat, setCat] = useState<DataCategoryId | 'all'>('all');
  const [sort, setSort] = useState<SortKey>('title');
  const [editing, setEditing] = useState<{ item: Item | null; copy: boolean } | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkConfirm, setBulkConfirm] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [percent, setPercent] = useState('');
  const [rows, setRows] = useState<Item[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const fileRef = useRef<HTMLInputElement>(null);

  const filters = (): Filters => ({ category: cat === 'all' ? null : cat, terms: [], text: filter.trim() || undefined });

  // Yazarkən hər hərfdə sorğu getməsin. dataVersion: elan dəyişəndə cədvəl yenilənir
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(
      () => {
        searchListings(filters(), { limit: STEP, sort })
          .then((r) => {
            if (cancelled) return;
            setRows(r.items);
            setTotal(r.total);
          })
          .catch(() => !cancelled && onToast('Elanları yükləmək alınmadı'))
          .finally(() => !cancelled && setLoading(false));
      },
      filter ? 300 : 0,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [filter, cat, sort, dataVersion]);

  const showMore = async () => {
    setLoading(true);
    try {
      const { items } = await searchListings(filters(), { offset: rows.length, limit: STEP, sort });
      setRows((list) => [...list, ...items.filter((i) => !list.some((x) => x.id === i.id))]);
    } catch {
      onToast('Elanları yükləmək alınmadı');
    } finally {
      setLoading(false);
    }
  };

  const selectedIds = [...selected];
  const allVisibleSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));

  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const toggleAll = () =>
    setSelected((s) => {
      const next = new Set(s);
      rows.forEach((r) => (allVisibleSelected ? next.delete(r.id) : next.add(r.id)));
      return next;
    });

  const run = async (task: () => Promise<string>) => {
    setBulkBusy(true);
    try {
      onToast(await task());
      await onChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Əməliyyat alınmadı');
    } finally {
      setBulkBusy(false);
      setBulkConfirm(false);
    }
  };

  const remove = async (item: Item) => {
    setBusyId(item.id);
    try {
      await deleteListing(item.id);
      // Silinmiş elan seçimdə qalmasın
      setSelected((s) => new Set([...s].filter((id) => id !== item.id)));
      await onChanged();
      onToast(`“${item.title}” silindi`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Silmək alınmadı');
    } finally {
      setBusyId(null);
      setConfirmId(null);
    }
  };

  const bulkDelete = () =>
    run(async () => {
      const n = await deleteListings(selectedIds);
      setSelected(new Set());
      return `${n} elan silindi`;
    });

  const bulkPrice = () => {
    const p = Number(percent.replace(',', '.'));
    if (!Number.isFinite(p) || p === 0 || p <= -100 || p > 1000) {
      onToast('Faizi -99 ilə 1000 arasında, sıfırdan fərqli yazın (məs. -10 və ya 5)');
      return;
    }
    run(async () => {
      const n = await adjustPrices(selectedIds, p);
      setPercent('');
      return `${n} elanın qiyməti ${p > 0 ? '+' : ''}${p}% dəyişdi`;
    });
  };

  /** Seçilmiş elanlar; heç nə seçilməyibsə, süzgəcə uyğun hamısı */
  const exportItems = async (save: (items: Item[]) => void) => {
    setBulkBusy(true);
    try {
      if (selectedIds.length) {
        await ensureItems(selectedIds);
        save(selectedIds.map((id) => getItem(id)).filter((i): i is Item => Boolean(i)));
      } else save(await fetchAllMatching(filters(), sort));
    } catch {
      onToast('Elanları yükləmək alınmadı');
    } finally {
      setBulkBusy(false);
    }
  };

  const exportJson = (items: Item[]) => {
    const data = items.map((i) => {
      const { updated_at: _skip, ...row } = itemToRow(i);
      return row;
    });
    download(`elanlar-${today()}.json`, JSON.stringify(data, null, 2), 'application/json');
  };

  const exportCsv = (items: Item[]) => download(`elanlar-${today()}.csv`, toCsv(items), 'text/csv;charset=utf-8');

  const onImportFile = async (file: File) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      onToast('Fayl düzgün JSON deyil');
      return;
    }
    const list = Array.isArray(parsed) ? parsed : [];
    const items = list.map((r) => (r && typeof r === 'object' ? rowToItem(r as Record<string, unknown>) : null)).filter((i): i is Item => i !== null);
    if (!items.length) {
      onToast('Faylda yararlı elan tapılmadı (id, category, title və price lazımdır)');
      return;
    }
    const skipped = list.length - items.length;
    run(async () => {
      const n = await importListingsJson(items);
      return `${n} elan yükləndi${skipped ? `, ${skipped} yararsız sətir atıldı` : ''}`;
    });
  };

  return (
    <>
      <Panel title="Elanlar" hint={`${total} / ${totalCount()}`}>
        <div className="mb-3 flex flex-wrap gap-2">
          <label className="relative min-w-[200px] flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <span className="sr-only">Elanlarda axtar</span>
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Başlıq, brend, şəhər və ya id" className="field w-full pl-9" />
          </label>
          <select value={cat} onChange={(e) => setCat(e.target.value as DataCategoryId | 'all')} className="field" aria-label="Kateqoriya">
            <option value="all">Bütün kateqoriyalar</option>
            {DATA_CATEGORIES.map((id) => (
              <option key={id} value={id}>
                {getCategory(id)?.name}
              </option>
            ))}
          </select>
          <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="field" aria-label="Sıralama">
            {SORTS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">{selectedIds.length ? `Seçilmiş ${selectedIds.length} elan:` : `Süzgəcə uyğun ${total} elan:`}</span>
          <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => exportItems(exportCsv)} disabled={!total || bulkBusy}>
            <Download size={14} /> CSV
          </button>
          <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => exportItems(exportJson)} disabled={!total || bulkBusy}>
            <FileJson size={14} /> JSON
          </button>
          <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => fileRef.current?.click()} disabled={bulkBusy} title="JSON faylından elan əlavə et və ya yenilə (eyni id-li elan yenilənir)">
            <Upload size={14} /> JSON-dan yüklə
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) onImportFile(file);
            }}
          />
        </div>

        {selectedIds.length > 0 && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-sky2/30 bg-sky2/5 px-3 py-2.5 text-sm">
            <span className="mr-auto text-slate-200">
              <b className="num">{selectedIds.length}</b> elan seçildi
            </span>
            <label className="flex items-center gap-1.5">
              <span className="sr-only">Qiyməti faizlə dəyiş</span>
              <input value={percent} onChange={(e) => setPercent(e.target.value)} inputMode="decimal" placeholder="-10" className="field num w-20 !py-1.5" />
              <Percent size={14} className="text-slate-500" />
            </label>
            <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={bulkPrice} disabled={bulkBusy || dbEmpty || !percent.trim()}>
              Qiyməti dəyiş
            </button>
            {bulkConfirm ? (
              <>
                <span className="text-xs text-rose-300">{selectedIds.length} elan silinsin?</span>
                <button type="button" className="btn-ghost !border-rose-500/50 !py-1.5 text-xs !text-rose-300" onClick={bulkDelete} disabled={bulkBusy}>
                  {bulkBusy ? <Loader2 size={14} className="animate-spin" /> : 'Bəli, sil'}
                </button>
                <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => setBulkConfirm(false)}>
                  Xeyr
                </button>
              </>
            ) : (
              <button type="button" className="btn-ghost !py-1.5 text-xs hover:!text-rose-300" onClick={() => setBulkConfirm(true)} disabled={bulkBusy || dbEmpty}>
                <Trash2 size={14} /> Sil
              </button>
            )}
            <button type="button" className="rounded-lg p-1.5 text-slate-400 hover:text-white" onClick={() => setSelected(new Set())} aria-label="Seçimi təmizlə">
              <X size={16} />
            </button>
          </div>
        )}

        {rows.length === 0 && loading ? (
          <div className="grid place-items-center py-6 text-slate-400">
            <Loader2 className="animate-spin" />
          </div>
        ) : rows.length === 0 ? (
          <EmptyNote>Bu süzgəcə uyğun elan yoxdur.</EmptyNote>
        ) : (
          <>
            <label className="flex items-center gap-3 border-b border-line pb-2 text-xs text-slate-500">
              <input type="checkbox" checked={allVisibleSelected} onChange={toggleAll} className="h-4 w-4 accent-sky-400" />
              Görünənlərin hamısını seç
            </label>
            <ul className="divide-y divide-line">
              {rows.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <input type="checkbox" checked={selected.has(item.id)} onChange={() => toggle(item.id)} className="h-4 w-4 accent-sky-400" aria-label={`${item.title}: seç`} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-white">{item.title}</div>
                    <div className="truncate text-xs text-slate-500">
                      {getCategory(item.category)?.name}, {item.city || 'şəhər yoxdur'}
                      {item.rating > 0 && `, ${item.rating.toFixed(1)}★`}
                    </div>
                  </div>
                  <div className="num w-32 text-right text-sm text-slate-200">{fmtPrice(item)}</div>
                  {confirmId === item.id ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-rose-300">Silinsin?</span>
                      <button type="button" className="btn-ghost !border-rose-500/50 !py-1.5 text-xs !text-rose-300" disabled={busyId === item.id} onClick={() => remove(item)}>
                        {busyId === item.id ? <Loader2 size={14} className="animate-spin" /> : 'Bəli, sil'}
                      </button>
                      <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => setConfirmId(null)}>
                        Xeyr
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1">
                      <button type="button" className="rounded-lg p-2 text-slate-400 hover:bg-white/[0.05] hover:text-white" onClick={() => setEditing({ item, copy: false })} aria-label={`${item.title}: redaktə et`} title="Redaktə et">
                        <Pencil size={15} />
                      </button>
                      <button type="button" className="rounded-lg p-2 text-slate-400 hover:bg-white/[0.05] hover:text-white" onClick={() => setEditing({ item, copy: true })} aria-label={`${item.title}: surətini çıxar`} title="Surətini çıxar">
                        <Copy size={15} />
                      </button>
                      <button type="button" className="rounded-lg p-2 text-slate-400 hover:bg-rose-500/10 hover:text-rose-300" onClick={() => setConfirmId(item.id)} aria-label={`${item.title}: sil`} title="Sil">
                        <Trash2 size={15} />
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {total > rows.length && (
              <button type="button" className="btn-ghost mt-3 w-full justify-center" onClick={showMore} disabled={loading}>
                {loading && <Loader2 size={15} className="animate-spin" />}
                Daha {Math.min(STEP, total - rows.length)} elan göstər
              </button>
            )}
          </>
        )}
      </Panel>

      {editing && <ListingForm item={editing.item} copy={editing.copy} onClose={() => setEditing(null)} onSaved={onChanged} />}
    </>
  );
}

