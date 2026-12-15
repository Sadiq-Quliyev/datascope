import { Languages, Loader2, SearchX, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ItemCard } from '../components/ItemCard';
import { ComparisonTable, ScatterWidget, SentimentDonut, TopPick } from '../components/Widgets';
import { categoryCount, getCategory } from '../data/mockData';
import { chipsFor, metaForItems } from '../lib/searchEngine';
import { t } from '../lib/i18n';
import type { Filters, Item, QueryLang, SearchResult, ViewId } from '../types';

const LANG_LABEL: Record<QueryLang, string> = { az: 'Azərbaycan dili', en: 'İngilis dili', ru: 'Rus dili' };

const FIRST = 6;
const STEP = 24;

interface Props {
  query: string;
  lang: QueryLang;
  understood: boolean;
  /** Səhv yazılışdan düzəldilmiş sözlər */
  fixes: [string, string][];
  /** Düzəlişsiz, yazıldığı kimi axtar */
  onSearchOriginal: (text: string) => void;
  filters: Filters;
  result: SearchResult;
  loading: boolean;
  /** Siyahını ən azı bu qədər elana uzadır */
  onLoadMore: (count: number) => Promise<void>;
  compareItems: Item[];
  compareIds: string[];
  favorites: string[];
  onRemoveChip: (key: string) => void;
  onResetFilters: () => void;
  onToggleFavorite: (id: string) => void;
  onToggleCompare: (id: string) => void;
  onNavigate: (view: ViewId) => void;
}

export function SearchView(p: Props) {
  // Yüzlərlə kart birdən çəkilməsin: nəticələr hissə-hissə açılır, yeni axtarışda əvvəldən başlayır
  const [shown, setShown] = useState(FIRST);
  const [more, setMore] = useState<'idle' | 'busy' | 'failed'>('idle');
  useEffect(() => {
    setShown(FIRST);
    setMore('idle');
  }, [p.filters]);
  const results = p.result.items;
  const showMore = async () => {
    setMore('busy');
    try {
      await p.onLoadMore(shown + STEP);
      setShown((n) => n + STEP);
      setMore('idle');
    } catch {
      setMore('failed');
    }
  };
  const chips = chipsFor(p.filters);
  const cat = getCategory(p.filters.category);
  const meta = getCategory(p.result.category);
  const top = p.filters.cheapFirst ? null : results[0] ?? null;
  const pick = results[0] ?? null;
  const visible = results.slice(0, shown);
  const remaining = p.result.total - visible.length;
  const tableItems = p.compareItems.length >= 2 ? p.compareItems : results.slice(0, 3);
  const tableMeta = metaForItems(tableItems);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-5">
        <header>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-xl font-bold text-white">{p.query ? `“${p.query}”` : cat ? t(cat.name) : t('Bütün elanlar')}</h1>
            {!p.loading && <span className="num text-sm text-slate-400">{t('{n} nəticə', { n: p.result.total })}</span>}
            {p.query && (
              <span className="chip ml-auto !py-1">
                <Languages size={13} className="text-sky2" /> {t('Sorğu dili')}: {t(LANG_LABEL[p.lang])}
              </span>
            )}
          </div>
          {p.fixes.length > 0 && (
            <p className="mt-2 flex flex-wrap items-center gap-x-2 text-sm text-sky-100">
              <span>
                {p.fixes.map(([from, to], i) => (
                  <span key={from}>
                    {i > 0 && ', '}
                    <s className="text-slate-500">{from}</s> {t('əvəzinə')} <b className="text-sky2">{to}</b>
                  </span>
                ))}{' '}
                {t('axtarıldı.')}
              </span>
              <button
                type="button"
                className="text-xs text-slate-400 underline underline-offset-2 hover:text-white"
                onClick={() => p.onSearchOriginal(p.fixes.reduce((q, [from, to]) => q.replace(to, from), p.query))}
              >
                {t('Yazdığım kimi axtar')}
              </button>
            </p>
          )}
          {p.query && !p.understood && !p.loading && (
            <p className="mt-2 text-sm text-rate">
              {t('Sorğudan süzgəc çıxarmaq mümkün olmadı, ona görə bütün elanlar göstərilir. Kateqoriya, büdcə və ya şəhər əlavə edin.')}
            </p>
          )}

          {chips.length > 0 && !p.loading && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500">{t('AI-ın sorğudan çıxardığı süzgəclər:')}</span>
              {chips.map((c) => (
                <span key={c.key} className="chip !border-sky2/30 !bg-sky2/10 !text-sky-100">
                  {c.label}
                  <button type="button" onClick={() => p.onRemoveChip(c.key)} aria-label={t('“{q}” süzgəcini sil', { q: c.label })} className="-mr-1 rounded-full p-0.5 hover:bg-white/10">
                    <X size={12} />
                  </button>
                </span>
              ))}
              {chips.length > 1 && (
                <button type="button" onClick={p.onResetFilters} className="text-xs text-slate-400 underline-offset-2 hover:text-white hover:underline">
                  {t('Hamısını sıfırla')}
                </button>
              )}
            </div>
          )}
        </header>

        {p.loading ? (
          <div className="card grid place-items-center gap-3 px-6 py-14 text-sm text-slate-400" role="status">
            <Loader2 size={28} className="animate-spin text-sky2" />
            {t('Axtarılır...')}
          </div>
        ) : results.length === 0 ? (
          <div className="card grid place-items-center gap-3 px-6 py-14 text-center">
            <SearchX size={34} className="text-slate-500" />
            {cat && categoryCount(cat.id) === 0 ? (
              <>
                <h2 className="text-base font-semibold text-white">{t('“{q}” kateqoriyasında hələ elan yoxdur', { q: t(cat.name) })}</h2>
                <p className="max-w-md text-sm text-slate-400">{t('Admin paneldən elan əlavə olunanda burada görünəcək. Bu arada başqa kateqoriyanı sol menyudan seçin.')}</p>
              </>
            ) : (
              <>
                <h2 className="text-base font-semibold text-white">{t('Bu süzgəclərə uyğun elan tapılmadı')}</h2>
                <p className="max-w-md text-sm text-slate-400">{t('Büdcəni artırın və ya yuxarıdakı süzgəclərdən birini silin.')}</p>
                <button type="button" className="btn-ghost" onClick={p.onResetFilters}>
                  {t('Süzgəcləri sıfırla')}
                </button>
              </>
            )}
          </div>
        ) : (
          <>
            <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
              {visible.map((item, idx) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  badge={idx === 0 && top ? t('Ən uyğun') : idx === 1 && top ? t('Tövsiyə olunur') : undefined}
                  favorite={p.favorites.includes(item.id)}
                  compared={p.compareIds.includes(item.id)}
                  compareDisabled={p.compareIds.length >= 3}
                  onToggleFavorite={p.onToggleFavorite}
                  onToggleCompare={p.onToggleCompare}
                />
              ))}
            </div>
            {remaining > 0 && (
              <button type="button" className="btn-ghost w-full justify-center" onClick={showMore} disabled={more === 'busy'}>
                {more === 'busy' && <Loader2 size={15} className="animate-spin" />}
                {more === 'failed' ? t('Yüklənmədi, yenidən cəhd et') : t('Daha {n} nəticə göstər', { n: Math.min(STEP, remaining) })}
              </button>
            )}

            <div className="grid grid-cols-[minmax(0,1fr)] gap-5 2xl:grid-cols-2">
              <ComparisonTable
                items={tableItems}
                meta={tableMeta}
                title={p.compareItems.length >= 2 ? t('Müqayisə cədvəli: seçdikləriniz') : t('Müqayisə cədvəli: ilk 3 nəticə')}
              />
              <ScatterWidget items={results} meta={meta} highlightId={pick?.id} />
            </div>
          </>
        )}
      </div>

      {!p.loading && (
        <aside className="space-y-5">
          <TopPick
            item={pick}
            action={
              <button type="button" className="btn-ghost w-full" onClick={() => p.onNavigate('chat')}>
                {t('Bu nəticələr haqqında AI-dan soruş')}
              </button>
            }
          />
          <SentimentDonut items={results} summary={p.result} focus={pick} />
        </aside>
      )}
    </div>
  );
}
