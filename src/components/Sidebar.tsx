import {
  BarChart3,
  Bot,
  Crown,
  Heart,
  Home,
  MessageSquareQuote,
  Scale,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { CATEGORIES, categoryCount } from '../data/mockData';
import type { CategoryId, ViewId } from '../types';
import { Logo } from './Logo';

export const MENU: { id: ViewId; label: string; icon: LucideIcon }[] = [
  { id: 'home', label: 'Əsas səhifə', icon: Home },
  { id: 'search', label: 'Axtarış', icon: Search },
  { id: 'compare', label: 'Müqayisə', icon: Scale },
  { id: 'analytics', label: 'Analizlər', icon: BarChart3 },
  { id: 'trends', label: 'Trendlər', icon: TrendingUp },
  { id: 'recommendations', label: 'Tövsiyələr', icon: Sparkles },
  { id: 'reviews', label: 'Reylər', icon: MessageSquareQuote },
  { id: 'favorites', label: 'Seçilmişlər', icon: Heart },
  { id: 'chat', label: 'AI Söhbət', icon: Bot },
];

interface Props {
  view: ViewId;
  activeCategory: CategoryId | null;
  compareCount: number;
  favoritesCount: number;
  isAdmin: boolean;
  userEmail: string | null;
  live: boolean;
  open: boolean;
  onSignIn: () => void;
  onClose: () => void;
  onNavigate: (view: ViewId) => void;
  onCategory: (id: CategoryId) => void;
  onToast: (text: string) => void;
}

export function Sidebar({ view, activeCategory, compareCount, favoritesCount, isAdmin, userEmail, live, open, onSignIn, onClose, onNavigate, onCategory, onToast }: Props) {
  return (
    <>
      {open && <button type="button" aria-label="Menyunu bağla" className="fixed inset-0 z-30 bg-black/60 lg:hidden" onClick={onClose} />}
      <aside
        className={`scroll-thin fixed inset-y-0 left-0 z-40 print:hidden flex w-[264px] flex-col overflow-y-auto border-r border-line bg-[#070D1E]/95 backdrop-blur-md transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 pb-4 pt-5">
          <button type="button" onClick={() => onNavigate('home')} className="rounded-lg text-left" aria-label="Əsas səhifəyə keç">
            <Logo />
          </button>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:text-white lg:hidden" aria-label="Menyunu bağla">
            <X size={18} />
          </button>
        </div>

        <nav className="px-3" aria-label="Əsas menyu">
          <ul className="space-y-0.5">
            {[...MENU, ...(isAdmin ? [{ id: 'admin' as ViewId, label: 'Admin paneli', icon: ShieldCheck }] : [])].map((m) => {
              const active = view === m.id;
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => onNavigate(m.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                      active
                        ? 'bg-gradient-to-r from-brand/30 to-sky2/5 font-semibold text-white shadow-[inset_2px_0_0_#38BDF8]'
                        : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                    }`}
                  >
                    <m.icon size={17} className={active ? 'text-sky2' : ''} />
                    {m.label}
                    {m.id === 'compare' && compareCount > 0 && (
                      <span className="num ml-auto rounded-full bg-sky2/15 px-2 py-0.5 text-[11px] font-semibold text-sky2">{compareCount}</span>
                    )}
                    {m.id === 'favorites' && favoritesCount > 0 && (
                      <span className="num ml-auto rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-300">{favoritesCount}</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="mt-5 px-3">
          <h2 className="px-3 pb-2 text-xs font-semibold text-slate-500">Kateqoriyalar</h2>
          <ul className="space-y-0.5">
            {CATEGORIES.map((c) => {
              const active = view === 'search' && activeCategory === c.id;
              const empty = categoryCount(c.id) === 0;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => onCategory(c.id)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-[13px] transition ${
                      active ? 'bg-white/[0.06] text-white' : 'text-slate-400 hover:bg-white/[0.04] hover:text-white'
                    }`}
                  >
                    <c.icon size={16} className={active ? 'text-sky2' : !empty ? 'text-slate-300' : 'text-slate-600'} />
                    <span className="flex-1">{c.name}</span>
                    {c.niche && <span className="rounded-full border border-sky2/30 px-1.5 py-0.5 text-[10px] text-sky2">Niş</span>}
                    {empty && <span className="text-[10px] text-slate-600">Boş</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        <div className="mt-auto space-y-3 p-4">
          <div className="rounded-2xl border border-sky2/25 bg-gradient-to-br from-brand/25 via-panel to-panel p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Crown size={16} className="text-rate" /> DataScope AI Pro
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">Limitsiz dərin araşdırma, qiymət xəbərdarlıqları və hesabatların ixracı.</p>
            <button type="button" className="btn-primary mt-3 w-full !py-2 text-xs" onClick={() => onToast('Pro plan hələ aktiv deyil')}>
              Pro-ya keç
            </button>
          </div>
          <div className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5">
            <div className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-brand to-sky2 text-xs font-bold uppercase text-white">
              {userEmail ? userEmail.charAt(0) : 'Q'}
            </div>
            <div className="min-w-0 flex-1 leading-tight">
              {userEmail ? (
                <div className="truncate text-sm font-medium text-white">{userEmail.split('@')[0]}</div>
              ) : (
                <button type="button" onClick={onSignIn} className="text-sm font-medium text-white hover:text-sky2">
                  Daxil ol
                </button>
              )}
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <i className={`h-1.5 w-1.5 rounded-full ${live ? 'bg-good' : 'bg-rate'}`} />
                {live ? 'Canlı baza' : 'Demo məlumat'}
              </div>
            </div>
            <button type="button" className="rounded-lg p-1.5 text-slate-400 hover:text-white" aria-label="Tənzimləmələr" onClick={() => onToast('Tənzimləmələr hələ mövcud deyil')}>
              <Settings size={16} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
