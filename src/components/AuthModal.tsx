import { ArrowLeft, Check, Eye, EyeOff, KeyRound, Loader2, Lock, Mail, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { CATEGORIES, categoryCount } from '../data/mockData';
import { supabase } from '../lib/supabase';
import { t } from '../lib/i18n';
import { LogoMark } from './Logo';

/** signin/signup: adi giriş; reset: bərpa linki istəmək; recover: linkdən gəlib yeni şifrə qoymaq */
export type AuthMode = 'signin' | 'signup' | 'reset' | 'recover';

interface Props {
  initialMode?: AuthMode;
  onClose: () => void;
  onToast: (text: string) => void;
}

const ERRORS: [string, string][] = [
  ['Invalid login credentials', 'E-poçt və ya şifrə yanlışdır.'],
  ['User is banned', 'Bu hesab bloklanıb. Səhv olduğunu düşünürsünüzsə, sayt administrasiyası ilə əlaqə saxlayın.'],
  ['User already registered', 'Bu e-poçt ilə artıq hesab var. Daxil olun.'],
  ['Email not confirmed', 'E-poçt hələ təsdiqlənməyib. Gələn qutunuzdakı linkə keçin.'],
  ['Password should be at least', 'Şifrə ən azı 6 simvol olmalıdır.'],
  ['different from the old', 'Yeni şifrə köhnəsindən fərqli olmalıdır.'],
  ['rate limit', 'Çox cəhd edildi. Bir neçə dəqiqə sonra yenidən yoxlayın.'],
  ['Unable to validate email', 'E-poçt ünvanı düzgün deyil.'],
];

function translate(message: string): string {
  const hit = ERRORS.find(([key]) => message.toLowerCase().includes(key.toLowerCase()));
  return hit ? t(hit[1]) : `${t('Əməliyyat alınmadı')}: ${message}`;
}

const TAGLINES = ['Avtomobil, əmlak və elektronikanı bir yerdə müqayisə et', 'Qiymət düşəndə ilk sən xəbər tut', 'Sualını adi dildə yaz, AI cavablandırsın', 'Seçilmişlərin bütün cihazlarında'];

/* ------------------------------------------------------------------ */
/* Kiçik köməkçilər                                                    */
/* ------------------------------------------------------------------ */

/** Rəqəmi 0-dan hədəfə qədər yumşaq artırır. */
function useCountUp(target: number, ms = 1400): number {
  const [value, setValue] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setValue(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      setValue(Math.round(target * (1 - Math.pow(1 - t, 3))));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return value;
}

/** 0–4: uzunluq, rəqəm, böyük hərf, simvol */
function strength(pw: string): number {
  if (!pw) return 0;
  let s = pw.length >= 8 ? 1 : 0;
  if (/\d/.test(pw)) s++;
  if (/[A-ZƏĞİÖŞÜÇ]/.test(pw)) s++;
  if (/[^A-Za-z0-9ƏəĞğİıÖöŞşÜüÇç]/.test(pw)) s++;
  return Math.max(pw.length >= 6 ? 1 : 0, s);
}
const STRENGTH = [
  { label: '', color: 'bg-line' },
  { label: 'Zəif', color: 'bg-rose-500' },
  { label: 'Orta', color: 'bg-amber-500' },
  { label: 'Yaxşı', color: 'bg-sky-500' },
  { label: 'Güclü', color: 'bg-emerald-500' },
];

function Field({ icon, children, right }: { icon: ReactNode; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="auth-field relative flex items-center rounded-xl border border-line bg-night/60 transition focus-within:border-sky2/70 focus-within:shadow-[0_0_0_4px_rgb(var(--c-sky2)/0.12)]">
      <span className="pointer-events-none pl-3.5 text-slate-500">{icon}</span>
      {children}
      {right}
    </div>
  );
}

// Çərçivəni sahənin özü çəkir, ona görə inputun öz fokus halqası söndürülür
const inputCls = 'w-full min-w-0 bg-transparent px-3 py-3 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus-visible:ring-0 focus-visible:ring-offset-0';

/* ------------------------------------------------------------------ */
/* Sol tərəf: animasiyalı vitrin (həmişə tünd)                          */
/* ------------------------------------------------------------------ */

function Showcase() {
  const [tag, setTag] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setTag((i) => (i + 1) % TAGLINES.length), 3200);
    return () => window.clearInterval(t);
  }, []);

  // Saytdakı ən çox elanı olan 3 kateqoriya (real saylar)
  const top = useMemo(
    () =>
      CATEGORIES.map((c) => ({ c, n: categoryCount(c.id) }))
        .filter((x) => x.n > 0)
        .sort((a, b) => b.n - a.n)
        .slice(0, 3),
    [],
  );
  const total = useMemo(() => CATEGORIES.reduce((s, c) => s + categoryCount(c.id), 0), []);
  const filled = useMemo(() => CATEGORIES.filter((c) => categoryCount(c.id) > 0).length, []);
  const totalUp = useCountUp(total);
  const filledUp = useCountUp(filled, 900);

  return (
    <div className="auth-showcase relative hidden overflow-hidden bg-[#050A18] lg:flex lg:w-[52%] lg:flex-col lg:justify-between lg:p-12">
      {/* hərəkət edən fon */}
      <div className="auth-grid absolute inset-0" />
      <span className="auth-blob left-[-10%] top-[-10%] h-[420px] w-[420px] bg-[#2563EB]" />
      <span className="auth-blob auth-blob-2 bottom-[-15%] right-[-10%] h-[380px] w-[380px] bg-[#38BDF8]" />
      <span className="auth-blob auth-blob-3 left-[35%] top-[40%] h-[260px] w-[260px] bg-[#10B981]" />

      <div className="relative flex items-center gap-3">
        <div className="auth-float">
          <div className="auth-orbit">
            <LogoMark size={48} />
          </div>
        </div>
        <div>
          <div className="text-xl font-bold tracking-tight text-[#F8FAFC]">
            DataScope <span className="auth-shimmer-text">AI</span>
          </div>
          <div className="text-xs text-[#94A3B8]">{t('Axtar • Analiz et • Daha yaxşı qərar ver')}</div>
        </div>
      </div>

      <div className="relative">
        <h2 className="text-4xl font-extrabold leading-tight tracking-tight text-[#F8FAFC] xl:text-5xl">
          {t('Ağıllı seçim')}
          <br />
          <span className="auth-shimmer-text">{t('bir axtarışla')}</span> {t('başlayır')}
        </h2>
        <p key={tag} className="auth-in mt-5 h-6 text-base text-[#BAE6FD]">
          {t(TAGLINES[tag])}
        </p>

        {/* üzən kateqoriya kartları */}
        <div className="relative mt-10 h-48">
          <svg className="absolute inset-x-0 bottom-2 h-28 w-full" viewBox="0 0 400 100" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="auth-area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#38BDF8" stopOpacity="0.35" />
                <stop offset="1" stopColor="#38BDF8" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path className="auth-area" d="M0 80 C 40 70, 70 40, 110 52 S 180 85, 220 55 S 300 15, 340 30 S 390 20, 400 12 L400 100 L0 100Z" fill="url(#auth-area)" />
            <path className="auth-draw" d="M0 80 C 40 70, 70 40, 110 52 S 180 85, 220 55 S 300 15, 340 30 S 390 20, 400 12" fill="none" stroke="#38BDF8" strokeWidth="2.5" strokeLinecap="round" />
          </svg>
          {top.map(({ c, n }, i) => {
            const Icon = c.icon;
            const pos = ['left-0 top-2', 'left-[34%] top-14', 'right-0 top-0'][i];
            return (
              <div
                key={c.id}
                className={`auth-card absolute ${pos} flex items-center gap-3 rounded-2xl border border-[rgba(255,255,255,0.1)] bg-[rgba(255,255,255,0.06)] px-4 py-3 backdrop-blur-md`}
                style={{ animationDelay: `${i * 0.9}s, ${0.2 + i * 0.15}s` }}
              >
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#38BDF8]/15 text-[#7DD3FC]">
                  <Icon size={18} />
                </span>
                <span className="leading-tight">
                  <span className="block text-sm font-semibold text-[#F8FAFC]">{t(c.name)}</span>
                  <span className="num block text-xs text-[#94A3B8]">{t('{n} elan', { n })}</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="relative flex gap-10">
        {total > 0 && (
          <div>
            <div className="num text-3xl font-bold text-[#F8FAFC]">{totalUp}</div>
            <div className="text-xs text-[#94A3B8]">{t('elan')}</div>
          </div>
        )}
        {filled > 0 && (
          <div>
            <div className="num text-3xl font-bold text-[#F8FAFC]">{filledUp}</div>
            <div className="text-xs text-[#94A3B8]">{t('kateqoriya')}</div>
          </div>
        )}
        <div>
          <div className="text-3xl font-bold text-[#F8FAFC]">AZ · EN · RU</div>
          <div className="text-xs text-[#94A3B8]">{t('sorğu dilləri')}</div>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Giriş ekranı                                                        */
/* ------------------------------------------------------------------ */

export function AuthModal({ initialMode = 'signin', onClose, onToast }: Props) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [shake, setShake] = useState(0);
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose, busy]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setNotice(null);
    setPassword('');
    setRepeat('');
    window.setTimeout(() => emailRef.current?.focus(), 0);
  };

  const fail = (message: string) => {
    setError(message);
    setShake((n) => n + 1);
  };

  const finish = (text: string) => {
    setDone(true);
    onToast(text);
    window.setTimeout(onClose, 900);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || busy) return;
    setError(null);
    setNotice(null);

    if (mode !== 'recover' && !/^\S+@\S+\.\S+$/.test(email.trim())) return fail(t('E-poçt ünvanını düzgün yazın.'));
    if ((mode === 'signup' || mode === 'recover') && password.length < 6) return fail(t('Şifrə ən azı 6 simvol olmalıdır.'));
    if (mode === 'recover' && password !== repeat) return fail(t('Şifrələr eyni deyil.'));
    if (mode === 'signin' && !password) return fail(t('Şifrəni yazın.'));

    setBusy(true);
    try {
      if (mode === 'signin') {
        const { error: err } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (err) fail(translate(err.message));
        else finish(t('Xoş gəldiniz!'));
      } else if (mode === 'signup') {
        const { data, error: err } = await supabase.auth.signUp({ email: email.trim(), password });
        if (err) fail(translate(err.message));
        else if (data.session) finish(t('Hesab yaradıldı'));
        else {
          setMode('signin');
          setNotice(t('Təsdiq linki e-poçtunuza göndərildi. Linkə keçdikdən sonra daxil olun.'));
        }
      } else if (mode === 'reset') {
        const { error: err } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin });
        if (err) fail(translate(err.message));
        else setNotice(t('Hesab varsa, şifrəni bərpa linki e-poçtunuza göndərildi. Linkə keçin, sayt yeni şifrə soruşacaq.'));
      } else {
        const { error: err } = await supabase.auth.updateUser({ password });
        if (err) fail(translate(err.message));
        else finish(t('Yeni şifrə saxlanıldı'));
      }
    } catch {
      fail(t('Serverlə əlaqə qurulmadı. İnternet bağlantısını yoxlayın.'));
    } finally {
      setBusy(false);
    }
  };

  const level = strength(password);
  const titles: Record<AuthMode, [string, string]> = {
    signin: ['Yenidən xoş gəldiniz', 'Hesabınıza daxil olun və seçilmişlərinizə qayıdın.'],
    signup: ['Hesab yaradın', 'Pulsuzdur. Seçilmişlər və qiymət xəbərdarlıqları bütün cihazlarınızda.'],
    reset: ['Şifrəni bərpa edin', 'E-poçtunuzu yazın, bərpa linki göndərək.'],
    recover: ['Yeni şifrə təyin edin', 'Hesabınız üçün yeni şifrə yazın.'],
  };
  const submitLabel: Record<AuthMode, string> = { signin: 'Daxil ol', signup: 'Hesab yarat', reset: 'Bərpa linki göndər', recover: 'Şifrəni saxla' };

  return (
    <div className="auth-backdrop fixed inset-0 z-50 flex bg-night" role="dialog" aria-modal="true" aria-labelledby="auth-title">
      <Showcase />

      <div className="relative flex min-w-0 flex-1 items-center justify-center overflow-y-auto overflow-x-hidden p-5 sm:p-10">
        {/* kiçik ekranda da yumşaq fon */}
        <span className="auth-blob auth-blob-soft left-[-20%] top-[-10%] h-[320px] w-[320px] bg-[#2563EB] lg:hidden" />
        <span className="auth-blob auth-blob-soft auth-blob-2 bottom-[-10%] right-[-20%] h-[300px] w-[300px] bg-[#38BDF8] lg:hidden" />

        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label={t('Bağla')}
          className="absolute right-4 top-4 z-10 grid h-10 w-10 place-items-center rounded-full border border-line bg-panel/80 text-slate-400 transition hover:rotate-90 hover:text-white"
        >
          <X size={18} />
        </button>

        <div key={shake} className={`auth-in relative w-full max-w-[400px] ${shake ? 'auth-shake' : ''}`}>
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <LogoMark size={40} />
            <span className="text-lg font-bold text-white">
              DataScope <span className="auth-shimmer-text">AI</span>
            </span>
          </div>

          {done ? (
            <div className="grid place-items-center gap-4 py-16 text-center">
              <span className="auth-pop grid h-20 w-20 place-items-center rounded-full bg-gradient-to-br from-emerald-400 to-sky-500 text-[#fff] shadow-[0_0_60px_-10px_rgba(16,185,129,.7)]">
                <Check size={40} strokeWidth={3} />
              </span>
              <p className="text-lg font-semibold text-white">{t('Hazırdır!')}</p>
            </div>
          ) : (
            <>
              {(mode === 'signin' || mode === 'signup') && (
                <div className="relative mb-8 grid grid-cols-2 rounded-2xl border border-line bg-panel/70 p-1">
                  <span
                    aria-hidden="true"
                    className={`absolute inset-y-1 left-1 w-[calc(50%-4px)] rounded-xl bg-gradient-to-r from-brand to-sky2 shadow-glow transition-transform duration-300 ease-out ${mode === 'signup' ? 'translate-x-full' : ''}`}
                  />
                  {(['signin', 'signup'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => switchMode(m)}
                      aria-pressed={mode === m}
                      className={`relative z-10 rounded-xl py-2.5 text-sm font-semibold transition-colors ${mode === m ? 'auth-tab-on' : 'text-slate-400 hover:text-white'}`}
                    >
                      {m === 'signin' ? t('Daxil ol') : t('Qeydiyyat')}
                    </button>
                  ))}
                </div>
              )}
              {mode === 'reset' && (
                <button type="button" onClick={() => switchMode('signin')} className="mb-6 inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white">
                  <ArrowLeft size={15} /> {t('Girişə qayıt')}
                </button>
              )}

              <div key={mode} className="auth-in">
                <h1 id="auth-title" className="text-2xl font-bold tracking-tight text-white">
                  {t(titles[mode][0])}
                </h1>
                <p className="mt-1.5 text-sm text-slate-400">{t(titles[mode][1])}</p>

                {!supabase ? (
                  <p className="mt-6 rounded-xl border border-rate/40 bg-rate/10 px-4 py-3 text-sm leading-relaxed text-amber-100">
                    {t('Hesablar hələ qoşulmayıb. README-dəki “Əsl versiya” bölməsinə uyğun olaraq Supabase layihəsi yaradın və')} <code>.env.local</code> {t('faylını doldurun.')}
                  </p>
                ) : (
                  <form onSubmit={submit} noValidate className="mt-7 grid gap-3.5">
                    {mode !== 'recover' && (
                      <Field icon={<Mail size={17} />}>
                        <label className="sr-only" htmlFor="auth-email">
                          {t('E-poçt')}
                        </label>
                        <input
                          ref={emailRef}
                          id="auth-email"
                          type="email"
                          autoComplete="email"
                          autoFocus
                          placeholder={t('E-poçt')}
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className={inputCls}
                        />
                      </Field>
                    )}

                    {mode !== 'reset' && (
                      <Field
                        icon={<Lock size={17} />}
                        right={
                          <button
                            type="button"
                            onClick={() => setShow((v) => !v)}
                            aria-label={show ? t('Şifrəni gizlət') : t('Şifrəni göstər')}
                            className="mr-2 rounded-lg p-1.5 text-slate-500 transition hover:text-white"
                          >
                            {show ? <EyeOff size={17} /> : <Eye size={17} />}
                          </button>
                        }
                      >
                        <label className="sr-only" htmlFor="auth-password">
                          {mode === 'recover' ? t('Yeni şifrə') : t('Şifrə')}
                        </label>
                        <input
                          id="auth-password"
                          type={show ? 'text' : 'password'}
                          autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                          autoFocus={mode === 'recover'}
                          placeholder={mode === 'recover' ? t('Yeni şifrə') : t('Şifrə')}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className={inputCls}
                        />
                      </Field>
                    )}

                    {mode === 'recover' && (
                      <Field icon={<KeyRound size={17} />}>
                        <label className="sr-only" htmlFor="auth-repeat">
                          {t('Şifrəni təkrarlayın')}
                        </label>
                        <input
                          id="auth-repeat"
                          type={show ? 'text' : 'password'}
                          autoComplete="new-password"
                          placeholder={t('Şifrəni təkrarlayın')}
                          value={repeat}
                          onChange={(e) => setRepeat(e.target.value)}
                          className={inputCls}
                        />
                      </Field>
                    )}

                    {(mode === 'signup' || mode === 'recover') && password && (
                      <div className="auth-in flex items-center gap-3" aria-live="polite">
                        <div className="grid flex-1 grid-cols-4 gap-1.5">
                          {[1, 2, 3, 4].map((i) => (
                            <span key={i} className={`h-1.5 rounded-full transition-colors duration-300 ${i <= level ? STRENGTH[level].color : 'bg-line'}`} />
                          ))}
                        </div>
                        <span className="w-12 text-right text-xs text-slate-400">{t(STRENGTH[level].label)}</span>
                      </div>
                    )}

                    {mode === 'signin' && (
                      <button type="button" onClick={() => switchMode('reset')} className="justify-self-end text-xs text-slate-400 hover:text-sky2">
                        {t('Şifrəni unutmusunuz?')}
                      </button>
                    )}

                    {error && (
                      <p role="alert" className="auth-in rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-300">
                        {error}
                      </p>
                    )}
                    {notice && (
                      <p role="status" className="auth-in rounded-xl border border-good/30 bg-good/10 px-3.5 py-2.5 text-sm text-good">
                        {notice}
                      </p>
                    )}

                    <button type="submit" className="btn-primary auth-cta mt-2 !py-3 text-[15px]" disabled={busy}>
                      {busy && <Loader2 size={17} className="animate-spin" />}
                      {t(submitLabel[mode])}
                    </button>
                  </form>
                )}

                {mode === 'signup' && (
                  <p className="mt-6 text-center text-xs leading-relaxed text-slate-500">
                    {t('Qeydiyyatdan keçməklə hesabınızın seçilmişlər, rəylər və xəbərdarlıqlar üçün saxlanmasına razılaşırsınız.')}
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
