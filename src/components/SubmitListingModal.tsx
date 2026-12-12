import { CheckCircle2, Clock, Loader2, Megaphone, RotateCcw, Trash2, X, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { DATA_CATEGORIES, getCategory } from '../data/mockData';
import { deleteListing, fetchMyListings, resubmitListing, submitListing } from '../lib/api';
import { fmtPrice } from '../lib/format';
import { normalize } from '../lib/searchEngine';
import type { DataCategoryId, Item, ListingStatus, SessionUser } from '../types';
import { Field, ImageField } from '../views/admin/ListingForm';
import { ItemArt } from './ItemArt';

interface Draft {
  category: DataCategoryId;
  title: string;
  subtitle: string;
  brand: string;
  price: string;
  city: string;
  deal: '' | 'rent' | 'sale';
  rooms: string;
  specs: string;
  contact: string;
  image: string;
}

const EMPTY: Draft = { category: 'cars', title: '', subtitle: '', brand: '', price: '', city: 'Bakı', deal: '', rooms: '', specs: '', contact: '', image: '' };

const lines = (s: string) => s.split('\n').map((x) => x.trim()).filter(Boolean);

function slug(text: string): string {
  return normalize(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'elan';
}

function validate(d: Draft): string | null {
  if (d.title.trim().length < 3) return 'Başlıq ən azı 3 simvol olmalıdır.';
  if (d.title.trim().length > 120) return 'Başlıq 120 simvoldan uzun olmamalıdır.';
  const price = Number(d.price.replace(/\s/g, '').replace(',', '.'));
  if (!Number.isFinite(price) || price <= 0) return 'Qiyməti müsbət rəqəm kimi yazın (AZN).';
  if (d.category === 'realestate' && !d.deal) return 'Əmlak üçün elan növünü seçin: kirayə və ya satılır.';
  if (!d.city.trim()) return 'Şəhəri yazın.';
  const contact = d.contact.trim();
  if (contact.length < 5) return 'Əlaqə üçün telefon nömrəsi və ya e-poçt yazın, alıcılar sizinlə belə əlaqə saxlayacaq.';
  if (contact.length > 80) return 'Əlaqə məlumatı 80 simvoldan uzun olmamalıdır.';
  if (d.image.trim() && !/^https?:\/\//i.test(d.image.trim())) return 'Şəkil linki https:// ilə başlamalıdır.';
  const badSpec = lines(d.specs).find((l) => !l.includes(':'));
  if (badSpec) return `Xüsusiyyət sətri “Ad: dəyər” formasında olmalıdır: “${badSpec}”.`;
  return null;
}

function toItem(d: Draft): Item {
  const deal = d.category === 'realestate' && d.deal ? d.deal : undefined;
  return {
    id: `user-${d.category}-${slug(d.title)}-${Math.random().toString(36).slice(2, 8)}`,
    category: d.category,
    title: d.title.trim(),
    subtitle: d.subtitle.trim(),
    brand: d.brand.trim(),
    price: Number(d.price.replace(/\s/g, '').replace(',', '.')),
    priceUnit: deal === 'rent' ? '/ay' : getCategory(d.category)?.priceUnit,
    city: d.city.trim(),
    // İstifadəçi elanında mənbə reytinqi və AI balı yoxdur: 0 = "məlum deyil"
    rating: 0,
    reviews: 0,
    reliability: 0,
    metric: 0,
    specs: lines(d.specs).map((l) => {
      const i = l.indexOf(':');
      return { label: l.slice(0, i).trim(), value: l.slice(i + 1).trim() };
    }),
    tags: ['istifadəçi elanı'],
    sentiment: { positive: 0, neutral: 0, negative: 0 },
    pros: [],
    cons: [],
    hue: Math.floor(Math.random() * 360),
    deal,
    rooms: deal && d.rooms ? Number(d.rooms) || undefined : undefined,
    image: d.image.trim() || undefined,
    contact: d.contact.trim(),
  };
}

/** Mövcud elanı forma sahələrinə çevirir (rədd edilmiş elanı düzəltmək üçün). */
function fromItem(item: Item): Draft {
  return {
    category: item.category as DataCategoryId,
    title: item.title,
    subtitle: item.subtitle ?? '',
    brand: item.brand ?? '',
    price: String(item.price),
    city: item.city,
    deal: item.deal ?? '',
    rooms: item.rooms ? String(item.rooms) : '',
    specs: item.specs.map((s) => `${s.label}: ${s.value}`).join('\n'),
    contact: item.contact ?? '',
    image: item.image ?? '',
  };
}

const STATUS: Record<ListingStatus, { label: string; className: string; icon: typeof Clock }> = {
  pending: { label: 'Yoxlamada', className: 'text-amber-300 border-amber-300/40 bg-amber-300/10', icon: Clock },
  approved: { label: 'Saytda görünür', className: 'text-good border-good/40 bg-good/10', icon: CheckCircle2 },
  rejected: { label: 'Rədd edilib', className: 'text-rose-300 border-rose-300/40 bg-rose-300/10', icon: XCircle },
};

export function StatusBadge({ status }: { status: ListingStatus }) {
  const s = STATUS[status];
  const Icon = s.icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${s.className}`}>
      <Icon size={12} /> {s.label}
    </span>
  );
}

function MyListings({
  user,
  version,
  onToast,
  onChanged,
  onEdit,
}: {
  user: SessionUser;
  version: number;
  onToast: (t: string) => void;
  onChanged: () => Promise<void>;
  onEdit: (item: Item) => void;
}) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    fetchMyListings(user.id)
      .then(setItems)
      .catch((err) => setError(err instanceof Error ? err.message : 'Elanları yükləmək alınmadı'));
  }, [user.id]);

  useEffect(load, [load, version]);

  const remove = async (item: Item) => {
    setBusyId(item.id);
    try {
      await deleteListing(item.id);
      setItems((list) => (list ?? []).filter((i) => i.id !== item.id));
      onToast(`“${item.title}” silindi`);
      if (item.status === 'approved') await onChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Silmək alınmadı');
    } finally {
      setBusyId(null);
      setConfirmId(null);
    }
  };

  if (error) return <p className="px-5 py-8 text-center text-sm text-rose-300">{error}</p>;
  if (!items)
    return (
      <div className="grid place-items-center px-5 py-12">
        <Loader2 className="animate-spin text-sky2" />
      </div>
    );
  if (!items.length) return <p className="px-5 py-12 text-center text-sm text-slate-400">Hələ elan yerləşdirməmisiniz.</p>;

  return (
    <ul className="divide-y divide-line">
      {items.map((item) => (
        <li key={item.id} className="flex items-center gap-3 px-5 py-3">
          <ItemArt item={item} className="h-14 w-20 shrink-0 overflow-hidden rounded-lg" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">{item.title}</p>
            <p className="num text-xs text-slate-400">
              {fmtPrice(item)} · {getCategory(item.category)?.name} · {item.city}
            </p>
            {item.status && (
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <StatusBadge status={item.status} />
                {item.status === 'rejected' && (
                  <button type="button" className="inline-flex items-center gap-1 text-[11px] text-sky2 hover:text-white" onClick={() => onEdit(item)}>
                    <RotateCcw size={12} /> Düzəlt və yenidən göndər
                  </button>
                )}
              </div>
            )}
          </div>
          {confirmId === item.id ? (
            <div className="flex shrink-0 gap-1">
              <button type="button" className="btn-ghost !py-1 text-xs !text-rose-300" disabled={busyId === item.id} onClick={() => remove(item)}>
                {busyId === item.id ? <Loader2 size={14} className="animate-spin" /> : 'Bəli, sil'}
              </button>
              <button type="button" className="btn-ghost !py-1 text-xs" onClick={() => setConfirmId(null)}>
                Xeyr
              </button>
            </div>
          ) : (
            <button type="button" className="shrink-0 rounded-lg p-2 text-slate-400 hover:text-rose-300" aria-label="Elanı sil" onClick={() => setConfirmId(item.id)}>
              <Trash2 size={16} />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** İstifadəçinin elan yerləşdirməsi və öz elanlarına baxması. */
export function SubmitListingModal({
  user,
  onClose,
  onToast,
  onChanged,
}: {
  user: SessionUser;
  onClose: () => void;
  onToast: (text: string) => void;
  onChanged: () => Promise<void>;
}) {
  const [tab, setTab] = useState<'new' | 'mine'>('new');
  const [d, setD] = useState<Draft>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  // Düzəldilən rədd edilmiş elan; null olanda forma yeni elan üçündür
  const [editing, setEditing] = useState<Item | null>(null);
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
      if (editing) {
        await resubmitListing(editing.id, { ...toItem(d), id: editing.id, hue: editing.hue }, user.id);
        onToast('Elanınız yenidən yoxlamaya göndərildi. Admin yoxlayandan sonra saytda görünəcək.');
        setEditing(null);
      } else {
        await submitListing(toItem(d), user.id);
        onToast('Elanınız göndərildi. Admin yoxlayandan sonra saytda görünəcək.');
      }
      setD({ ...EMPTY, category: d.category, city: d.city, contact: d.contact });
      setVersion((v) => v + 1);
      setTab('mine');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Göndərmək alınmadı.');
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (item: Item) => {
    setEditing(item);
    setD(fromItem(item));
    setError(null);
    setTab('new');
  };

  const cancelEdit = () => {
    setEditing(null);
    setD(EMPTY);
    setError(null);
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3 sm:p-6">
      <div role="dialog" aria-modal="true" aria-labelledby="submit-listing-title" className="card flex max-h-[92dvh] w-full max-w-2xl animate-rise flex-col overflow-hidden shadow-2xl">
        <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
          <h2 id="submit-listing-title" className="flex items-center gap-2 text-base font-semibold text-white">
            <Megaphone size={18} className="text-sky2" /> Elan yerləşdir
          </h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Bağla" className="rounded-lg p-1.5 text-slate-400 hover:text-white">
            <X size={18} />
          </button>
        </header>

        <nav className="flex gap-1 border-b border-line px-5 py-2" role="tablist">
          {(
            [
              ['new', editing ? 'Elanı düzəlt' : 'Yeni elan'],
              ['mine', 'Mənim elanlarım'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={`rounded-lg px-3 py-1.5 text-sm transition ${tab === id ? 'bg-sky2/15 text-white' : 'text-slate-400 hover:text-white'}`}
            >
              {label}
            </button>
          ))}
        </nav>

        {tab === 'mine' ? (
          <div className="scroll-thin flex-1 overflow-y-auto">
            <MyListings user={user} version={version} onToast={onToast} onChanged={onChanged} onEdit={startEdit} />
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="flex min-h-0 flex-1 flex-col">
            <div className="scroll-thin grid flex-1 gap-4 overflow-y-auto px-5 py-5 sm:grid-cols-2">
              {editing && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-300/40 bg-rose-300/10 px-3 py-2 text-xs leading-relaxed text-rose-100 sm:col-span-2">
                  <span>
                    Rədd edilmiş “{editing.title}” elanını düzəldirsiniz. Göndərəndən sonra elan yenidən yoxlamaya düşəcək.
                  </span>
                  <button type="button" className="text-slate-300 underline hover:text-white" onClick={cancelEdit} disabled={busy}>
                    Yeni elana keç
                  </button>
                </div>
              )}
              <p className="rounded-xl border border-line bg-white/[0.02] px-3 py-2 text-xs leading-relaxed text-slate-400 sm:col-span-2">
                Elanınız əvvəlcə admin tərəfindən yoxlanılır, təsdiqlənəndən sonra saytda hamıya görünür. Yalnız öz malınız və ya xidmətiniz haqqında, düzgün məlumatla
                elan yerləşdirin.
              </p>
              <Field label="Kateqoriya">
                <select value={d.category} onChange={set('category')} className="field">
                  {DATA_CATEGORIES.map((id) => (
                    <option key={id} value={id}>
                      {getCategory(id)?.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Şəhər">
                <input value={d.city} onChange={set('city')} className="field" maxLength={60} />
              </Field>
              <Field label="Başlıq" wide>
                <input value={d.title} onChange={set('title')} required maxLength={120} className="field" placeholder="məs. Toyota Corolla, 2019" />
              </Field>
              <Field label="Qısa təsvir" hint="istəyə görə" wide>
                <input value={d.subtitle} onChange={set('subtitle')} maxLength={200} className="field" placeholder="məs. 1.6 L benzin · 64 000 km · avtomat" />
              </Field>
              <Field label={d.category === 'realestate' ? 'Rayon' : 'Brend'} hint="istəyə görə">
                <input value={d.brand} onChange={set('brand')} maxLength={60} className="field" />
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
              <Field label="Əlaqə" hint="telefon və ya e-poçt; elanda görünəcək" wide>
                <input value={d.contact} onChange={set('contact')} required maxLength={80} className="field" placeholder="məs. +994 50 123 45 67" inputMode="tel" />
              </Field>
              <Field label="Xüsusiyyətlər" hint="istəyə görə; hər sətirdə “Ad: dəyər”" wide>
                <textarea value={d.specs} onChange={set('specs')} rows={3} className="field" placeholder={'Vəziyyət: yaxşı\nRəng: ağ'} />
              </Field>
              <ImageField value={d.image} onChange={(image) => setD((x) => ({ ...x, image }))} userId={user.id} />
            </div>

            <footer className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-4">
              {error && (
                <p role="alert" className="w-full text-sm text-rose-300">
                  {error}
                </p>
              )}
              <button type="submit" className="btn-primary" disabled={busy}>
                {busy && <Loader2 size={16} className="animate-spin" />}
                {editing ? 'Yenidən yoxlamaya göndər' : 'Yoxlamaya göndər'}
              </button>
              <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>
                Ləğv et
              </button>
            </footer>
          </form>
        )}
      </div>
    </div>
  );
}
