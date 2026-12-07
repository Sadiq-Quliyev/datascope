import { ImagePlus, Loader2, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { DATA_CATEGORIES, getCategory } from '../../data/mockData';
import { saveListing, uploadListingImage } from '../../lib/api';
import { normalize } from '../../lib/searchEngine';
import type { DataCategoryId, Item } from '../../types';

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
  image: string;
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
    image: item?.image ?? '',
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
  if (d.image.trim() && !/^https?:\/\//i.test(d.image.trim())) return 'Şəkil linki https:// ilə başlamalıdır.';
  const badSpec = lines(d.specs).find((l) => !l.includes(':'));
  if (badSpec) return `Xüsusiyyət sətri “Ad: dəyər” formasında olmalıdır: “${badSpec}”.`;
  return null;
}

function fromDraft(d: Draft, existing: Item | null, isNew: boolean): Item {
  const n = (s: string) => (s.trim() ? Number(s.replace(',', '.')) : 0);
  const deal = d.category === 'realestate' && d.deal ? d.deal : undefined;
  return {
    id: !isNew && existing ? existing.id : `${d.category}-${slug(d.title)}-${Math.random().toString(36).slice(2, 7)}`,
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
    // Şəkil silinibsə boş mətn göndərilir ki, bazada da silinsin
    image: d.image.trim() || (existing?.image ? '' : undefined),
  };
}

/**
 * Şəkil: fayl seçmək / sürüşdürüb atmaq (Supabase Storage-ə yüklənir) və ya link yapışdırmaq.
 * userId verilsə, şəkil istifadəçinin öz qovluğuna yüklənir (adi istifadəçinin elan formu).
 */
export function ImageField({ value, onChange, userId }: { value: string; onChange: (url: string) => void; userId?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [broken, setBroken] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await uploadListingImage(file, userId));
      setBroken(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Şəkil yüklənmədi.');
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div className="grid gap-2 text-xs text-slate-400 sm:col-span-2">
      <span>
        Şəkil <span className="ml-1 text-slate-600">(istəyə görə; yoxdursa kateqoriya rəsmi göstərilir)</span>
      </span>
      <div className="flex flex-wrap items-stretch gap-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            upload(e.dataTransfer.files[0]);
          }}
          className={`relative grid h-28 w-44 shrink-0 place-items-center overflow-hidden rounded-xl border border-dashed transition ${
            over ? 'border-sky2 bg-sky2/10' : 'border-line'
          }`}
        >
          {busy ? (
            <Loader2 className="animate-spin text-sky2" />
          ) : value && !broken ? (
            <img src={value} alt="Önizləmə" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="h-full w-full object-cover" />
          ) : (
            <button type="button" onClick={() => fileRef.current?.click()} className="grid h-full w-full place-items-center gap-1 p-2 text-center text-slate-500 hover:text-sky2">
              <ImagePlus size={22} />
              <span>{value && broken ? 'Şəkil açılmır' : 'Seçin və ya bura atın'}</span>
            </button>
          )}
        </div>
        <div className="grid min-w-[200px] flex-1 content-start gap-2">
          <div className="flex gap-2">
            <button type="button" className="btn-ghost !py-1.5 text-xs" disabled={busy} onClick={() => fileRef.current?.click()}>
              <ImagePlus size={14} /> {value ? 'Dəyiş' : 'Kompüterdən seç'}
            </button>
            {value && (
              <button
                type="button"
                className="btn-ghost !py-1.5 text-xs hover:!text-rose-300"
                disabled={busy}
                onClick={() => {
                  onChange('');
                  setBroken(false);
                }}
              >
                <Trash2 size={14} /> Sil
              </button>
            )}
          </div>
          <input
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
              setBroken(false);
            }}
            className="field !py-1.5 text-xs"
            placeholder="və ya şəklin linkini yapışdırın: https://..."
            inputMode="url"
            aria-label="Şəkil linki"
          />
          {error && (
            <p role="alert" className="text-rose-300">
              {error}
            </p>
          )}
          <p className="text-slate-600">JPG, PNG və ya WEBP, 10 MB-a qədər. Böyük şəkillər avtomatik kiçildilir.</p>
        </div>
      </div>
      <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
    </div>
  );
}

export function Field({ label, hint, children, wide }: { label: string; hint?: string; children: ReactNode; wide?: boolean }) {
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

/** item = null: yeni elan; copy = true: mövcud elanın surəti yeni elan kimi əlavə olunur. */
export function ListingForm({ item, copy = false, onClose, onSaved }: { item: Item | null; copy?: boolean; onClose: () => void; onSaved: () => Promise<void> }) {
  const isNew = !item || copy;
  const [d, setD] = useState<Draft>(() => {
    const draft = toDraft(item);
    return copy ? { ...draft, title: `${draft.title} (surət)` } : draft;
  });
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
      await saveListing(fromDraft(d, item, isNew), isNew);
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
            {copy ? 'Elanın surəti' : item ? 'Elanı redaktə et' : 'Yeni elan'}
          </h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Bağla" className="rounded-lg p-1.5 text-slate-400 hover:text-white">
            <X size={18} />
          </button>
        </header>

        <div className="scroll-thin grid flex-1 gap-4 overflow-y-auto px-5 py-5 sm:grid-cols-2">
          <Field label="Kateqoriya">
            <select value={d.category} onChange={set('category')} className="field" disabled={!isNew}>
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
          <ImageField value={d.image} onChange={(image) => setD((x) => ({ ...x, image }))} />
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
            {isNew ? 'Elanı əlavə et' : 'Dəyişiklikləri saxla'}
          </button>
          <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>
            Ləğv et
          </button>
        </footer>
      </form>
    </div>
  );
}
