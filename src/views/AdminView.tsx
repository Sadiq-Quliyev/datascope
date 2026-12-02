import { BarChart3, CalendarCheck, FileSpreadsheet, List, Loader2, MessageSquare, Plus, ShieldAlert, Users } from 'lucide-react';
import { useState } from 'react';
import { ImportDialog } from '../components/ImportDialog';
import { snapshotPrices } from '../lib/api';
import type { Review } from '../types';
import { ListingForm } from './admin/ListingForm';
import { ListingsTab } from './admin/ListingsTab';
import { OverviewTab } from './admin/OverviewTab';
import { ReviewsTab } from './admin/ReviewsTab';
import { UsersTab } from './admin/UsersTab';

interface Props {
  isAdmin: boolean;
  live: boolean;
  dbEmpty: boolean;
  signedIn: boolean;
  reviews: Review[];
  dataVersion: number;
  onChanged: () => Promise<void>;
  onReviewDeleted: (id: string) => void;
  onSignIn: () => void;
  onToast: (text: string) => void;
}

type Tab = 'overview' | 'listings' | 'reviews' | 'users';

const TABS: { id: Tab; label: string; icon: typeof List }[] = [
  { id: 'overview', label: 'Ümumi baxış', icon: BarChart3 },
  { id: 'listings', label: 'Elanlar', icon: List },
  { id: 'reviews', label: 'Rəylər', icon: MessageSquare },
  { id: 'users', label: 'İstifadəçilər', icon: Users },
];

export function AdminView({ isAdmin, live, dbEmpty, signedIn, reviews, dataVersion, onChanged, onReviewDeleted, onSignIn, onToast }: Props) {
  const [tab, setTab] = useState<Tab>('overview');
  const [creating, setCreating] = useState(false);
  const [snapBusy, setSnapBusy] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  if (!isAdmin) {
    return (
      <div className="card mx-auto grid max-w-lg place-items-center gap-3 px-6 py-12 text-center">
        <ShieldAlert size={34} className="text-rate" />
        <h1 className="text-lg font-semibold text-white">Admin paneli</h1>
        {!live ? (
          <p className="text-sm text-slate-400">Admin paneli yalnız canlı baza qoşulanda işləyir. README-dəki “Əsl versiya” addımlarına baxın.</p>
        ) : !signedIn ? (
          <>
            <p className="text-sm text-slate-400">Bu bölmə yalnız adminlər üçündür. Admin hesabı ilə daxil olun.</p>
            <button type="button" className="btn-primary" onClick={onSignIn}>
              Daxil ol
            </button>
          </>
        ) : (
          <p className="text-sm text-slate-400">
            Hesabınız admin deyil. Supabase-də <code>upgrade-v2.sql</code> faylının sonundakı əmrlə e-poçtunuzu admin siyahısına əlavə edin, sonra səhifəni yeniləyin.
          </p>
        )}
      </div>
    );
  }

  const snapshot = async () => {
    setSnapBusy(true);
    try {
      const n = await snapshotPrices();
      onToast(`${n} elanın bugünkü qiyməti qeyd olundu`);
      await onChanged();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Qeyd etmək alınmadı');
    } finally {
      setSnapBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end gap-3">
        <div className="mr-auto">
          <h1 className="text-xl font-bold text-white">Admin paneli</h1>
          <p className="mt-1 text-sm text-slate-400">Elanları, rəyləri və istifadəçiləri idarə edin. Dəyişiklik dərhal saytda görünür.</p>
        </div>
        <button type="button" className="btn-ghost" onClick={snapshot} disabled={snapBusy} title="Trendlər səhifəsi bu qeydlərdən qurulur">
          {snapBusy ? <Loader2 size={16} className="animate-spin" /> : <CalendarCheck size={16} className="text-good" />}
          Bugünkü qiymətləri qeyd et
        </button>
        <button type="button" className="btn-ghost" onClick={() => setImportOpen(true)}>
          <FileSpreadsheet size={16} className="text-sky2" /> Cədvəldən yüklə
        </button>
        <button type="button" className="btn-primary" onClick={() => setCreating(true)}>
          <Plus size={16} /> Yeni elan
        </button>
      </header>

      {dbEmpty && (
        <p className="rounded-xl border border-rate/40 bg-rate/10 px-4 py-3 text-sm text-amber-100">
          Bazada hələ elan yoxdur, aşağıdakılar nümunə məlumatdır və onları burada dəyişmək bazaya təsir etmir. “Yeni elan” və ya “Cədvəldən yüklə” ilə əlavə edin, ya da <code>seed.sql</code> faylını işə salın.
        </p>
      )}

      <nav className="scroll-thin flex gap-1 overflow-x-auto rounded-xl border border-line bg-white/[0.02] p-1" role="tablist" aria-label="Admin bölmələri">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm transition ${tab === id ? 'bg-sky2/15 text-white' : 'text-slate-400 hover:text-white'}`}
          >
            <Icon size={15} />
            {label}
            {id === 'reviews' && reviews.length > 0 && <span className="num text-xs text-slate-500">{reviews.length}</span>}
          </button>
        ))}
      </nav>

      {tab === 'overview' && <OverviewTab reviews={reviews} dataVersion={dataVersion} />}
      {tab === 'listings' && <ListingsTab dbEmpty={dbEmpty} dataVersion={dataVersion} onChanged={onChanged} onToast={onToast} />}
      {tab === 'reviews' && <ReviewsTab reviews={reviews} onReviewDeleted={onReviewDeleted} onToast={onToast} />}
      {tab === 'users' && (
        <UsersTab
          onToast={onToast}
          onUserReviewsDeleted={(userId) => reviews.filter((r) => r.userId === userId).forEach((r) => onReviewDeleted(r.id))}
        />
      )}

      {importOpen && <ImportDialog onClose={() => setImportOpen(false)} onImported={onChanged} onToast={onToast} />}
      {creating && <ListingForm item={null} onClose={() => setCreating(false)} onSaved={onChanged} />}
    </div>
  );
}
