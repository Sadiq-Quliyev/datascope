import { Bot, Heart, Home, Menu, Search } from 'lucide-react';
import { t } from '../lib/i18n';
import type { ViewId } from '../types';

interface Props {
  view: ViewId;
  favoritesCount: number;
  onNavigate: (view: ViewId) => void;
  onMenu: () => void;
}

const ITEMS: { id: ViewId; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Əsas', icon: Home },
  { id: 'search', label: 'Axtarış', icon: Search },
  { id: 'chat', label: 'AI Söhbət', icon: Bot },
  { id: 'favorites', label: 'Seçilmiş', icon: Heart },
];

/** Telefonda ekranın altında sabit naviqasiya paneli (lg ölçüsündən böyükdə gizlənir). */
export function MobileNav({ view, favoritesCount, onNavigate, onMenu }: Props) {
  return (
    <nav
      aria-label={t('Əsas naviqasiya')}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-night/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden print:hidden"
    >
      <ul className="grid grid-cols-5">
        {ITEMS.map((it) => {
          const active = view === it.id;
          return (
            <li key={it.id}>
              <button
                type="button"
                onClick={() => onNavigate(it.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex w-full flex-col items-center gap-1 py-2.5 text-[11px] ${active ? 'text-sky2' : 'text-slate-400'}`}
              >
                <it.icon size={20} />
                {t(it.label)}
                {it.id === 'favorites' && favoritesCount > 0 && (
                  <span className="num absolute right-[22%] top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                    {favoritesCount}
                  </span>
                )}
              </button>
            </li>
          );
        })}
        <li>
          <button type="button" onClick={onMenu} className="flex w-full flex-col items-center gap-1 py-2.5 text-[11px] text-slate-400">
            <Menu size={20} />
            {t('Menyu')}
          </button>
        </li>
      </ul>
    </nav>
  );
}
