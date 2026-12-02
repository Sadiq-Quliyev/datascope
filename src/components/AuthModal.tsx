import { Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '../lib/supabase';
import { LogoMark } from './Logo';

interface Props {
  onClose: () => void;
  onToast: (text: string) => void;
}

const ERRORS: [string, string][] = [
  ['Invalid login credentials', 'E-poçt və ya şifrə yanlışdır.'],
  ['User is banned', 'Bu hesab bloklanıb. Səhv olduğunu düşünürsünüzsə, sayt administrasiyası ilə əlaqə saxlayın.'],
  ['User already registered', 'Bu e-poçt ilə artıq hesab var. Daxil olun.'],
  ['Email not confirmed', 'E-poçt hələ təsdiqlənməyib. Gələn qutunuzdakı linkə keçin.'],
  ['Password should be at least', 'Şifrə ən azı 6 simvol olmalıdır.'],
  ['rate limit', 'Çox cəhd edildi. Bir neçə dəqiqə sonra yenidən yoxlayın.'],
];

function translate(message: string): string {
  const hit = ERRORS.find(([key]) => message.toLowerCase().includes(key.toLowerCase()));
  return hit ? hit[1] : `Əməliyyat alınmadı: ${message}`;
}

export function AuthModal({ onClose, onToast }: Props) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === 'signin') {
        const { error: err } = await supabase.auth.signInWithPassword({ email, password });
        if (err) setError(translate(err.message));
        else {
          onToast('Daxil oldunuz');
          onClose();
        }
      } else {
        const { data, error: err } = await supabase.auth.signUp({ email, password });
        if (err) setError(translate(err.message));
        else if (data.session) {
          onToast('Hesab yaradıldı');
          onClose();
        } else {
          setNotice('Təsdiq linki e-poçtunuza göndərildi. Linkə keçdikdən sonra daxil olun.');
          setMode('signin');
        }
      }
    } catch {
      setError('Serverlə əlaqə qurulmadı. İnternet bağlantısını yoxlayın.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-title"
        className="card w-full max-w-sm animate-rise p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <LogoMark size={40} />
          <button type="button" onClick={onClose} aria-label="Bağla" className="rounded-lg p-1.5 text-slate-400 hover:text-white">
            <X size={18} />
          </button>
        </div>
        <h2 id="auth-title" className="mt-4 text-lg font-semibold text-white">
          {mode === 'signin' ? 'Hesaba daxil ol' : 'Hesab yarat'}
        </h2>
        <p className="mt-1 text-sm text-slate-400">Seçilmişləriniz hesabınızda saxlanılır və bütün cihazlarda görünür.</p>

        {!supabase ? (
          <p className="mt-5 rounded-xl border border-rate/40 bg-rate/10 px-4 py-3 text-sm leading-relaxed text-amber-100">
            Hesablar hələ qoşulmayıb. README-dəki “Əsl versiya” bölməsinə uyğun olaraq Supabase layihəsi yaradın və <code>.env.local</code> faylını doldurun.
          </p>
        ) : (
          <form onSubmit={submit} className="mt-5 grid gap-3">
            <label className="grid gap-1.5 text-xs text-slate-400">
              E-poçt
              <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="field" />
            </label>
            <label className="grid gap-1.5 text-xs text-slate-400">
              Şifrə
              <input
                type="password"
                required
                minLength={6}
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="field"
              />
            </label>
            {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
            {notice && <p role="status" className="text-sm text-good">{notice}</p>}
            <button type="submit" className="btn-primary mt-1" disabled={busy}>
              {busy && <Loader2 size={16} className="animate-spin" />}
              {mode === 'signin' ? 'Daxil ol' : 'Hesab yarat'}
            </button>
            <button
              type="button"
              className="text-sm text-slate-400 hover:text-white"
              onClick={() => {
                setMode(mode === 'signin' ? 'signup' : 'signin');
                setError(null);
              }}
            >
              {mode === 'signin' ? 'Hesabınız yoxdur? Hesab yaradın' : 'Artıq hesabınız var? Daxil olun'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
