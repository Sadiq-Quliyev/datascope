import { Loader2, RefreshCw, Search, Shield, ShieldOff } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { EmptyNote, Panel } from '../../components/Widgets';
import { fetchAdminUsers, fmtDate, setUserAdmin } from '../../lib/api';
import type { AdminUser } from '../../lib/api';

interface Props {
  onToast: (text: string) => void;
}

export function UsersTab({ onToast }: Props) {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [onlyAdmins, setOnlyAdmins] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    fetchAdminUsers()
      .then(setUsers)
      .catch((err) => setError(err instanceof Error ? err.message : 'Yükləmək alınmadı'));
  }, []);

  useEffect(load, [load]);

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (users ?? []).filter((u) => (!onlyAdmins || u.isAdmin) && (!q || u.email.toLowerCase().includes(q)));
  }, [users, filter, onlyAdmins]);

  const toggleAdmin = async (u: AdminUser) => {
    setBusyId(u.id);
    try {
      await setUserAdmin(u.id, !u.isAdmin);
      setUsers((list) => (list ?? []).map((x) => (x.id === u.id ? { ...x, isAdmin: !u.isAdmin } : x)));
      onToast(u.isAdmin ? `${u.email} artıq admin deyil` : `${u.email} admin edildi`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Alınmadı');
    } finally {
      setBusyId(null);
      setConfirmId(null);
    }
  };

  const hint = users ? `${rows.length} / ${users.length}, ${users.filter((u) => u.isAdmin).length} admin` : undefined;

  return (
    <Panel title="İstifadəçilər" hint={hint}>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="relative min-w-[200px] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <span className="sr-only">E-poçtla axtar</span>
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="E-poçt" className="field w-full pl-9" />
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-300">
          <input type="checkbox" checked={onlyAdmins} onChange={(e) => setOnlyAdmins(e.target.checked)} className="h-4 w-4 accent-sky-400" />
          Yalnız adminlər
        </label>
        <button type="button" className="btn-ghost" onClick={load} aria-label="Yenilə" title="Yenilə">
          <RefreshCw size={15} />
        </button>
      </div>

      {error ? (
        <EmptyNote>{error}</EmptyNote>
      ) : !users ? (
        <div className="grid place-items-center py-8 text-slate-400">
          <Loader2 className="animate-spin" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyNote>Bu süzgəcə uyğun istifadəçi yoxdur.</EmptyNote>
      ) : (
        <ul className="divide-y divide-line">
          {rows.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 truncate text-sm font-medium text-white">
                  {u.email}
                  {u.isAdmin && <span className="rounded-full bg-sky2/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky2">admin</span>}
                  {u.isSelf && <span className="text-xs font-normal text-slate-500">(siz)</span>}
                </div>
                <div className="truncate text-xs text-slate-500">
                  Qeydiyyat: {fmtDate(u.createdAt) || '—'} · Son giriş: {fmtDate(u.lastSignIn) || 'heç vaxt'}
                </div>
              </div>
              <div className="num flex gap-3 text-xs text-slate-400">
                <span title="Rəylər">{u.reviews} rəy</span>
                <span title="Seçilmişlər">{u.favorites} seçilmiş</span>
                <span title="Qiymət xəbərdarlıqları">{u.alerts} xəbərdarlıq</span>
              </div>
              {u.isSelf && u.isAdmin ? (
                <span className="w-36 text-right text-xs text-slate-600">Özünüzü çıxara bilməzsiniz</span>
              ) : confirmId === u.id ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-300">{u.isAdmin ? 'Admin hüququ alınsın?' : 'Admin edilsin?'}</span>
                  <button type="button" className="btn-ghost !py-1.5 text-xs" disabled={busyId === u.id} onClick={() => toggleAdmin(u)}>
                    {busyId === u.id ? <Loader2 size={14} className="animate-spin" /> : 'Bəli'}
                  </button>
                  <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => setConfirmId(null)}>
                    Xeyr
                  </button>
                </div>
              ) : (
                <button type="button" className="btn-ghost w-36 !py-1.5 text-xs" onClick={() => setConfirmId(u.id)}>
                  {u.isAdmin ? <ShieldOff size={14} className="text-rose-300" /> : <Shield size={14} className="text-sky2" />}
                  {u.isAdmin ? 'Admindən çıxar' : 'Admin et'}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
