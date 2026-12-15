import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getCategory } from '../data/mockData';
import { importListings } from '../lib/api';
import { rowsFromCsv } from '../lib/csvImport';
import type { ImportResult } from '../lib/csvImport';
import { fmtPrice } from '../lib/format';

interface Props {
  onClose: () => void;
  onImported: () => Promise<void>;
  onToast: (text: string) => void;
}

const MAX_BYTES = 5 * 1024 * 1024;

export function ImportDialog({ onClose, onImported, onToast }: Props) {
  const [dragOver, setDragOver] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const pick = async (file: File | undefined) => {
    setResult(null);
    setReadError(null);
    setSaveError(null);
    if (!file) return;
    setFileName(file.name);
    if (/\.xlsx?$/i.test(file.name)) {
      setReadError('Excel faylını birbaşa yükləmək olmur. Excel-də “Fayl → Fərqli saxla” seçin və növ kimi “CSV UTF-8” götürün.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setReadError('Fayl 5 MB-dan böyükdür. Onu bir neçə hissəyə bölün.');
      return;
    }
    try {
      const text = await file.text();
      if (text.includes('\uFFFD')) {
        setReadError('Fayldakı hərflər düzgün oxunmadı (ə, ş, ğ kimi). Excel-də “Fərqli saxla” seçib növ kimi “CSV UTF-8” götürün və yenidən yükləyin.');
        return;
      }
      setResult(rowsFromCsv(text));
    } catch {
      setReadError('Faylı oxumaq alınmadı. CSV formatında olduğuna əmin olun.');
    }
  };

  const save = async () => {
    if (!result?.rows.length) return;
    setBusy(true);
    setSaveError(null);
    setProgress(0);
    try {
      const n = await importListings(result.rows, setProgress);
      await onImported();
      onToast(`${n} elan bazaya yazıldı`);
      onClose();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Yükləmək alınmadı.');
    } finally {
      setBusy(false);
    }
  };

  const valid = result?.rows ?? [];
  const problems = result?.problems ?? [];

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3 sm:p-6">
      <div role="dialog" aria-modal="true" aria-labelledby="import-title" className="card flex max-h-[92dvh] w-full max-w-2xl animate-rise flex-col overflow-hidden shadow-2xl">
        <header className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 id="import-title" className="text-base font-semibold text-white">
            Cədvəldən elan yüklə
          </h2>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Bağla" className="rounded-lg p-1.5 text-slate-400 hover:text-white">
            <X size={18} />
          </button>
        </header>

        <div className="scroll-thin grid flex-1 gap-5 overflow-y-auto px-5 py-5 text-sm">
          <ol className="grid gap-2 text-slate-300">
            <li>
              1. Şablonu endirin və Excel və ya Google Sheets-də açın.{' '}
              <a href="/elan-sablonu.csv" download className="inline-flex items-center gap-1 text-sky2 hover:underline">
                <Download size={14} /> elan-sablonu.csv
              </a>
            </li>
            <li>2. Hər sətrə bir elan yazın. “NÜMUNƏ” ilə başlayan sətirlər yüklənmir, onları saxlaya və ya silə bilərsiniz.</li>
            <li>3. Faylı CSV kimi saxlayın: Excel-də “Fərqli saxla → CSV UTF-8”, Google Sheets-də “Fayl → Endir → CSV”. Sonra burada seçin, yükləməzdən əvvəl nəticəni görəcəksiniz.</li>
          </ol>

          <details className="rounded-xl border border-line px-4 py-3 text-xs text-slate-400">
            <summary className="cursor-pointer text-sm text-slate-200">Sütunları necə doldurmalı</summary>
            <ul className="mt-3 grid gap-1.5">
              <li><b className="text-slate-200">kateqoriya</b> (məcburi): Avtomobil, Əmlak, Elektronika, Musiqi alətləri, Oyun, Film, Geyim, İş, Restoran, Muzey</li>
              <li><b className="text-slate-200">başlıq</b>, <b className="text-slate-200">qiymət</b> (AZN): məcburi. İş üçün aylıq maaş, restoran üçün orta yemək qiyməti, səyahət üçün nəfər başına qiymət, kirayə üçün aylıq məbləğ</li>
              <li><b className="text-slate-200">elan_növü</b>: əmlak üçün “kirayə” və ya “satılır”</li>
              <li><b className="text-slate-200">göstərici</b> (istəyə görə): avtomobil: yanacaq sərfi (L/100km); əmlak: sahə (m²); elektronika, musiqi alətləri: 0–100 bal; oyun: Metacritic balı; film: müddət (dəq); geyim: endirim (%); iş: işçi sayı (min nəfər); restoran: reytinq (0–5); səyahət: müddət (gün)</li>
              <li><b className="text-slate-200">reytinq</b> (0–5), <b className="text-slate-200">rəy_sayı</b>, <b className="text-slate-200">etibarlılıq</b> (0–100): bilinmirsə boş saxlayın, uydurma rəqəm yazmayın</li>
              <li><b className="text-slate-200">xüsusiyyətlər</b>: “Ad: dəyər; Ad: dəyər”</li>
              <li><b className="text-slate-200">açar_sözlər</b>: vergüllə; <b className="text-slate-200">üstünlüklər</b>, <b className="text-slate-200">çatışmazlıqlar</b>: nöqtəli vergüllə</li>
              <li><b className="text-slate-200">şəkil_link</b> (istəyə görə): şəklin https:// ilə başlayan linki; boşdursa kateqoriya rəsmi göstərilir</li>
              <li><b className="text-slate-200">id</b>: boş saxlayın. Eyni kateqoriya, başlıq və şəhərlə yenidən yükləsəniz, elan təkrarlanmır, yenilənir.</li>
            </ul>
          </details>

          <label
            className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center hover:border-sky2/50 ${dragOver ? 'border-sky2 bg-sky2/10' : 'border-line'}`}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              if (!busy) pick(e.dataTransfer.files?.[0]);
            }}
          >
            <FileSpreadsheet size={26} className="text-sky2" />
            <span className="text-slate-200">{fileName ?? 'CSV faylını seçin və ya bura sürüşdürüb atın'}</span>
            <span className="text-xs text-slate-500">.csv, ən çox 5 MB</span>
            <input
              type="file"
              accept=".csv,text/csv,.xlsx,.xls"
              className="sr-only"
              onChange={(e) => {
                pick(e.target.files?.[0]);
                e.target.value = ''; // eyni faylı yenidən seçmək mümkün olsun
              }}
              disabled={busy}
            />
          </label>

          {readError && (
            <p role="alert" className="text-sm text-rose-300">
              {readError}
            </p>
          )}

          {result && (
            <section className="grid gap-3" aria-live="polite">
              <div className="flex flex-wrap gap-x-5 gap-y-1">
                <span className="inline-flex items-center gap-1.5 text-good">
                  <CheckCircle2 size={16} /> <span className="num">{valid.length}</span> elan yüklənməyə hazırdır
                </span>
                {problems.length > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-rate">
                    <AlertTriangle size={16} /> <span className="num">{problems.length}</span> sətirdə problem var (onlar yüklənməyəcək)
                  </span>
                )}
                {result.skipped > 0 && <span className="text-slate-500">{result.skipped} nümunə sətri buraxıldı</span>}
              </div>

              {problems.length > 0 && (
                <ul className="scroll-thin max-h-40 overflow-y-auto rounded-xl border border-rate/30 bg-rate/5 px-4 py-2 text-xs">
                  {problems.map((p, i) => (
                    <li key={i} className="py-1 text-amber-100">
                      <span className="num text-slate-400">Sətir {p.line}:</span> {p.message}
                    </li>
                  ))}
                </ul>
              )}

              {valid.length > 0 && (
                <ul className="divide-y divide-line rounded-xl border border-line text-xs">
                  {valid.slice(0, 6).map(({ item, line }) => (
                    <li key={item.id} className="flex items-center gap-3 px-3 py-2">
                      <span className="num w-6 text-slate-500">{line}</span>
                      <span className="min-w-0 flex-1 truncate text-slate-200">{item.title}</span>
                      <span className="hidden text-slate-500 sm:inline">{getCategory(item.category)?.name}</span>
                      <span className="num text-slate-200">{fmtPrice(item)}</span>
                    </li>
                  ))}
                  {valid.length > 6 && <li className="px-3 py-2 text-slate-500">və daha {valid.length - 6} elan</li>}
                </ul>
              )}
            </section>
          )}
        </div>

        <footer className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-4">
          {saveError && (
            <p role="alert" className="w-full text-sm text-rose-300">
              {saveError}
            </p>
          )}
          <button type="button" className="btn-primary" onClick={save} disabled={busy || valid.length === 0}>
            {busy && <Loader2 size={16} className="animate-spin" />}
            {busy ? `Yazılır… ${progress}/${valid.length}` : `${valid.length} elanı bazaya yüklə`}
          </button>
          <button type="button" className="btn-ghost" onClick={onClose} disabled={busy}>
            Ləğv et
          </button>
        </footer>
      </div>
    </div>
  );
}
