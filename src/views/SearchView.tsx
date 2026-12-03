import { Languages, SearchX, X } from 'lucide-react';
import { ItemCard } from '../components/ItemCard';
import { ComparisonTable, ScatterWidget, SentimentDonut, TopPick } from '../components/Widgets';
import { categoryCount, getCategory } from '../data/mockData';
import { chipsFor, metaForItems } from '../lib/searchEngine';
import type { Filters, Item, QueryLang, ViewId } from '../types';

const LANG_LABEL: Record<QueryLang, string> = { az: 'Azərbaycan dili', en: 'İngilis dili', ru: 'Rus dili' };

interface Props {
  query: string;
  lang: QueryLang;
  understood: boolean;
  /** Səhv yazılışdan düzəldilmiş sözlər */
  fixes: [string, string][];
  /** Düzəlişsiz, yazıldığı kimi axtar */
  onSearchOriginal: (text: string) => void;
  filters: Filters;
  results: Item[];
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
  const chips = chipsFor(p.filters);
  const cat = getCategory(p.filters.category);
  const meta = metaForItems(p.results);
  const top = p.filters.cheapFirst ? null : p.results[0] ?? null;
  const pick = p.results[0] ?? null;
  const visible = p.results.slice(0, 6);
  const rest = p.results.slice(6);
  const tableItems = p.compareItems.length >= 2 ? p.compareItems : p.results.slice(0, 3);
  const tableMeta = metaForItems(tableItems);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 space-y-5">
        <header>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="text-xl font-bold text-white">{p.query ? `“${p.query}”` : cat ? cat.name : 'Bütün elanlar'}</h1>
            <span className="num text-sm text-slate-400">{p.results.length} nəticə</span>
            {p.query && (
              <span className="chip ml-auto !py-1">
                <Languages size={13} className="text-sky2" /> Sorğu dili: {LANG_LABEL[p.lang]}
              </span>
            )}
          </div>
          {p.fixes.length > 0 && (
            <p className="mt-2 flex flex-wrap items-center gap-x-2 text-sm text-sky-100">
              <span>
                {p.fixes.map(([from, to], i) => (
                  <span key={from}>
                    {i > 0 && ', '}
                    <s className="text-slate-500">{from}</s> əvəzinə <b className="text-sky2">{to}</b>
                  </span>
                ))}{' '}
                axtarıldı.
              </span>
              <button
                type="button"
                className="text-xs text-slate-400 underline underline-offset-2 hover:text-white"
                onClick={() => p.onSearchOriginal(p.fixes.reduce((q, [from, to]) => q.replace(to, from), p.query))}
              >
                Yazdığım kimi axtar
              </button>
            </p>
          )}
          {p.query && !p.understood && (
            <p className="mt-2 text-sm text-rate">
              Sorğudan süzgəc çıxarmaq mümkün olmadı, ona görə bütün elanlar göstərilir. Kateqoriya, büdcə və ya şəhər əlavə edin.
            </p>
          )}

          {chips.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500">AI-ın sorğudan çıxardığı süzgəclər:</span>
              {chips.map((c) => (
                <span key={c.key} className="chip !border-sky2/30 !bg-sky2/10 !text-sky-100">
                  {c.label}
                  <button type="button" onClick={() => p.onRemoveChip(c.key)} aria-label={`“${c.label}” süzgəcini sil`} className="-mr-1 rounded-full p-0.5 hover:bg-white/10">
                    <X size={12} />
                  </button>
                </span>
              ))}
              {chips.length > 1 && (
                <button type="button" onClick={p.onResetFilters} className="text-xs text-slate-400 underline-offset-2 hover:text-white hover:underline">
                  Hamısını sıfırla
                </button>
              )}
            </div>
          )}
        </header>

        {p.results.length === 0 ? (
          <div className="card grid place-items-center gap-3 px-6 py-14 text-center">
            <SearchX size={34} className="text-slate-500" />
            {cat && categoryCount(cat.id) === 0 ? (
              <>
                <h2 className="text-base font-semibold text-white">“{cat.name}” kateqoriyasında hələ elan yoxdur</h2>
                <p className="max-w-md text-sm text-slate-400">Admin paneldən elan əlavə olunanda burada görünəcək. Bu arada başqa kateqoriyanı sol menyudan seçin.</p>
              </>
            ) : (
              <>
                <h2 className="text-base font-semibold text-white">Bu süzgəclərə uyğun elan tapılmadı</h2>
                <p className="max-w-md text-sm text-slate-400">Büdcəni artırın və ya yuxarıdakı süzgəclərdən birini silin.</p>
                <button type="button" className="btn-ghost" onClick={p.onResetFilters}>
                  Süzgəcləri sıfırla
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
                  badge={idx === 0 && top ? 'Ən uyğun' : idx === 1 && top ? 'Tövsiyə olunur' : undefined}
                  favorite={p.favorites.includes(item.id)}
                  compared={p.compareIds.includes(item.id)}
                  compareDisabled={p.compareIds.length >= 3}
                  onToggleFavorite={p.onToggleFavorite}
                  onToggleCompare={p.onToggleCompare}
                />
              ))}
            </div>
            {rest.length > 0 && (
              <details className="card p-4">
                <summary className="cursor-pointer text-sm font-medium text-slate-200">Daha {rest.length} nəticə göstər</summary>
                <div className="mt-4 grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
                  {rest.map((item) => (
                    <ItemCard
                      key={item.id}
                      item={item}
                      favorite={p.favorites.includes(item.id)}
                      compared={p.compareIds.includes(item.id)}
                      compareDisabled={p.compareIds.length >= 3}
                      onToggleFavorite={p.onToggleFavorite}
                      onToggleCompare={p.onToggleCompare}
                    />
                  ))}
                </div>
              </details>
            )}

            <div className="grid grid-cols-[minmax(0,1fr)] gap-5 2xl:grid-cols-2">
              <ComparisonTable
                items={tableItems}
                meta={tableMeta}
                title={p.compareItems.length >= 2 ? 'Müqayisə cədvəli: seçdikləriniz' : 'Müqayisə cədvəli: ilk 3 nəticə'}
              />
              <ScatterWidget items={p.results} meta={meta} highlightId={pick?.id} />
            </div>
          </>
        )}
      </div>

      <aside className="space-y-5">
        <TopPick
          item={pick}
          action={
            <button type="button" className="btn-ghost w-full" onClick={() => p.onNavigate('chat')}>
              Bu nəticələr haqqında AI-dan soruş
            </button>
          }
        />
        <SentimentDonut items={p.results} focus={pick} />
      </aside>
    </div>
  );
}
