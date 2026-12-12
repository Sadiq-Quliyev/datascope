import { Loader2, RefreshCw, Save, ThumbsDown } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { EmptyNote, Panel } from '../../components/Widgets';
import { fetchAiSettings, fetchAiStats, fmtDate, saveAiSettings } from '../../lib/api';
import type { AiSettings, AiStats } from '../../lib/api';

const MODELS = [
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5 · ucuz, sürətli (tövsiyə)' },
  { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5 · daha ağıllı, orta qiymət' },
  { id: 'claude-opus-5-5', label: 'Opus 5.5 · ən güclü, ən bahalı' },
];

const DAYS = 14;
const axisTick = { fill: '#94A3B8', fontSize: 11 };
const tipStyle = { background: 'rgb(var(--c-panel))', border: '1px solid rgb(var(--c-line))', borderRadius: 12, fontSize: 12, color: 'rgb(var(--c-text))' };

function Tile({ label, value, note }: { label: string; value: string | number; note?: string }) {
  return (
    <div className="card px-4 py-3">
      <div className="text-xs text-slate-400">{label}</div>
      <div className="num mt-1 text-2xl font-semibold text-white">{value}</div>
      {note && <div className="mt-0.5 text-[11px] text-slate-500">{note}</div>}
    </div>
  );
}

const fmtNum = (n: number) => new Intl.NumberFormat('az-AZ').format(n);

/** Son 14 gün: boş günlər də 0 ilə göstərilir (Bakı vaxtı) */
function fillDays(daily: AiStats['daily']) {
  const byDay = new Map(daily.map((d) => [d.day, d]));
  const out: { day: string; label: string; ok: number; errors: number }[] = [];
  const now = new Date(Date.now() + 4 * 3_600_000); // UTC+4
  for (let i = DAYS - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86_400_000);
    const key = d.toISOString().slice(0, 10);
    const hit = byDay.get(key);
    out.push({ day: key, label: `${d.getUTCDate()}.${String(d.getUTCMonth() + 1).padStart(2, '0')}`, ok: (hit?.count ?? 0) - (hit?.errors ?? 0), errors: hit?.errors ?? 0 });
  }
  return out;
}

function QuestionList({ items, empty }: { items: { q: string; n: number }[]; empty: string }) {
  if (!items.length) return <EmptyNote>{empty}</EmptyNote>;
  return (
    <ol className="space-y-1.5 text-sm">
      {items.map((x, i) => (
        <li key={`${x.q}-${i}`} className="flex items-start gap-3">
          <span className="num w-5 shrink-0 text-right text-xs text-slate-500">{i + 1}.</span>
          <span className="min-w-0 flex-1 text-slate-200">{x.q}</span>
          <span className="num shrink-0 text-xs text-slate-400">{x.n}×</span>
        </li>
      ))}
    </ol>
  );
}

interface Props {
  onToast: (text: string) => void;
}

export function AiTab({ onToast }: Props) {
  const [settings, setSettings] = useState<AiSettings | null>(null);
  const [draft, setDraft] = useState<AiSettings | null>(null);
  const [stats, setStats] = useState<AiStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    setError(null);
    Promise.all([fetchAiSettings(), fetchAiStats(DAYS)])
      .then(([s, st]) => {
        setSettings(s);
        setDraft(s);
        setStats(st);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Yükləmək alınmadı'));
  }, []);

  useEffect(load, [load]);

  const chart = useMemo(() => (stats ? fillDays(stats.daily) : []), [stats]);
  const dirty = Boolean(draft && settings && JSON.stringify(draft) !== JSON.stringify(settings));

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      await saveAiSettings(draft);
      setSettings(draft);
      onToast('AI ayarları saxlanıldı');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Saxlamaq alınmadı');
    } finally {
      setSaving(false);
    }
  };

  if (error) return <EmptyNote>{error}</EmptyNote>;
  if (!draft || !stats) {
    return (
      <div className="grid place-items-center py-8 text-slate-400">
        <Loader2 className="animate-spin" />
      </div>
    );
  }

  const rated = stats.liked + stats.disliked;
  const limitField = (key: 'defaultLimit' | 'guestLimit', label: string, hint: string) => (
    <label className="block">
      <span className="text-xs text-slate-400">{label}</span>
      <input
        type="number"
        min={0}
        max={10000}
        value={draft[key]}
        onChange={(e) => setDraft({ ...draft, [key]: Math.max(0, Math.min(10000, Math.round(Number(e.target.value) || 0))) })}
        className="field mt-1 w-full"
      />
      <span className="mt-1 block text-[11px] text-slate-500">{hint}</span>
    </label>
  );

  return (
    <div className="space-y-5">
      <Panel title="AI söhbət ayarları" hint={settings?.updatedAt ? `Son dəyişiklik: ${fmtDate(settings.updatedAt)}` : undefined}>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <label className="flex items-start gap-3 rounded-xl border border-line px-3 py-3">
            <input type="checkbox" checked={draft.enabled} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} className="mt-0.5 h-4 w-4 accent-sky-400" />
            <span>
              <span className="block text-sm font-medium text-white">AI söhbət açıqdır</span>
              <span className="block text-[11px] text-slate-500">Söndürülsə, bütün cavabları daxili axtarış mühərriki yazır.</span>
            </span>
          </label>
          {limitField('defaultLimit', 'Standart gündəlik limit (istifadəçi)', 'Hər hesab üçün gündə neçə sual. Ayrıca limit “İstifadəçilər” bölməsində qoyulur.')}
          {limitField('guestLimit', 'Qonaq limiti (hesabsız)', 'Daxil olmamış ziyarətçilər üçün, IP ünvanına görə. 0 = qonaqlara AI bağlı.')}
          <label className="block">
            <span className="text-xs text-slate-400">Model</span>
            <select value={draft.model} onChange={(e) => setDraft({ ...draft, model: e.target.value })} className="field mt-1 w-full">
              {MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
              {!MODELS.some((m) => m.id === draft.model) && <option value={draft.model}>{draft.model}</option>}
            </select>
            <span className="mt-1 block text-[11px] text-slate-500">Limitlər gecə saat 00:00-da (Bakı vaxtı) yenilənir.</span>
          </label>
        </div>
        <div className="mt-4 flex items-center gap-2">
          <button type="button" className="btn-primary" disabled={!dirty || saving} onClick={save}>
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />} Saxla
          </button>
          {dirty && (
            <button type="button" className="btn-ghost" onClick={() => setDraft(settings)}>
              Ləğv et
            </button>
          )}
          <button type="button" className="btn-ghost ml-auto" onClick={load} aria-label="Yenilə" title="Yenilə">
            <RefreshCw size={15} />
          </button>
        </div>
      </Panel>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Bu gün verilən suallar" value={fmtNum(stats.today)} note={stats.todayGuests ? `${stats.todayGuests} qonaqdan` : 'qonaq sualı yoxdur'} />
        <Tile label={`Son ${DAYS} gündə`} value={fmtNum(stats.period)} note={stats.errors ? `${stats.errors} xəta` : 'xəta yoxdur'} />
        <Tile label="Faydalı cavablar (👍)" value={rated ? `${Math.round((stats.liked / rated) * 100)}%` : '—'} note={rated ? `${stats.liked} 👍 · ${stats.disliked} 👎` : 'hələ rəy yoxdur'} />
        <Tile label="Uyğun elan tapılmayan" value={fmtNum(stats.noResult)} note={`token: ${fmtNum(stats.inputTokens)} giriş · ${fmtNum(stats.outputTokens)} çıxış`} />
      </div>

      <Panel title="Gündəlik AI sualları" hint={`Son ${DAYS} gün, Bakı vaxtı`}>
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chart} margin={{ left: -16, right: 8, top: 8 }}>
              <CartesianGrid stroke="#1E293B" vertical={false} />
              <XAxis dataKey="label" tick={axisTick} stroke="#1E293B" interval="preserveStartEnd" />
              <YAxis allowDecimals={false} tick={axisTick} stroke="#1E293B" />
              <Tooltip
                cursor={{ fill: 'rgba(56,189,248,0.06)' }}
                contentStyle={tipStyle}
                formatter={(v, name) => [Number(v), name === 'ok' ? 'Cavablandı' : 'Xəta']}
                labelFormatter={(label) => `Tarix: ${label}`}
              />
              <Bar dataKey="ok" stackId="a" fill="#38BDF8" radius={[0, 0, 0, 0]} barSize={18} />
              <Bar dataKey="errors" stackId="a" fill="#FB7185" radius={[4, 4, 0, 0]} barSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="mt-2 flex gap-4 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <i className="h-2.5 w-2.5 rounded-full bg-sky2" /> Cavablandı
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="h-2.5 w-2.5 rounded-full bg-rose-400" /> Xəta
          </span>
        </div>
      </Panel>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-2">
        <Panel title="Ən çox verilən suallar" hint={`Son ${DAYS} gün`}>
          <QuestionList items={stats.topQuestions} empty="Hələ sual yoxdur." />
        </Panel>
        <Panel title="Uyğun elan tapılmayan suallar" hint="Bu kateqoriyalara elan əlavə etmək olar">
          <QuestionList items={stats.unanswered} empty="Bütün suallara uyğun elan tapılıb." />
        </Panel>
        <Panel title="Son bəyənilməyən cavablar (👎)">
          {stats.dislikedRecent.length ? (
            <ul className="space-y-2 text-sm">
              {stats.dislikedRecent.map((d, i) => (
                <li key={`${d.at}-${i}`} className="flex items-start gap-2">
                  <ThumbsDown size={13} className="mt-1 shrink-0 text-rose-300" />
                  <span className="min-w-0 flex-1 text-slate-200">{d.q}</span>
                  <span className="num shrink-0 text-xs text-slate-500">{fmtDate(d.at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyNote>Bəyənilməyən cavab yoxdur.</EmptyNote>
          )}
        </Panel>
        <Panel title="Ən aktiv istifadəçilər" hint={`Son ${DAYS} gün`}>
          {stats.topUsers.length ? (
            <ul className="space-y-1.5 text-sm">
              {stats.topUsers.map((u) => (
                <li key={u.email} className="flex items-center gap-3">
                  <span className="min-w-0 flex-1 truncate text-slate-200">{u.email}</span>
                  <span className="num text-xs text-slate-400">{u.n} sual</span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyNote>Hələ daxil olmuş istifadəçi sual verməyib.</EmptyNote>
          )}
        </Panel>
      </div>
    </div>
  );
}
