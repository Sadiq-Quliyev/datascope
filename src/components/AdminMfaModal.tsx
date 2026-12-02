import { Copy, Loader2, LogOut, ShieldCheck, Smartphone, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { supabase } from '../lib/supabase';

interface Props {
  email: string | null;
  onVerified: () => void;
  onClose: () => void;
  onSignOut: () => void;
  onToast: (text: string) => void;
}

type State =
  | { step: 'loading' }
  | { step: 'enroll'; factorId: string; qr: string; secret: string }
  | { step: 'verify'; factorId: string }
  | { step: 'error'; message: string };

function explain(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('invalid') && (m.includes('code') || m.includes('totp'))) return 'Kod yanlışdır və ya vaxtı keçib. Tətbiqdəki yeni kodu yazın.';
  if (m.includes('disabled')) return 'Supabase layihəsində iki addımlı doğrulama söndürülüb: Authentication → Multi-Factor → TOTP-ni aktiv edin.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Çox cəhd edildi. Bir az gözləyib yenidən yoxlayın.';
  return `Alınmadı: ${message}`;
}

/** Admin girişindən sonra ikinci addım: autentifikator tətbiqindəki 6 rəqəmli kod. */
export function AdminMfaModal({ email, onVerified, onClose, onSignOut, onToast }: Props) {
  const [state, setState] = useState<State>({ step: 'loading' });
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Təsdiqlənmiş faktor varsa kod soruşulur, yoxdursa yenisi yaradılır (QR kod)
  useEffect(() => {
    if (!supabase) return;
    const auth = supabase.auth;
    let cancelled = false;
    (async () => {
      const { data, error: listErr } = await auth.mfa.listFactors();
      if (listErr) throw listErr;
      const ready = data.totp.find((f) => f.status === 'verified');
      if (ready) {
        if (!cancelled) setState({ step: 'verify', factorId: ready.id });
        return;
      }
      // Yarımçıq qalmış (skan edilib təsdiqlənməmiş) faktorları təmizləyirik
      for (const f of data.all) if (f.factor_type === 'totp' && f.status === 'unverified') await auth.mfa.unenroll({ factorId: f.id });
      const { data: en, error: enErr } = await auth.mfa.enroll({ factorType: 'totp', friendlyName: `DataScope admin ${new Date().toISOString().slice(0, 10)}` });
      if (enErr) throw enErr;
      if (!cancelled) setState({ step: 'enroll', factorId: en.id, qr: en.totp.qr_code, secret: en.totp.secret });
    })().catch((err: unknown) => !cancelled && setState({ step: 'error', message: explain(err instanceof Error ? err.message : String(err)) }));
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (state.step === 'verify' || state.step === 'enroll') inputRef.current?.focus();
  }, [state.step]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busy && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, busy]);

  const verify = async (value: string) => {
    if (!supabase || busy || (state.step !== 'verify' && state.step !== 'enroll')) return;
    if (!/^\d{6}$/.test(value)) return setError('6 rəqəmli kodu yazın.');
    setBusy(true);
    setError(null);
    const { error: err } = await supabase.auth.mfa.challengeAndVerify({ factorId: state.factorId, code: value });
    setBusy(false);
    if (err) {
      setError(explain(err.message));
      setCode('');
      inputRef.current?.focus();
      return;
    }
    onToast(state.step === 'enroll' ? 'İki addımlı doğrulama quruldu' : 'Admin girişi təsdiqləndi');
    onVerified();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    verify(code);
  };

  const copySecret = async (secret: string) => {
    try {
      await navigator.clipboard.writeText(secret);
      onToast('Açar kopyalandı');
    } catch {
      onToast('Kopyalamaq alınmadı');
    }
  };

  return (
    <div className="auth-backdrop fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-labelledby="mfa-title" className="card auth-in w-full max-w-sm p-6 shadow-2xl">
        <div className="flex items-start justify-between">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-brand to-sky2 text-[#fff] shadow-glow">
            <ShieldCheck size={24} />
          </span>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Bağla" className="rounded-lg p-1.5 text-slate-400 hover:text-white">
            <X size={18} />
          </button>
        </div>

        <h2 id="mfa-title" className="mt-4 text-lg font-semibold text-white">
          {state.step === 'enroll' ? 'Admin üçün iki addımlı doğrulama' : 'Admin girişini təsdiqləyin'}
        </h2>
        {email && <p className="mt-0.5 truncate text-xs text-slate-500">{email}</p>}

        {state.step === 'loading' && (
          <div className="grid place-items-center py-10 text-slate-400">
            <Loader2 className="animate-spin" />
          </div>
        )}

        {state.step === 'error' && <p className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-300">{state.message}</p>}

        {state.step === 'enroll' && (
          <div className="mt-3 grid gap-3 text-sm text-slate-300">
            <p className="text-slate-400">
              Admin hesabı əlavə qorunur. Telefonunuzda <b className="text-slate-200">Google Authenticator</b>, <b className="text-slate-200">Microsoft Authenticator</b> və ya oxşar tətbiqi açın və bu QR kodu skan edin:
            </p>
            <div className="mx-auto rounded-2xl bg-[#fff] p-3">
              <img src={state.qr} alt="Autentifikator üçün QR kod" width={176} height={176} />
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs">
              <span className="text-slate-500">Açar:</span>
              <code className="min-w-0 flex-1 truncate font-mono text-slate-200">{state.secret}</code>
              <button type="button" onClick={() => copySecret(state.secret)} aria-label="Açarı kopyala" className="rounded p-1 text-slate-400 hover:text-white">
                <Copy size={14} />
              </button>
            </div>
            <p className="text-xs text-slate-500">QR kodu skan edə bilmirsinizsə, açarı tətbiqə əl ilə daxil edin. Sonra tətbiqdə görünən 6 rəqəmli kodu yazın.</p>
          </div>
        )}

        {state.step === 'verify' && (
          <p className="mt-3 flex gap-2 text-sm text-slate-400">
            <Smartphone size={18} className="mt-0.5 shrink-0 text-sky2" />
            Telefonunuzdakı autentifikator tətbiqini açın və DataScope üçün göstərilən 6 rəqəmli kodu yazın.
          </p>
        )}

        {(state.step === 'enroll' || state.step === 'verify') && (
          <form onSubmit={submit} className="mt-4 grid gap-3" noValidate>
            <label className="sr-only" htmlFor="mfa-code">
              6 rəqəmli kod
            </label>
            <input
              ref={inputRef}
              id="mfa-code"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="000000"
              value={code}
              onChange={(e) => {
                const v = e.target.value.replace(/\D/g, '').slice(0, 6);
                setCode(v);
                setError(null);
                if (v.length === 6) verify(v);
              }}
              className="field text-center font-mono text-2xl tracking-[0.5em]"
            />
            {error && (
              <p role="alert" className="text-sm text-rose-300">
                {error}
              </p>
            )}
            <button type="submit" className="btn-primary" disabled={busy || code.length !== 6}>
              {busy && <Loader2 size={16} className="animate-spin" />}
              Təsdiqlə
            </button>
          </form>
        )}

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3 text-xs">
          <button type="button" onClick={onClose} disabled={busy} className="text-slate-400 hover:text-white">
            Sonra (admin paneli bağlı qalır)
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onSignOut();
            }}
            disabled={busy}
            className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-300"
          >
            <LogOut size={13} /> Çıx
          </button>
        </div>
      </div>
    </div>
  );
}
