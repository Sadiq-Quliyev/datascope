import { Bell, Database, Languages, Download, KeyRound, Loader2, LogOut, MapPin, Monitor, Moon, Palette, Search, Sun, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { COUNTRIES } from '../data/mockData';
import type { Settings, Theme } from '../lib/settings';
import { LANGS, t } from '../lib/i18n';
import { canInstall, isInstalled, onInstallChange, promptInstall } from '../lib/install';
import { supabase } from '../lib/supabase';

interface Props {
  settings: Settings;
  userEmail: string | null;
  counts: { recent: number; chat: number; favorites: number };
  onChange: (patch: Partial<Settings>) => void;
  onClearRecent: () => void;
  onClearChat: () => void;
  onClearFavorites: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onClose: () => void;
  onToast: (text: string) => void;
}

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3">
      <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-slate-400">
        <span className="text-sky2">{icon}</span>
        {title}
      </h3>
      <div className="grid gap-2.5">{children}</div>
    </section>
  );
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-line px-3 py-2.5 hover:border-sky2/40">
      <span className="text-sm text-slate-200">
        {label}
        {hint && <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>}
      </span>
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-sky-400" />
    </label>
  );
}

/** Saytı masaüstü proqramı kimi quraşdırmaq */
function InstallApp({ onToast }: { onToast: (text: string) => void }) {
  const [, rerender] = useState(0);
  useEffect(() => onInstallChange(() => rerender((n) => n + 1)), []);
  const installed = isInstalled();
  const ready = canInstall();
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 text-sm">
      <span className="text-slate-200">
        {installed ? t('DataScope proqram kimi açılıb') : t('DataScope-u proqram kimi quraşdır')}
        <span className="mt-0.5 block text-xs text-slate-500">
          {installed
            ? t('Proqram ayrıca pəncərədə işləyir və həmişə saytın son versiyasını göstərir.')
            : ready
              ? t('Masaüstündə və Başlat menyusunda ikon yaranır, ayrıca pəncərədə açılır.')
              : t('Chrome və ya Edge-də ünvan sətrinin sağındakı “Quraşdır” ikonuna basın. Safari (Mac): Fayl → Dock-a əlavə et. Telefonda: Paylaş → Əsas ekrana əlavə et.')}
        </span>
      </span>
      {!installed && ready && (
        <button
          type="button"
          className="btn-primary shrink-0 !py-1.5 text-xs"
          onClick={async () => {
            if (await promptInstall()) onToast(t('DataScope quraşdırıldı'));
          }}
        >
          <Download size={14} /> {t('Quraşdır')}
        </button>
      )}
    </div>
  );
}

/** "Təmizlə" düyməsi: ikinci kliklə təsdiq istəyir. */
function ClearRow({ label, count, unit, onClear }: { label: string; count: number; unit: string; onClear: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 text-sm">
      <span className="text-slate-200">
        {label} <span className="num text-xs text-slate-500">({count} {unit})</span>
      </span>
      {sure ? (
        <span className="flex items-center gap-2">
          <button
            type="button"
            className="btn-ghost !border-rose-500/50 !py-1 text-xs !text-rose-300"
            onClick={() => {
              onClear();
              setSure(false);
            }}
          >
            {t('Bəli, təmizlə')}
          </button>
          <button type="button" className="btn-ghost !py-1 text-xs" onClick={() => setSure(false)}>
            {t('Xeyr')}
          </button>
        </span>
      ) : (
        <button type="button" className="btn-ghost !py-1 text-xs hover:!text-rose-300" disabled={count === 0} onClick={() => setSure(true)}>
          <Trash2 size={13} /> {t('Təmizlə')}
        </button>
      )}
    </div>
  );
}

function PasswordForm({ email, onToast }: { email: string; onToast: (text: string) => void }) {
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!current) return setError(t('Hazırkı şifrəni yazın.'));
    if (password.length < 6) return setError(t('Yeni şifrə ən azı 6 simvol olmalıdır.'));
    if (password !== repeat) return setError(t('Yeni şifrələr eyni deyil.'));
    if (password === current) return setError(t('Yeni şifrə köhnəsindən fərqli olmalıdır.'));
    if (!supabase) return setError(t('Baza qoşulmayıb.'));
    setBusy(true);
    setError(null);
    // Hazırkı şifrəni yoxlayırıq: eyni e-poçtla yenidən daxil olmaq alınmırsa, şifrə səhvdir
    const check = await supabase.auth.signInWithPassword({ email, password: current });
    if (check.error) {
      setBusy(false);
      setError(/invalid login credentials/i.test(check.error.message) ? t('Hazırkı şifrə yanlışdır.') : `${t('Alınmadı')}: ${check.error.message}`);
      return;
    }
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err) {
      setError(/different from the old/i.test(err.message) ? t('Yeni şifrə köhnəsindən fərqli olmalıdır.') : `${t('Alınmadı')}: ${err.message}`);
      return;
    }
    setCurrent('');
    setPassword('');
    setRepeat('');
    onToast(t('Şifrə dəyişdirildi'));
  };

  return (
    <form onSubmit={submit} className="grid gap-2 rounded-xl border border-line px-3 py-3" noValidate>
      <span className="text-sm text-slate-200">{t('Şifrəni dəyiş')}</span>
      <input
        type="password"
        value={current}
        onChange={(e) => setCurrent(e.target.value)}
        placeholder={t('Hazırkı şifrə')}
        autoComplete="current-password"
        className="field !py-1.5"
      />
      <div className="flex flex-wrap gap-2">
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={t('Yeni şifrə')} autoComplete="new-password" className="field min-w-[140px] flex-1 !py-1.5" />
        <input type="password" value={repeat} onChange={(e) => setRepeat(e.target.value)} placeholder={t('Təkrar')} autoComplete="new-password" className="field min-w-[140px] flex-1 !py-1.5" />
        <button type="submit" className="btn-primary !py-1.5 text-xs" disabled={busy || !current || !password}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <KeyRound size={14} />} {t('Saxla')}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-xs text-rose-300">
          {error}
        </p>
      )}
    </form>
  );
}

const THEMES: { id: Theme; label: string; icon: ReactNode }[] = [
  { id: 'dark', label: 'Tünd', icon: <Moon size={18} /> },
  { id: 'light', label: 'Açıq', icon: <Sun size={18} /> },
  { id: 'system', label: 'Cihaza uyğun', icon: <Monitor size={18} /> },
];

export function SettingsModal(p: Props) {
  const { settings: s, onChange, onClose } = p;
  const cities = COUNTRIES.find((c) => c.name === s.country)?.cities ?? [];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-3 sm:p-6" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="settings-title" className="card flex max-h-[92dvh] w-full max-w-lg animate-rise flex-col overflow-hidden shadow-2xl">
        <header className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 id="settings-title" className="text-base font-semibold text-white">
            {t('Tənzimləmələr')}
          </h2>
          <button type="button" onClick={onClose} aria-label={t('Bağla')} className="rounded-lg p-1.5 text-slate-400 hover:text-white">
            <X size={18} />
          </button>
        </header>

        <div className="scroll-thin grid flex-1 gap-6 overflow-y-auto px-5 py-5">
          <Section icon={<Palette size={14} />} title={t('Görünüş')}>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t('Tema')}>
              {THEMES.map(({ id, label, icon }) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={s.theme === id}
                  onClick={() => onChange({ theme: id })}
                  className={`flex flex-col items-center gap-1.5 rounded-xl border px-3 py-3 text-xs transition ${
                    s.theme === id ? 'border-sky2/60 bg-sky2/10 text-sky2' : 'border-line text-slate-300 hover:border-sky2/40'
                  }`}
                >
                  {icon}
                  {t(label)}
                </button>
              ))}
            </div>
          </Section>

          <Section icon={<Languages size={14} />} title={t('Saytın dili')}>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t('Saytın dili')}>
              {LANGS.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  role="radio"
                  aria-checked={s.lang === l.id}
                  onClick={() => onChange({ lang: l.id })}
                  className={`rounded-xl border px-3 py-2.5 text-xs transition ${
                    s.lang === l.id ? 'border-sky2/60 bg-sky2/10 text-sky2' : 'border-line text-slate-300 hover:border-sky2/40'
                  }`}
                >
                  <b className="block text-sm">{l.short}</b>
                  {l.name}
                </button>
              ))}
            </div>
          </Section>

          <Section icon={<Download size={14} />} title={t('Proqram')}>
            <InstallApp onToast={p.onToast} />
          </Section>

          <Section icon={<MapPin size={14} />} title={t('Məkan')}>
            <div className="grid grid-cols-2 gap-2">
              <label className="grid gap-1 text-xs text-slate-400">
                {t('Ölkə')}
                <select
                  value={s.country}
                  onChange={(e) => {
                    const country = e.target.value;
                    onChange({ country, city: COUNTRIES.find((c) => c.name === country)?.cities[0] ?? s.city });
                  }}
                  className="field"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.name} value={c.name}>{t(c.name)}</option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-xs text-slate-400">
                {t('Şəhər')}
                <select value={s.city} onChange={(e) => onChange({ city: e.target.value })} className="field">
                  <option value="">{t('Hamısı')}</option>
                  {cities.map((c) => (
                    <option key={c} value={c}>{t(c)}</option>
                  ))}
                </select>
              </label>
            </div>
            <p className="text-xs text-slate-500">{t('Sayt açılanda bu şəhər seçilir. Yuxarıdakı şəhər seçimi də burada yadda qalır.')}</p>
          </Section>

          <Section icon={<Search size={14} />} title={t('Axtarış və elanlar')}>
            <Toggle
              label={t('Elana toxunanda orijinal saytı aç')}
              hint={t('turbo.az, bina.az, tap.az və s. Söndürsəniz, əvvəlcə elanın ətraflı pəncərəsi açılır.')}
              checked={s.openSource}
              onChange={(v) => onChange({ openSource: v })}
            />
            <Toggle label={t('Nəticələri əvvəlcə ucuzdan göstər')} hint={t('Yeni axtarışlarda və kateqoriya açanda.')} checked={s.cheapFirst} onChange={(v) => onChange({ cheapFirst: v })} />
          </Section>

          <Section icon={<Bell size={14} />} title={t('Bildirişlər')}>
            <Toggle
              label={t('Qiymət xəbərdarlıqları')}
              hint={t('İzlədiyiniz elanın qiyməti hədəfinizə düşəndə zəng ikonunda bildiriş.')}
              checked={s.alertNotifications}
              onChange={(v) => onChange({ alertNotifications: v })}
            />
          </Section>

          <Section icon={<Database size={14} />} title={t('Məlumat və məxfilik')}>
            <Toggle label={t('Axtarış tarixçəsini saxla')} hint={t('Ana səhifədə son axtarışlar. Söndürəndə mövcud tarixçə silinir.')} checked={s.saveHistory} onChange={(v) => onChange({ saveHistory: v })} />
            <ClearRow label={t('Axtarış tarixçəsi')} count={p.counts.recent} unit={t('sorğu')} onClear={p.onClearRecent} />
            <ClearRow label={t('AI söhbət tarixçəsi')} count={p.counts.chat} unit={t('mesaj')} onClear={p.onClearChat} />
            <ClearRow label={t('Seçilmişlər')} count={p.counts.favorites} unit={t('elan')} onClear={p.onClearFavorites} />
          </Section>

          <Section icon={<KeyRound size={14} />} title={t('Hesab')}>
            {p.userEmail ? (
              <>
                <div className="rounded-xl border border-line px-3 py-2.5 text-sm text-slate-200">
                  <span className="text-xs text-slate-500">{t('E-poçt')}</span>
                  <div className="truncate">{p.userEmail}</div>
                </div>
                <PasswordForm email={p.userEmail} onToast={p.onToast} />
                <button
                  type="button"
                  className="btn-ghost justify-start"
                  onClick={() => {
                    onClose();
                    p.onSignOut();
                  }}
                >
                  <LogOut size={15} /> {t('Hesabdan çıx')}
                </button>
              </>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line px-3 py-2.5 text-sm text-slate-400">
                {t('Seçilmişlər və söhbət yalnız bu brauzerdə saxlanır.')}
                <button
                  type="button"
                  className="btn-primary !py-1.5 text-xs"
                  onClick={() => {
                    onClose();
                    p.onSignIn();
                  }}
                >
                  {t('Daxil ol')}
                </button>
              </div>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
