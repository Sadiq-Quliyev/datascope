import { ArrowLeft, BellRing, Check, ExternalLink, Heart, Loader2, MapPin, Phone, Scale, ShieldCheck, ShoppingCart, Star, ThumbsDown, ThumbsUp, Trash2, UserRound } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { getCategory } from '../data/mockData';
import { fmtAZN, fmtMetric, fmtPrice } from '../lib/format';
import { t } from '../lib/i18n';
import type { Item, PriceAlert, Review, SessionUser } from '../types';
import { Gallery } from './Gallery';
import { Stars, hostOf } from './ItemCard';


interface Props {
  item: Item;
  reviews: Review[];
  user: SessionUser | null;
  live: boolean;
  favorite: boolean;
  compared: boolean;
  compareFull: boolean;
  alert: PriceAlert | null;
  onClose: () => void;
  onSignIn: () => void;
  onToggleFavorite: (id: string) => void;
  onToggleCompare: (id: string) => void;
  onSetAlert: (itemId: string, targetPrice: number | null) => void;
  onAddReview: (input: { rating: number; text: string; author: string; city: string }) => Promise<void>;
  onDeleteReview: (review: Review) => Promise<void>;
}

function ReviewForm({ user, onSubmit }: { user: SessionUser; onSubmit: Props['onAddReview'] }) {
  const [rating, setRating] = useState(0);
  const [text, setText] = useState('');
  const [author, setAuthor] = useState(user.email.split('@')[0]);
  const [city, setCity] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!rating) return setError(t('Ulduz sayını seçin.'));
    if (text.trim().length < 10) return setError(t('Rəy ən azı 10 simvol olmalıdır.'));
    if (!author.trim()) return setError(t('Adınızı yazın.'));
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ rating, text: text.trim(), author: author.trim().slice(0, 60), city: city.trim() });
      setText('');
      setRating(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Rəyi göndərmək alınmadı.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-3 rounded-xl border border-line p-4">
      <p className="text-sm font-medium text-white">{t('Rəy yazın')}</p>
      <div className="flex items-center gap-1" role="radiogroup" aria-label={t('Qiymətləndirmə')}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={t('{n} ulduz', { n })}
            onClick={() => setRating(n)}
            className={`rounded p-0.5 ${n <= rating ? 'text-rate' : 'text-slate-600 hover:text-slate-400'}`}
          >
            <Star size={20} fill={n <= rating ? 'currentColor' : 'none'} strokeWidth={n <= rating ? 0 : 1.5} />
          </button>
        ))}
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={1500} className="field" placeholder={t('Nəyi bəyəndiniz, nəyi yox?')} aria-label={t('Rəyiniz')} />
      <div className="grid gap-3 sm:grid-cols-2">
        <input value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={60} className="field" placeholder={t('Adınız')} aria-label={t('Adınız')} />
        <input value={city} onChange={(e) => setCity(e.target.value)} maxLength={40} className="field" placeholder={t('Şəhər (istəyə görə)')} aria-label={t('Şəhər')} />
      </div>
      {error && (
        <p role="alert" className="text-sm text-rose-300">
          {error}
        </p>
      )}
      <button type="submit" className="btn-primary justify-self-start" disabled={busy}>
        {busy && <Loader2 size={16} className="animate-spin" />} {t('Rəyi göndər')}
      </button>
    </form>
  );
}

function AlertBox({ item, alert, onSetAlert }: { item: Item; alert: PriceAlert | null; onSetAlert: Props['onSetAlert'] }) {
  const [value, setValue] = useState(alert ? String(alert.targetPrice) : String(Math.round(item.price * 0.95)));
  const target = Number(value.replace(/\s/g, '').replace(',', '.'));
  const valid = Number.isFinite(target) && target > 0;
  const reached = alert && item.price <= alert.targetPrice;

  return (
    <div className="rounded-xl border border-line p-4">
      <p className="flex items-center gap-2 text-sm font-medium text-white">
        <BellRing size={16} className="text-rate" /> {t('Qiymət xəbərdarlığı')}
      </p>
      {alert ? (
        <p className={`mt-1.5 text-xs ${reached ? 'text-good' : 'text-slate-400'}`}>
          {reached
            ? t('Qiymət hədəfinizə çatıb: {p} ≤ {target}.', { p: fmtPrice(item), target: fmtAZN(alert.targetPrice) })
            : t('Qiymət {target} və ya aşağı olanda zəng işarəsində bildiriş görünəcək.', { target: fmtAZN(alert.targetPrice) })}
        </p>
      ) : (
        <p className="mt-1.5 text-xs text-slate-400">{t('Qiymət seçdiyiniz həddə düşəndə zəng işarəsində bildiriş görünəcək.')}</p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label className="relative">
          <span className="sr-only">{t('Hədəf qiymət (AZN)')}</span>
          <input value={value} onChange={(e) => setValue(e.target.value)} inputMode="decimal" className="field num w-36 pr-12" />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500">AZN</span>
        </label>
        <button type="button" className="btn-ghost" disabled={!valid} onClick={() => onSetAlert(item.id, target)}>
          {alert ? t('Yenilə') : t('Xəbər ver')}
        </button>
        {alert && (
          <button type="button" className="text-xs text-slate-500 hover:text-white" onClick={() => onSetAlert(item.id, null)}>
            {t('Xəbərdarlığı sil')}
          </button>
        )}
      </div>
    </div>
  );
}

export function ItemDetail(p: Props) {
  const { item } = p;
  const meta = getCategory(item.category);
  const own = p.user ? p.reviews.find((r) => r.userId === p.user?.id) : undefined;
  const { onClose } = p;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  return (
    <article role="dialog" aria-modal="true" aria-labelledby="item-detail-title" className="fixed inset-0 z-50 flex animate-rise flex-col bg-night">
      <div className="flex items-center gap-3 border-b border-line px-3 py-2.5 sm:px-6">
        <button type="button" onClick={p.onClose} className="btn-ghost shrink-0 !py-1.5" autoFocus>
          <ArrowLeft size={16} /> {t('Geri')}
        </button>
        <p className="truncate text-sm text-slate-400">{[meta && t(meta.name), item.title].filter(Boolean).join(' · ')}</p>
      </div>

      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-7xl gap-5 pb-8 sm:gap-8 sm:p-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Gallery key={item.id} item={item} />

          <div className="grid min-w-0 content-start gap-6 px-4 sm:px-0">
            <header className="grid gap-4">
              <div className="min-w-0">
                <p className="text-xs text-slate-500">{meta && t(meta.name)}</p>
                <h2 id="item-detail-title" className="mt-0.5 text-xl font-bold text-white sm:text-2xl">
                  {item.title}
                </h2>
                <p className="mt-1 text-sm text-slate-400">{item.subtitle}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                  {item.reviews > 0 ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Stars rating={item.rating} /> <span className="num">{t('{n} rəy (mənbə)', { n: item.reviews })}</span>
                    </span>
                  ) : (
                    <span>{t('Mənbədə reytinq yoxdur')}</span>
                  )}
                  {item.reliability > 0 && (
                    <span className="num inline-flex items-center gap-1">
                      <ShieldCheck size={13} className="text-sky2" /> {t('AI etibarlılıq balı')} {item.reliability}/100
                    </span>
                  )}
                  {item.city && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin size={12} /> {t(item.city)}
                    </span>
                  )}
                  {item.sourceUrl && (
                    <span>
                      {t('Mənbə')}: {hostOf(item.sourceUrl)}
                    </span>
                  )}
                  {item.ownerId && (
                    <span className="inline-flex items-center gap-1 text-slate-300">
                      <UserRound size={12} /> İstifadəçi elanı
                    </span>
                  )}
                  {item.contact && (
                    <a
                      href={/^[+\d\s()-]{5,}$/.test(item.contact) ? `tel:${item.contact.replace(/[^\d+]/g, '')}` : /@/.test(item.contact) ? `mailto:${item.contact}` : undefined}
                      className="inline-flex items-center gap-1 text-sky2 hover:underline"
                    >
                      <Phone size={12} /> Əlaqə: {item.contact}
                    </a>
                  )}
                </div>
                {item.reliabilityNotes && item.reliabilityNotes.length > 0 && (
                  <details className="mt-2 text-xs text-slate-400">
                    <summary className="cursor-pointer text-sky2 hover:underline">{t('Etibarlılıq balı necə hesablanıb?')}</summary>
                    <p className="mt-1.5 text-slate-500">{t('Bal elanın öz məlumatlarından hesablanır: satıcı və ya məhsul haqqında rəy deyil.')}</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">
                      {item.reliabilityNotes.map((n) => (
                        <li key={n}>{t(n)}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
              <div>
                <div className="num text-3xl font-bold text-white">{fmtPrice(item)}</div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => p.onToggleFavorite(item.id)}
                    aria-pressed={p.favorite}
                    className={`btn-ghost !py-1.5 text-xs ${p.favorite ? '!border-rose-400/60 !text-rose-300' : ''}`}
                  >
                    <Heart size={14} fill={p.favorite ? 'currentColor' : 'none'} /> {p.favorite ? t('Seçilib') : t('Seçilmişlərə')}
                  </button>
                  <button
                    type="button"
                    onClick={() => p.onToggleCompare(item.id)}
                    disabled={!p.compared && p.compareFull}
                    aria-pressed={p.compared}
                    className={`btn-ghost !py-1.5 text-xs ${p.compared ? '!border-sky2/60 !text-sky2' : ''}`}
                  >
                    {p.compared ? <Check size={14} /> : <Scale size={14} />} {t('Müqayisə')}
                  </button>
                </div>
              </div>
            </header>

            <div className="grid gap-5">
              <section>
                <h3 className="mb-2 text-sm font-semibold text-white">{t('Xüsusiyyətlər')}</h3>
                <dl className="divide-y divide-line rounded-xl border border-line text-sm">
                  {item.specs.map((s) => (
                    <div key={s.label} className="flex justify-between gap-4 px-3 py-2">
                      <dt className="text-slate-400">{s.label}</dt>
                      <dd className="text-right text-slate-100">{s.value}</dd>
                    </div>
                  ))}
                  {meta && item.metric > 0 && !item.specs.some((s) => s.label === meta.metricLabel) && (
                    <div className="flex justify-between gap-4 px-3 py-2">
                      <dt className="text-slate-400">{t(meta.metricLabel)}</dt>
                      <dd className="num text-right text-slate-100">{fmtMetric(item.metric, meta.metricUnit)}</dd>
                    </div>
                  )}
                  {item.specs.length === 0 && !(meta && item.metric > 0) && <p className="px-3 py-2 text-slate-500">{t('Məlumat yoxdur')}</p>}
                </dl>
              </section>
              <AlertBox key={item.id + String(p.alert?.targetPrice)} item={item} alert={p.alert} onSetAlert={p.onSetAlert} />
            </div>

            {item.pros.length + item.cons.length > 0 && (
              <div className="grid gap-4 text-sm sm:grid-cols-2">
                <div>
                  <p className="mb-1.5 inline-flex items-center gap-1.5 font-semibold text-good">
                    <ThumbsUp size={14} /> {t('Üstünlüklər')}
                  </p>
                  <ul className="space-y-1 text-slate-300">
                    {item.pros.map((x) => (
                      <li key={x}>+ {x}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="mb-1.5 inline-flex items-center gap-1.5 font-semibold text-rose-400">
                    <ThumbsDown size={14} /> {t('Çatışmazlıqlar')}
                  </p>
                  <ul className="space-y-1 text-slate-300">
                    {item.cons.map((x) => (
                      <li key={x}>− {x}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            <section className="grid gap-3">
              <h3 className="text-sm font-semibold text-white">
                {t('Saytda yazılmış rəylər')} <span className="num font-normal text-slate-500">({p.reviews.length})</span>
              </h3>
              {p.reviews.length === 0 && <p className="text-sm text-slate-400">{t('Hələ rəy yoxdur.')}{p.live ? ` ${t('İlk rəyi siz yazın.')}` : ''}</p>}
              {p.reviews.map((r) => (
                <div key={r.id} className="rounded-xl border border-line p-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <span className="font-medium text-white">{r.author}</span>
                    <span className="text-slate-500">{[r.city, r.date].filter(Boolean).join(', ')}</span>
                    <span className="ml-auto inline-flex text-rate" aria-label={t('{n} ulduz', { n: r.rating })}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star key={n} size={12} fill={n <= r.rating ? 'currentColor' : 'none'} strokeWidth={n <= r.rating ? 0 : 1.5} className={n <= r.rating ? '' : 'text-slate-600'} />
                      ))}
                    </span>
                  </div>
                  <p className="mt-2 text-sm leading-relaxed text-slate-200">{r.text}</p>
                  {p.user && r.userId === p.user.id && (
                    <button type="button" onClick={() => p.onDeleteReview(r)} className="mt-2 inline-flex items-center gap-1 text-xs text-slate-500 hover:text-rose-300">
                      <Trash2 size={12} /> {t('Rəyimi sil')}
                    </button>
                  )}
                </div>
              ))}
              {!p.live ? (
                <p className="text-xs text-slate-500">{t('Rəy yazmaq üçün canlı baza qoşulmalıdır.')}</p>
              ) : !p.user ? (
                <button type="button" onClick={p.onSignIn} className="btn-ghost justify-self-start">
                  {t('Rəy yazmaq üçün daxil olun')}
                </button>
              ) : own ? null : (
                <ReviewForm user={p.user} onSubmit={p.onAddReview} />
              )}
            </section>
          </div>
        </div>
      </div>

      {item.sourceUrl && (
        <footer className="border-t border-line bg-panel/80">
          <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6">
            <div className="num shrink-0 text-lg font-bold text-white">{fmtPrice(item)}</div>
            <a
              href={item.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={t('{site} saytında aç', { site: hostOf(item.sourceUrl) })}
              className="btn-primary ml-auto flex-1 sm:flex-none sm:px-10"
            >
              <ShoppingCart size={17} /> {item.category === 'jobs' ? t('Müraciət et') : t('Alış-veriş et')}
              <ExternalLink size={14} className="opacity-70" />
            </a>
          </div>
        </footer>
      )}
    </article>
  );
}
