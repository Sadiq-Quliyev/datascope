import { Award, Check, ExternalLink, Heart, Info, MapPin, Star } from 'lucide-react';
import type { Item } from '../types';
import { fmtAZN, fmtUnit } from '../lib/format';
import { t } from '../lib/i18n';
import { useOpenItem } from '../lib/itemContext';
import { useSettings } from '../lib/settings';
import { ItemArt } from './ItemArt';

interface Props {
  item: Item;
  badge?: string;
  favorite: boolean;
  compared: boolean;
  compareDisabled?: boolean;
  onToggleFavorite: (id: string) => void;
  onToggleCompare: (id: string) => void;
  compact?: boolean;
}

export function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-rate">
      <Star size={14} fill="currentColor" strokeWidth={0} />
      <span className="num text-sm font-semibold text-slate-100">{rating.toFixed(1)}</span>
    </span>
  );
}

/** "https://turbo.az/autos/123" → "turbo.az" */
export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export function ItemCard({ item, badge, favorite, compared, compareDisabled, onToggleFavorite, onToggleCompare, compact }: Props) {
  const openItem = useOpenItem();
  const { openSource } = useSettings();
  // Elanın mənbəsi varsa (məs. turbo.az), şəkil və başlıq həmin səhifəni yeni pəncərədə açır (tənzimləmələrdən söndürülə bilər)
  const source = openSource ? item.sourceUrl : undefined;
  return (
    <article className={`card card-hover group flex flex-col overflow-hidden ${compared ? 'border-sky2/60 shadow-glow' : ''}`}>
      <div className={`relative ${compact ? 'h-24' : 'h-36'}`}>
        {source ? (
          <a href={source} target="_blank" rel="noopener noreferrer" tabIndex={-1} aria-hidden="true" className="block h-full w-full">
            <ItemArt item={item} className="h-full w-full" />
          </a>
        ) : openItem ? (
          <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => openItem(item.id)} className="block h-full w-full">
            <ItemArt item={item} className="h-full w-full" />
          </button>
        ) : (
          <ItemArt item={item} className="h-full w-full" />
        )}
        {badge && (
          <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-good px-2.5 py-1 text-[11px] font-semibold text-emerald-950">
            <Award size={12} /> {badge}
          </span>
        )}
        <button
          type="button"
          onClick={() => onToggleFavorite(item.id)}
          aria-pressed={favorite}
          aria-label={favorite ? t('Seçilmişlərdən çıxar') : t('Seçilmişlərə əlavə et')}
          className={`absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full border backdrop-blur transition ${
            favorite ? 'border-rose-400/60 bg-rose-500/20 text-rose-300' : 'border-white/15 bg-night/60 text-slate-300 hover:text-white'
          }`}
        >
          <Heart size={15} fill={favorite ? 'currentColor' : 'none'} />
        </button>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <h3 className="text-[15px] font-semibold leading-snug text-white">
            {source ? (
              <a
                href={source}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-sky2 hover:underline hover:underline-offset-2"
                title={t('{site} saytında aç', { site: hostOf(source) })}
              >
                {item.title}
                <ExternalLink size={13} className="ml-1 inline-block align-baseline text-slate-500" />
              </a>
            ) : openItem ? (
              <button type="button" onClick={() => openItem(item.id)} className="text-left hover:text-sky2 hover:underline hover:underline-offset-2">
                {item.title}
              </button>
            ) : (
              item.title
            )}
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">{item.subtitle}</p>
          {source && (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
              <a href={source} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sky2 hover:underline">
                <ExternalLink size={11} /> {t('{site} saytında bax', { site: hostOf(source) })}
              </a>
              {openItem && (
                <button type="button" onClick={() => openItem(item.id)} className="inline-flex items-center gap-1 text-slate-400 hover:text-white">
                  <Info size={11} /> {t('Ətraflı')}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-400">
          {item.reviews > 0 ? (
            <>
              <Stars rating={item.rating} />
              <span className="num">{t('{n} rəy', { n: item.reviews })}</span>
            </>
          ) : (
            <span>{t('Hələ rəy yoxdur')}</span>
          )}
          <span className="ml-auto inline-flex items-center gap-1">
            <MapPin size={12} /> {t(item.city)}
          </span>
        </div>

        {!compact && (
          <dl className="grid grid-cols-1 gap-1.5 border-t border-line pt-3 text-xs">
            {item.specs.map((s) => (
              <div key={s.label} className="flex justify-between gap-3">
                <dt className="text-slate-500">{s.label}</dt>
                <dd className="text-right text-slate-200">{s.value}</dd>
              </div>
            ))}
          </dl>
        )}

        <div className="mt-auto flex items-end justify-between gap-2 pt-1">
          <div>
            <div className="num text-lg font-bold text-white">
              {fmtAZN(item.price)}
              {item.priceUnit && <span className="text-xs font-medium text-slate-400">{fmtUnit(item.priceUnit)}</span>}
            </div>
            {item.reliability > 0 && <div className="num text-[11px] text-slate-500">{t('AI etibarlılıq balı')} {item.reliability}/100</div>}
          </div>
          <label
            className={`inline-flex cursor-pointer select-none items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
              compared ? 'border-sky2/60 bg-sky2/10 text-sky2' : 'border-line text-slate-300 hover:border-sky2/40'
            } ${compareDisabled && !compared ? 'cursor-not-allowed opacity-40' : ''}`}
          >
            <input
              type="checkbox"
              className="sr-only"
              checked={compared}
              disabled={compareDisabled && !compared}
              onChange={() => onToggleCompare(item.id)}
            />
            <span className={`grid h-4 w-4 place-items-center rounded border ${compared ? 'border-sky2 bg-sky2 text-night' : 'border-slate-500'}`}>
              {compared && <Check size={12} strokeWidth={3} />}
            </span>
            {compact ? t('Müqayisə') : t('Müqayisə et')}
          </label>
        </div>
      </div>
    </article>
  );
}
