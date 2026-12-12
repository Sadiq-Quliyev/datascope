import { Ban, Gauge, Loader2, RefreshCw, Search, Shield, ShieldOff, UserCheck } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { EmptyNote, Panel } from '../../components/Widgets';
import { fetchAdminUsers, fetchAiSettings, fmtDate, setUserAdmin, setUserAiLimit, setUserBlocked } from '../../lib/api';
import type { AdminUser } from '../../lib/api';

type Show = 'all' | 'admins' | 'blocked';
type Pending = { id: string; kind: 'admin' | 'block' | 'unblock' | 'ai' };

interface Props {
  onToast: (text: string) => void;
  /** Bloklananda rəyləri silinibsə, saytdakı rəy siyahısından da çıxarılsın */
  onUserReviewsDeleted: (userId: string) => void;
}

export function UsersTab({ onToast, onUserReviewsDeleted }: Props) {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [show, setShow] = useState<Show>('all');
  const [pending, setPending] = useState<Pending | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [dropReviews, setDropReviews] = useState(false);
  /** Standart gündəlik AI limiti (upgrade-v12.sql yoxdursa, null) */
  const [defaultLimit, setDefaultLimit] = useState<number | null>(null);
  const [aiDraft, setAiDraft] = useState('');

  const load = useCallback(() => {
    setError(null);
    fetchAdminUsers()
      .then(setUsers)
      .catch((err) => setError(err instanceof Error ? err.message : 'Yükləmək alınmadı'));
  }, []);

  useEffect(load, [load]);

  useEffect(() => {
    fetchAiSettings()
      .then((s) => setDefaultLimit(s.defaultLimit))
      .catch(() => setDefaultLimit(null));
  }, []);

  const rows = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return (users ?? []).filter((u) => (show === 'all' || (show === 'admins' ? u.isAdmin : u.isBlocked)) && (!q || u.email.toLowerCase().includes(q)));
  }, [users, filter, show]);

  const patch = (id: string, change: Partial<AdminUser>) => setUsers((list) => (list ?? []).map((x) => (x.id === id ? { ...x, ...change } : x)));

  const ask = (id: string, kind: Pending['kind'], aiValue = '') => {
    setPending({ id, kind });
    setAiDraft(aiValue);
    setReason('');
    setDropReviews(false);
  };

  const run = async (u: AdminUser, task: () => Promise<string>) => {
    setBusyId(u.id);
    try {
      onToast(await task());
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Alınmadı');
    } finally {
      setBusyId(null);
      setPending(null);
    }
  };

  const toggleAdmin = (u: AdminUser) =>
    run(u, async () => {
      await setUserAdmin(u.id, !u.isAdmin);
      patch(u.id, { isAdmin: !u.isAdmin });
      return u.isAdmin ? `${u.email} artıq admin deyil` : `${u.email} admin edildi`;
    });

  const block = (u: AdminUser) =>
    run(u, async () => {
      const removed = await setUserBlocked(u.id, true, reason.trim(), dropReviews);
      patch(u.id, { isBlocked: true, blockedReason: reason.trim(), blockedAt: new Date().toISOString(), reviews: dropReviews ? 0 : u.reviews });
      if (removed > 0) onUserReviewsDeleted(u.id);
      return `${u.email} bloklandı${removed ? `, ${removed} rəyi silindi` : ''}`;
    });

  const unblock = (u: AdminUser) =>
    run(u, async () => {
      await setUserBlocked(u.id, false);
      patch(u.id, { isBlocked: false, blockedReason: '', blockedAt: '' });
      return `${u.email} blokdan çıxarıldı`;
    });

  const saveAiLimit = (u: AdminUser, limit: number | null) =>
    run(u, async () => {
      if (limit !== null && (!Number.isFinite(limit) || limit < 0 || limit > 10000)) throw new Error('Limit 0 ilə 10000 arasında olmalıdır');
      await setUserAiLimit(u.id, limit);
      patch(u.id, { aiLimit: limit });
      if (limit === null) return `${u.email}: standart AI limiti (${defaultLimit ?? '—'}) işləyir`;
      return limit === 0 ? `${u.email}: AI söhbət bağlandı` : `${u.email}: gündəlik AI limiti ${limit} oldu`;
    });

  const blockedCount = users?.filter((u) => u.isBlocked).length ?? 0;
  const hint = users ? `${rows.length} / ${users.length}, ${users.filter((u) => u.isAdmin).length} admin, ${blockedCount} bloklanıb` : undefined;

  return (
    <Panel title="İstifadəçilər" hint={hint}>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <label className="relative min-w-[200px] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
          <span className="sr-only">E-poçtla axtar</span>
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="E-poçt" className="field w-full pl-9" />
        </label>
        <select value={show} onChange={(e) => setShow(e.target.value as Show)} className="field" aria-label="Göstər">
          <option value="all">Hamısı</option>
          <option value="admins">Adminlər</option>
          <option value="blocked">Bloklananlar</option>
        </select>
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
          {rows.map((u) => {
            const busy = busyId === u.id;
            const asking = pending?.id === u.id ? pending.kind : null;
            return (
              <li key={u.id} className={`flex flex-wrap items-center gap-x-4 gap-y-2 py-3 ${u.isBlocked ? 'opacity-80' : ''}`}>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-white">
                    <span className={`truncate ${u.isBlocked ? 'line-through decoration-rose-400/60' : ''}`}>{u.email}</span>
                    {u.isAdmin && <span className="rounded-full bg-sky2/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sky2">admin</span>}
                    {u.isBlocked && <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-300">bloklanıb</span>}
                    {u.isSelf && <span className="text-xs font-normal text-slate-500">(siz)</span>}
                  </div>
                  <div className="truncate text-xs text-slate-500">
                    Qeydiyyat: {fmtDate(u.createdAt) || '—'} · Son giriş: {fmtDate(u.lastSignIn) || 'heç vaxt'}
                    {u.isBlocked && ` · Bloklanıb: ${fmtDate(u.blockedAt) || '—'}${u.blockedReason ? `, səbəb: ${u.blockedReason}` : ''}`}
                  </div>
                </div>
                <div className="num flex gap-3 text-xs text-slate-400">
                  <span title="Rəylər">{u.reviews} rəy</span>
                  <span title="Seçilmişlər">{u.favorites} seçilmiş</span>
                  <span title="Qiymət xəbərdarlıqları">{u.alerts} xəbərdarlıq</span>
                  {defaultLimit !== null && (
                    <span
                      title={u.aiLimit === null ? 'Bu gün verdiyi AI sualları / standart limit' : 'Bu gün verdiyi AI sualları / xüsusi limit'}
                      className={u.aiLimit === 0 ? 'text-rose-300' : u.aiLimit !== null ? 'text-sky2' : ''}
                    >
                      AI: {u.aiUsedToday}/{u.aiLimit ?? defaultLimit}
                      {u.aiLimit === 0 ? ' (bağlı)' : u.aiLimit !== null ? ' (xüsusi)' : ''}
                    </span>
                  )}
                </div>

                {asking === 'ai' ? (
                  <div className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-sky2/30 bg-sky2/5 px-3 py-2.5">
                    <label className="flex items-center gap-2 text-xs text-slate-300">
                      Gündəlik AI limiti
                      <input
                        type="number"
                        min={0}
                        max={10000}
                        value={aiDraft}
                        onChange={(e) => setAiDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && aiDraft.trim() !== '') saveAiLimit(u, Math.round(Number(aiDraft)));
                        }}
                        className="field w-24 !py-1.5 text-xs"
                        autoFocus
                      />
                    </label>
                    <span className="text-[11px] text-slate-500">
                      0 = AI bağlı · standart: {defaultLimit ?? '—'} · bu gün {u.aiUsedToday} sual verib
                    </span>
                    <button type="button" className="btn-ghost !py-1.5 text-xs" disabled={busy || aiDraft.trim() === ''} onClick={() => saveAiLimit(u, Math.round(Number(aiDraft)))}>
                      {busy ? <Loader2 size={14} className="animate-spin" /> : 'Saxla'}
                    </button>
                    {u.aiLimit !== null && (
                      <button type="button" className="btn-ghost !py-1.5 text-xs" disabled={busy} onClick={() => saveAiLimit(u, null)}>
                        Standarta qaytar
                      </button>
                    )}
                    <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => setPending(null)}>
                      Ləğv et
                    </button>
                  </div>
                ) : asking === 'block' ? (
                  <div className="flex w-full flex-wrap items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/5 px-3 py-2.5">
                    <label className="min-w-[200px] flex-1">
                      <span className="sr-only">Bloklama səbəbi</span>
                      <input
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        maxLength={300}
                        placeholder="Səbəb (istəyə görə): spam, təhqir..."
                        className="field w-full !py-1.5 text-xs"
                        autoFocus
                      />
                    </label>
                    <label className="flex items-center gap-2 text-xs text-slate-300">
                      <input type="checkbox" checked={dropReviews} onChange={(e) => setDropReviews(e.target.checked)} className="h-4 w-4 accent-rose-400" disabled={u.reviews === 0} />
                      Rəylərini də sil ({u.reviews})
                    </label>
                    <button type="button" className="btn-ghost !border-rose-500/50 !py-1.5 text-xs !text-rose-300" disabled={busy} onClick={() => block(u)}>
                      {busy ? <Loader2 size={14} className="animate-spin" /> : 'Blokla'}
                    </button>
                    <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => setPending(null)}>
                      Ləğv et
                    </button>
                  </div>
                ) : asking ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-300">{asking === 'unblock' ? 'Blokdan çıxarılsın?' : u.isAdmin ? 'Admin hüququ alınsın?' : 'Admin edilsin?'}</span>
                    <button type="button" className="btn-ghost !py-1.5 text-xs" disabled={busy} onClick={() => (asking === 'unblock' ? unblock(u) : toggleAdmin(u))}>
                      {busy ? <Loader2 size={14} className="animate-spin" /> : 'Bəli'}
                    </button>
                    <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => setPending(null)}>
                      Xeyr
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {defaultLimit !== null && (
                      <button
                        type="button"
                        className="btn-ghost !py-1.5 text-xs"
                        onClick={() => ask(u.id, 'ai', String(u.aiLimit ?? defaultLimit))}
                        title="Bu istifadəçinin gündəlik AI sual limitini dəyiş"
                      >
                        <Gauge size={14} className="text-sky2" /> AI limiti
                      </button>
                    )}
                    {u.isSelf ? (
                      <span className="text-xs text-slate-600">Admin və blok hüququnu öz hesabınızda dəyişə bilməzsiniz</span>
                    ) : (
                      <>
                        {!u.isBlocked && (
                          <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => ask(u.id, 'admin')}>
                            {u.isAdmin ? <ShieldOff size={14} className="text-rose-300" /> : <Shield size={14} className="text-sky2" />}
                            {u.isAdmin ? 'Admindən çıxar' : 'Admin et'}
                          </button>
                        )}
                        {u.isBlocked ? (
                          <button type="button" className="btn-ghost !py-1.5 text-xs" onClick={() => ask(u.id, 'unblock')}>
                            <UserCheck size={14} className="text-good" /> Blokdan çıxar
                          </button>
                        ) : (
                          !u.isAdmin && (
                            <button type="button" className="btn-ghost !py-1.5 text-xs hover:!text-rose-300" onClick={() => ask(u.id, 'block')}>
                              <Ban size={14} className="text-rose-300" /> Blokla
                            </button>
                          )
                        )}
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
