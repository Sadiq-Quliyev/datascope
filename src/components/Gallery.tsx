import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { fetchPhotos } from '../lib/api';
import { t } from '../lib/i18n';
import type { Item } from '../types';
import { ItemArt } from './ItemArt';

/** tap.az və turbo.az şəkillərinin kiçik ölçüsü də var: zolaq tam ölçülü faylları yükləməsin */
const thumbOf = (url: string) => url.replace(/(azstatic\.com\/uploads\/)full\//, '$1f660x496/');

/** Elanın şəkilləri: telefonda barmaqla, kompüterdə oxlarla və kiçik şəkillərlə dəyişir */
export function Gallery({ item }: { item: Item }) {
  const [photos, setPhotos] = useState<string[]>([]);
  const [broken, setBroken] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const thumbs = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetchPhotos(item.id)
      .then((urls) => !cancelled && setPhotos(urls))
      .catch(() => undefined); // qalereya açılmasa, əsas şəkil qalır
    return () => {
      cancelled = true;
    };
  }, [item.id]);

  // Qalereya gələnə qədər (və ya yoxdursa) kartdakı əsas şəkil göstərilir
  const all = (photos.length ? photos : item.image ? [item.image] : []).filter((u) => !broken.includes(u));
  const current = Math.min(index, Math.max(0, all.length - 1));

  const go = (n: number) => {
    const el = track.current;
    if (!el || all.length < 2) return;
    el.scrollTo({ left: ((n + all.length) % all.length) * el.clientWidth, behavior: 'smooth' });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowRight') go(current + 1);
      if (e.key === 'ArrowLeft') go(current - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Seçilmiş kiçik şəkil zolaqda həmişə görünsün
  useEffect(() => {
    const el = thumbs.current;
    const thumb = el?.children[current] as HTMLElement | undefined;
    if (el && thumb) el.scrollTo({ left: thumb.offsetLeft - (el.clientWidth - thumb.clientWidth) / 2, behavior: 'smooth' });
  }, [current]);

  const arrow = 'absolute top-1/2 hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-white/15 bg-black/55 text-white backdrop-blur transition hover:bg-black/75 sm:grid';

  if (!all.length) return <ItemArt item={{ ...item, image: undefined }} className="h-56 w-full sm:h-96 sm:rounded-2xl" />;

  return (
    <section aria-label={t('Şəkillər')} className="min-w-0">
      <div className="relative overflow-hidden bg-panel sm:rounded-2xl sm:border sm:border-line">
        <div
          ref={track}
          onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
          className="flex h-[46dvh] snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] sm:h-[62dvh] [&::-webkit-scrollbar]:hidden"
        >
          {all.map((url, i) => (
            <img
              key={i}
              src={url}
              alt={i === 0 ? item.title : `${item.title} (${i + 1})`}
              loading={i < 2 ? 'eager' : 'lazy'}
              decoding="async"
              referrerPolicy="no-referrer"
              onError={() => setBroken((list) => [...list, url])}
              className="h-full w-full shrink-0 snap-center object-contain"
            />
          ))}
        </div>
        {all.length > 1 && (
          <>
            <button type="button" onClick={() => go(current - 1)} aria-label={t('Əvvəlki şəkil')} className={`${arrow} left-3`}>
              <ChevronLeft size={22} />
            </button>
            <button type="button" onClick={() => go(current + 1)} aria-label={t('Növbəti şəkil')} className={`${arrow} right-3`}>
              <ChevronRight size={22} />
            </button>
            <span className="num absolute bottom-3 right-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white">
              {current + 1} / {all.length}
            </span>
          </>
        )}
      </div>
      {all.length > 1 && (
        <div ref={thumbs} className="scroll-thin relative mt-3 flex gap-2 overflow-x-auto px-4 pb-2 sm:px-0">
          {all.map((url, i) => (
            <button
              key={url}
              type="button"
              onClick={() => go(i)}
              aria-label={t('{n}-ci şəkil', { n: i + 1 })}
              aria-current={i === current}
              className={`h-14 w-20 shrink-0 overflow-hidden rounded-lg border-2 transition ${i === current ? 'border-sky2' : 'border-transparent opacity-60 hover:opacity-100'}`}
            >
              <img src={thumbOf(url)} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
