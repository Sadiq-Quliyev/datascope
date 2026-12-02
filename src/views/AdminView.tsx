import { CalendarCheck, FileSpreadsheet, Loader2, Pencil, Plus, Search, ShieldAlert, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { ImportDialog } from '../components/ImportDialog';
import { EmptyNote, Panel } from '../components/Widgets';
import { DATA_CATEGORIES, ITEMS, getCategory, getItem } from '../data/mockData';
import { deleteListing, deleteReview, saveListing, snapshotPrices } from '../lib/api';
import { fmtPrice } from '../lib/format';
import { normalize } from '../lib/searchEngine';
import type { DataCategoryId, Item, Review } from '../types';

interface Props {
  isAdmin: boolean;
  live: boolean;
  dbEmpty: boolean;
  signedIn: boolean;
  reviews: Review[];
  dataVersion: number;
  onChanged: () => Promise<void>;
  onReviewDeleted: (id: string) => void;
  onSignIn: () => void;
  onToast: (text: string) => void;
}

/* ------------------------------------------------------------------ */
/* Form                                                                */
/* ------------------------------------------------------------------ */

interface Draft {
  category: DataCategoryId;
  title: string;
  subtitle: string;
  brand: string;
  price: string;
  city: string;
  deal: '' | 'rent' | 'sale';
  rooms: string;
  metric: string;
  rating: string;
  reviews: string;
  reliability: string;
  specs: string;
  tags: string;
  pros: string;
  cons: string;
  sourceUrl: string;
}

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

function toDraft(item: Item | null): Draft {
  return {
    category: item?.category ?? 'cars',
    title: item?.title ?? '',
    subtitle: item?.subtitle ?? '',
    brand: item?.brand ?? '',
    price: item ? String(item.price) : '',
    city: item?.city ?? 'Bakı',
    deal: item?.deal ?? '',
    rooms: item?.rooms ? String(item.rooms) : '',
    metric: item && item.metric ? String(item.metric) : '',
    rating: item && item.rating ? String(item.rating) : '',
    reviews: item && item.reviews ? String(item.reviews) : '',
    reliability: item && item.reliability ? String(item.reliability) : '',
    specs: item ? item.specs.map((s) => `${s.label}: ${s.value}`).join('\n') : '',
    tags: item ? item.tags.join(', ') : '',
    pros: item ? item.pros.join('\n') : '',
    cons: item ? item.cons.join('\n') : '',
    sourceUrl: item?.sourceUrl ?? '',
  };
}

function slug(text: string): string {
  return normalize(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'elan';
}

/** Formdakı məlumatı yoxlayır; xəta varsa mətnini qaytarır. */
function validate(d: Draft): string | null {
  if (d.title.trim().length < 3) return 'Başlıq ən azı 3 simvol olmalıdır.';
  const price = Number(d.price.replace(',', '.'));
  if (!Number.isFinite(price) || price <= 0) return 'Qiyməti müsbət rəqəm kimi yazın.';
  if (d.rating && !(Number(d.rating) >= 0 && Number(d.rating) <= 5)) return 'Reytinq 0 ilə 5 arasında olmalıdır.';
  if (d.reliability && !(Number(d.reliability) >= 0 && Number(d.reliability) <= 100)) return 'Etibarlılıq balı 0 ilə 100 arasında olmalıdır.';
  if (d.category === 'realestate' && !d.deal) return 'Əmlak üçün elan növünü seçin: kirayə və ya satılır.';
  if (d.sourceUrl.trim() && !/^https?:\/\//i.test(d.sourceUrl.trim())) return 'Mənbə linki https:// ilə başlamalıdır.';
  const badSpec = lines(d.specs).find((l) => !l.includes(':'));
  if (badSpec) return `Xüsusiyyət sətri “Ad: dəyər” formasında olmalıdır: “${badSpec}”.`;
  return null;
}

function fromDraft(d: Draft, existing: Item | null): Item {
  const n = (s: string) => (s.trim() ? Number(s.replace(',', '.')) : 0);
  const deal = d.category === 'realestate' && d.deal ? d.deal : undefined;
  return {
    id: existing?.id ?? `${d.category}-${slug(d.title)}-${Math.random().toString(36).slice(2, 7)}`,
    category: d.category,
    title: d.title.trim(),
    subtitle: d.subtitle.trim(),
    brand: d.brand.trim(),
    price: n(d.price),
    priceUnit: deal === 'rent' ? '/ay' : getCategory(d.category)?.priceUnit,
    city: d.city.trim(),
    rating: n(d.rating),
    reviews: Math.round(n(d.reviews)),
    reliability: Math.round(n(d.reliability)),
    metric: n(d.metric),
    specs: lines(d.specs).map((l) => {
      const i = l.indexOf(':');
      return { label: l.slice(0, i).trim(), value: l.slice(i + 1).trim() };
    }),
    tags: d.tags.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean),
    sentiment: existing?.sentiment ?? { positive: 0, neutral: 0, negative: 0 },
    pros: lines(d.pros),
    cons: lines(d.cons),
    hue: existing?.hue ?? Math.floor(Math.random() * 360),
    deal,
    rooms: d.category === 'realestate' && d.rooms ? Number(d.rooms) : undefined,
    sourceUrl: d.sourceUrl.trim() || undefined,
  };
}

function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
  return (
    <label className={`grid gap-1.5 text-xs text-slate-400 ${wide ? 'sm:col-span-2' : ''}`}>
      <span>
        {label}
        {hint && <span className="ml-1 text-slate-600">({hint})</span>}
      </span>
      {children}
    </label>
  );
}

function ListingForm({ item, onClose, onSaved }: { item: Item | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const [d, setD] = useState<Draft>(() => toDraft(item));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const meta = getCategory(d.category);
  const set = (key: keyof Draft) => (e: { target: { value: string } }) => setD((x) => ({ ...x, [key]: e.target.value }));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const problem = validate(d);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await saveListing(fromDraft(d, item), !item);
      await onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saxlamaq alınmadı.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3 sm:p-6">
      <form
        onSubmit={submit}
        noValidate
        role="dialog"
        aria-modal="true"
        aria-labelledby="listing-form-title"
        className="card scroll-thin flex max-h-[92dvh] w-full max-w-2xl animate-rise flex-col overflow-hidden shadow-2xl"
      >
        <header className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 id="listing-form-title" className="text-base font-semibold text-white">
            {item ? 'Elanı redaktə et' : 'Yeni elan'}
          </h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Bağla" className="rounded-lg p-1.5 text-slate-400 hover:text-white">
            <X size={18} />
          </button>
        </header>

        <div className="scroll-thin grid flex-1 gap-4 overflow-y-auto px-5 py-5 sm:grid-cols-2">
          <Field label="Kateqoriya">
            <select value={d.category} onChange={set('category')} className="field" disabled={Boolean(item)}>
              {DATA_CATEGORIES.map((id) => (
                <option key={id} value={id}>
                  {getCategory(id)?.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Şəhər">
            <input value={d.city} onChange={set('city')} className="field" />
          </Field>
          <Field label="Başlıq" wide>
            <input value={d.title} onChange={set('title')} required className="field" placeholder="məs. Toyota Corolla" />
          </Field>
          <Field label="Qısa təsvir" hint="kartda başlığın altında" wide>
            <input value={d.subtitle} onChange={set('subtitle')} className="field" placeholder="məs. 2019 · 1.6 L benzin · 64 000 km" />
          </Field>
          <Field label={d.category === 'realestate' ? 'Rayon' : 'Brend'}>
            <input value={d.brand} onChange={set('brand')} className="field" />
          </Field>
          <Field label={`${meta?.priceLabel ?? 'Qiymət'} (AZN${meta?.priceUnit ?? ''})`} hint={d.deal === 'rent' ? 'aylıq' : undefined}>
            <input value={d.price} onChange={set('price')} inputMode="decimal" required className="field num" />
          </Field>
          {d.category === 'realestate' && (
            <>
              <Field label="Elan növü">
                <select value={d.deal} onChange={set('deal')} className="field">
                  <option value="">Seçin</option>
                  <option value="rent">Kirayə</option>
                  <option value="sale">Satılır</option>
                </select>
              </Field>
              <Field label="Otaq sayı">
                <input value={d.rooms} onChange={set('rooms')} inputMode="numeric" className="field num" />
              </Field>
            </>
          )}
          <Field label={meta ? meta.metricLabel : 'Göstərici'} hint={meta?.metricUnit || undefined}>
            <input value={d.metric} onChange={set('metric')} inputMode="decimal" className="field num" />
          </Field>
          <Field label="AI etibarlılıq balı" hint="0–100, bilinmirsə boş">
            <input value={d.reliability} onChange={set('reliability')} inputMode="numeric" className="field num" />
          </Field>
          <Field label="Reytinq" hint="0–5, bilinmirsə boş">
            <input value={d.rating} onChange={set('rating')} inputMode="decimal" className="field num" />
          </Field>
          <Field label="Rəy sayı" hint="mənbədəki">
            <input value={d.reviews} onChange={set('reviews')} inputMode="numeric" className="field num" />
          </Field>
          <Field label="Xüsusiyyətlər" hint="hər sətirdə “Ad: dəyər”" wide>
            <textarea value={d.specs} onChange={set('specs')} rows={3} className="field" placeholder={'Mühərrik: 1.6 L benzin\nSürətlər qutusu: Avtomat'} />
          </Field>
          <Field label="Açar sözlər" hint="vergüllə; axtarışda istifadə olunur" wide>
            <input value={d.tags} onChange={set('tags')} className="field" placeholder="sedan, avtomat, qənaətcil" />
          </Field>
          <Field label="Üstünlüklər" hint="hər sətirdə biri">
            <textarea value={d.pros} onChange={set('pros')} rows={3} className="field" />
          </Field>
          <Field label="Çatışmazlıqlar" hint="hər sətirdə biri">
            <textarea value={d.cons} onChange={set('cons')} rows={3} className="field" />
          </Field>
          <Field label="Mənbə linki" hint="məlumat haradan götürülüb" wide>
            <input value={d.sourceUrl} onChange={set('sourceUrl')} className="field" placeholder="https://..." inputMode="url" />
          </Field>
        </div>

        <footer className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-4">
          {error && (
            <p role="alert" className="w-full text-sm text-rose-300">
              {error}
            </p>
          )}
          <button type="submit" className="btn-primary" disabled={busy}>
            {busy && <Loader2 size={16} className="animate-spin" />}
            {item ? 'Dəyişiklikləri saxla' : 'Elanı əlavə et'}
          </button>
          <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>
            Ləğv et
          </button>
        </footer>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Panel                                                               */
/* ------------------------------------------------------------------ */

export function AdminView({ isAdmin, live, dbEmpty, signedIn, reviews, dataVersion, onChanged, onReviewDeleted, onSignIn, onToast }: Props) {
  const [filter, setFilter] = useState('');
  const [cat, setCat] = useState<DataCategoryId | 'all'>('all');
  const [editing, setEditing] = useState<Item | null | 'new'>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [snapBusy, setSnapBusy] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const rows = useMemo(() => {
    const q = normalize(filter);
    return ITEMS.filter((i) => (cat === 'all' || i.category === cat) && (!q || normalize(`${i.title} ${i.brand} ${i.city}`).includes(q))).sort((a, b) =>
      a.title.localeCompare(b.title, 'az'),
    );
    // dataVersion asılılıqdadır: canlı bazadan yeni siyahı gələndə cədvəl yenilənir
  }, [filter, cat, dataVersion]);

  if (!isAdmin) {
    return (
      <div className="card mx-auto grid max-w-lg place-items-center gap-3 px-6 py-12 text-center">
        <ShieldAlert size={34} className="text-rate" />
        <h1 className="text-lg font-semibold text-white">Admin paneli</h1>
        {!live ? (
          <p className="text-sm text-slate-400">Admin paneli yalnız canlı baza qoşulanda işləyir. README-dəki “Əsl versiya” addımlarına baxın.</p>
        ) : !signedIn ? (
          <>
            <p className="text-sm text-slate-400">Bu bölmə yalnız adminlər üçündür. Admin hesabı ilə daxil olun.</p>
            <button type="button" className="btn-primary" onClick={onSignIn}>
              Daxil ol
            </button>
          </>
        ) : (
          <p className="text-sm text-slate-400">
            Hesabınız admin deyil. Supabase-də <code>upgrade-v2.sql</code> faylının sonundakı əmrlə e-poçtunuzu admin siyahısına əlavə edin, sonra səhifəni yeniləyin.
          </p>
        )}
      </div>
    );
  }

  const remove = async (item: Item) => {
    setBusyId(item.id);
    try {
      await deleteListing(item.id);
      await onChanged();
      onToast(`“${item.title}” silindi`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Silmək alınmadı');
    } finally {
      setBusyId(null);
      setConfirmId(null);
    }
  };

  const snapshot = async () => {
    setSnapBusy(true);
    try {
      const n = await snapshotPrices();
      onToast(`${n} elanın bugünkü qiyməti qeyd olundu`);
      await onChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Qeyd etmək alınmadı');
    } finally {
      setSnapBusy(false);
    }
  };

  const removeReview = async (r: Review) => {
    try {
      await deleteReview(r.id);
      onReviewDeleted(r.id);
      onToast('Rəy silindi');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Silmək alınmadı');
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-xl font-bold text-white">Admin paneli</h1>
          <p className="mt-1 text-sm text-slate-400">Elanları əlavə edin, dəyişin və silin. Dəyişiklik dərhal saytda görünür.</p>
        </div>
        <button type="button" className="btn-ghost" onClick={snapshot} disabled={snapBusy} title="Trendlər səhifəsi bu qeydlərdən qurulur">
          {snapBusy ? <Loader2 size={16} className="animate-spin" /> : <CalendarCheck size={16} className="text-good" />}
          Bugünkü qiymətləri qeyd et
        </button>
        <button type="button" className="btn-ghost" onClick={() => setImportOpen(true)}>
          <FileSpreadsheet size={16} className="text-sky2" /> Cədvəldən yüklə
        </button>
        <button type="button" className="btn-primary" onClick={() => setEditing('new')}>
          <Plus size={16} /> Yeni elan
        </button>
      </header>

      {dbEmpty && (
        <p className="rounded-xl border border-rate/40 bg-rate/10 px-4 py-3 text-sm text-amber-100">
          Bazada hələ elan yoxdur, aşağıdakılar nümunə məlumatdır və onları burada dəyişmək bazaya təsir etmir. “Yeni elan” ilə əlavə edin və ya <code>seed.sql</code> faylını işə salın.
        </p>
      )}

      <Panel title="Elanlar" hint={`${rows.length} / ${ITEMS.length}`}>
        <div className="mb-4 flex flex-wrap gap-2">
          <label className="relative min-w-[200px] flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <span className="sr-only">Elanlarda axtar</span>
            <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Başlıq, brend və ya şəhər" className="field w-full pl-9" />
          </label>
          <select value={cat} onChange={(e) => setCat(e.target.value as DataCategoryId | 'all')} className="field" aria-label="Kateqoriya">
            <option value="all">Bütün kateqoriyalar</option>
            {DATA_CATEGORIES.map((id) => (
              <option key={id} value={id}>
                {getCategory(id)?.name}
              </option>
            ))}
          </select>
        </div>

        {rows.length === 0 ? (
          <EmptyNote>Bu süzgəcə uyğun elan yoxdur.</EmptyNote>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-white">{item.title}</div>
                  <div className="truncate text-xs text-slate-500">
                    {getCategory(item.category)?.name}, {item.city || 'şəhər yoxdur'}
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
                    <button type="button" className="rounded-lg p-2 text-slate-400 hover:bg-white/[0.05] hover:text-white" onClick={() => setEditing(item)} aria-label={`${item.title}: redaktə et`}>
                      <Pencil size={15} />
                    </button>
                    <button type="button" className="rounded-lg p-2 text-slate-400 hover:bg-rose-500/10 hover:text-rose-300" onClick={() => setConfirmId(item.id)} aria-label={`${item.title}: sil`}>
                      <Trash2 size={15} />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="İstifadəçi rəyləri" hint={`${reviews.length} rəy`}>
        {reviews.length === 0 ? (
          <EmptyNote>Saytda hələ rəy yazılmayıb.</EmptyNote>
        ) : (
          <ul className="divide-y divide-line">
            {reviews.slice(0, 50).map((r) => (
              <li key={r.id} className="flex items-start gap-3 py-3">
                <div className="min-w-0 flex-1 text-sm">
                  <div className="text-slate-200">
                    <span className="font-medium text-white">{r.author}</span>, {getItem(r.itemId)?.title ?? 'silinmiş elan'}, {r.rating}/5
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-400">{r.text}</p>
                </div>
                <button type="button" className="rounded-lg p-2 text-slate-400 hover:bg-rose-500/10 hover:text-rose-300" onClick={() => removeReview(r)} aria-label="Rəyi sil">
                  <Trash2 size={15} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {importOpen && <ImportDialog onClose={() => setImportOpen(false)} onImported={onChanged} onToast={onToast} />}
      {editing && <ListingForm item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={onChanged} />}
    </div>
  );
}
