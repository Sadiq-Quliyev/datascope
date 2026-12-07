import { useId } from 'react';
import { t } from '../lib/i18n';

export function LogoMark({ size = 40 }: { size?: number }) {
  const id = useId();
  const face = `${id}-face`;
  const ring = `${id}-ring`;
  const d = 'M13 9h11c8.3 0 14 6.3 14 15s-5.7 15-14 15H13z';
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label="DataScope AI loqosu">
      <defs>
        <linearGradient id={face} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7DD3FC" />
          <stop offset="0.45" stopColor="#38BDF8" />
          <stop offset="1" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id={ring} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#38BDF8" stopOpacity="0.05" />
          <stop offset="0.5" stopColor="#38BDF8" />
          <stop offset="1" stopColor="#2563EB" stopOpacity="0.2" />
        </linearGradient>
      </defs>
      {/* orbit, arxa hissə */}
      <ellipse cx="24" cy="24" rx="22.5" ry="7.5" transform="rotate(-24 24 24)" fill="none" stroke={`url(#${ring})`} strokeWidth="1.3" />
      {/* 3D dərinlik */}
      <path d={d} fill="#172554" transform="translate(3 2.4)" />
      <path d={d} fill="#1D4ED8" transform="translate(1.5 1.2)" />
      <path d={d} fill={`url(#${face})`} />
      <path d="M18.5 14.5h5.2c5 0 8.6 4 8.6 9.5s-3.6 9.5-8.6 9.5h-5.2z" fill="#060B19" />
      {/* yüksələn sütunlar */}
      <rect x="20.3" y="27" width="2.7" height="5" rx="0.6" fill="#38BDF8" />
      <rect x="24.1" y="23.4" width="2.7" height="8.6" rx="0.6" fill="#38BDF8" />
      <rect x="27.9" y="19.8" width="2.7" height="12.2" rx="0.6" fill="#10B981" />
      {/* orbit, ön qövs və peyk */}
      <path d="M4.2 31.9c2.6 2.6 12.6 0.9 22.9-3.7" fill="none" stroke="#38BDF8" strokeWidth="1.3" strokeLinecap="round" opacity="0.9" />
      <circle cx="43.6" cy="15.6" r="1.9" fill="#7DD3FC" />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <LogoMark size={compact ? 34 : 42} />
      <div className="leading-tight">
        <div className="text-[17px] font-bold tracking-tight text-white">
          DataScope <span className="bg-gradient-to-r from-sky2 to-brand bg-clip-text text-transparent">AI</span>
        </div>
        {!compact && <div className="mt-0.5 text-[10.5px] text-slate-400">{t('Axtar • Analiz et • Daha yaxşı qərar ver')}</div>}
      </div>
    </div>
  );
}
