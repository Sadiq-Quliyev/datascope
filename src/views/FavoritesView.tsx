import { BellRing, Heart } from 'lucide-react';
import { ItemCard } from '../components/ItemCard';
import { Panel } from '../components/Widgets';
import { getItem } from '../data/mockData';
import { fmtAZN, fmtPrice } from '../lib/format';
import { t } from '../lib/i18n';
import { useOpenItem } from '../lib/itemContext';
import type { Item, PriceAlert, ViewId } from '../types';

interface Props {
  favorites: string[];
  compareIds: string[];
  alerts: PriceAlert[];
  signedIn: boolean;
  onToggleFavorite: (id: string) => void;
  onToggleCompare: (id: string) => void;
  onNavigate: (view: ViewId) => void;
  onSignIn: () => void;
}

export function FavoritesView(p: Props) {
  const openItem = useOpenItem();
  const items = p.favorites.map((id) => getItem(id)).filter((i): i is Item => Boolean(i));
  const alerts = p.alerts
    .map((a) => ({ alert: a, item: getItem(a.itemId) }))
    .filter((x): x is { alert: PriceAlert; item: Item } => Boolean(x.item));

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-xl font-bold text-white">{t('Seçilmişlər')}</h1>
          <p className="mt-1 text-sm text-slate-400">
            {p.signedIn ? t('Hesabınızda saxlanılır və bütün cihazlarda görünür.') : t('Bu brauzerdə saxlanılır. Bütün cihazlarda görmək üçün hesaba daxil olun.')}
          </p>
        </div>
        {!p.signedIn && (
          <button type="button" className="btn-ghost" onClick={p.onSignIn}>
            {t('Daxil ol')}
          </button>
        )}
      </header>

      {items.length === 0 ? (
        <div className="card grid place-items-center gap-3 px-6 py-14 text-center">
          <Heart size={32} className="text-slate-500" />
          <h2 className="text-base font-semibold text-white">{t('Hələ seçilmiş elan yoxdur')}</h2>
          <p className="max-w-sm text-sm text-slate-400">{t('Bəyəndiyiniz elanın kartındakı ürək işarəsinə basın, burada toplanacaq.')}</p>
          <button type="button" className="btn-primary" onClick={() => p.onNavigate('search')}>
            {t('Elanlara bax')}
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
          {items.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              favorite
              compared={p.compareIds.includes(item.id)}
              compareDisabled={p.compareIds.length >= 3}
              onToggleFavorite={p.onToggleFavorite}
              onToggleCompare={p.onToggleCompare}
            />
          ))}
        </div>
      )}

      <Panel title={t('Qiymət xəbərdarlıqları')} hint={`${alerts.length}`}>
        {alerts.length === 0 ? (
          <p className="text-sm text-slate-400">{t('Xəbərdarlıq yoxdur. Elanı açıb “Qiymət xəbərdarlığı” bölməsində hədəf qiymət yazın.')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {alerts.map(({ alert, item }) => {
              const reached = item.price <= alert.targetPrice;
              return (
                <li key={item.id} className="flex items-start gap-3 py-3 text-sm">
                  <BellRing size={15} className={`mt-0.5 shrink-0 ${reached ? 'text-good' : 'text-slate-500'}`} />
                  <div className="min-w-0 flex-1">
                    <button type="button" className="text-left text-white hover:text-sky2" onClick={() => openItem?.(item.id)}>
                      {item.title}
                    </button>
                    <div className="num mt-0.5 text-xs text-slate-400">
                      {t('İndi {p}, hədəf {target}', { p: fmtPrice(item), target: fmtAZN(alert.targetPrice) })}
                    </div>
                  </div>
                  {reached && <span className="shrink-0 rounded-full bg-good/15 px-2 py-0.5 text-[11px] font-medium text-good">{t('Hədəfə çatıb')}</span>}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}
