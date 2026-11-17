import { useId } from 'react';
import type { Item } from '../types';

/** Şəkil əvəzinə kateqoriyaya uyğun vektor illüstrasiya (şəbəkədən asılı deyil). */
export function ItemArt({ item, className = '' }: { item: Item; className?: string }) {
  const id = useId();
  const bg = `${id}-bg`;
  const h = item.hue;
  const main = `hsl(${h} 80% 62%)`;
  const dark = `hsl(${h} 70% 38%)`;
  const light = `hsl(${h} 90% 80%)`;

  return (
    <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" className={className} role="img" aria-label={item.title}>
      <defs>
        <linearGradient id={bg} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={`hsl(${h} 60% 16%)`} />
          <stop offset="1" stopColor="#0A1124" />
        </linearGradient>
      </defs>
      <rect width="320" height="180" fill={`url(#${bg})`} />
      <circle cx="250" cy="40" r="90" fill={main} opacity="0.1" />
      <path d="M0 150h320" stroke={main} strokeOpacity="0.25" />

      {item.category === 'cars' && (
        <g>
          <ellipse cx="160" cy="152" rx="120" ry="6" fill="#000" opacity="0.35" />
          <path d="M48 128c0-12 6-18 20-21l26-5c12-18 26-26 50-26h34c20 0 32 8 46 24l34 6c12 2 16 8 16 18v8c0 5-3 8-8 8H56c-5 0-8-3-8-8z" fill={main} />
          <path d="M104 100c9-13 20-18 40-18h12v20zM164 82h14c14 0 24 6 34 20h-48z" fill="#0A1124" opacity="0.75" />
          <path d="M48 124h226" stroke={dark} strokeWidth="3" />
          <rect x="262" y="112" width="12" height="6" rx="3" fill="#FDE68A" />
          <rect x="48" y="114" width="9" height="6" rx="3" fill="#F87171" />
          {[104, 222].map((cx) => (
            <g key={cx}>
              <circle cx={cx} cy="140" r="17" fill="#060B19" />
              <circle cx={cx} cy="140" r="9" fill="#334155" />
              <circle cx={cx} cy="140" r="3" fill={light} />
            </g>
          ))}
        </g>
      )}

      {item.category === 'realestate' && (
        <g>
          <rect x="60" y="62" width="70" height="88" fill={dark} />
          <rect x="130" y="34" width="84" height="116" fill={main} />
          <rect x="214" y="80" width="52" height="70" fill={dark} opacity="0.85" />
          {[0, 1, 2, 3, 4].map((r) =>
            [0, 1, 2, 3].map((c) => (
              <rect key={`${r}-${c}`} x={140 + c * 18} y={46 + r * 20} width="10" height="12" rx="1.5"
                fill={(r * 3 + c * 5 + item.price) % 3 === 0 ? '#FDE68A' : '#0A1124'} opacity="0.85" />
            )),
          )}
          {[0, 1, 2].map((r) =>
            [0, 1, 2].map((c) => (
              <rect key={`l-${r}-${c}`} x={70 + c * 19} y={74 + r * 24} width="11" height="13" rx="1.5"
                fill={(r + c + item.reviews) % 2 === 0 ? '#FDE68A' : '#0A1124'} opacity="0.8" />
            )),
          )}
          <rect x="226" y="92" width="28" height="16" rx="2" fill="#0A1124" opacity="0.7" />
          <rect x="232" y="122" width="16" height="28" rx="2" fill={light} opacity="0.7" />
          <circle cx="38" cy="132" r="14" fill="#10B981" opacity="0.7" />
          <rect x="36" y="134" width="4" height="16" fill="#065F46" />
        </g>
      )}

      {item.category === 'electronics' && (
        <g>
          <ellipse cx="160" cy="150" rx="118" ry="5" fill="#000" opacity="0.35" />
          <rect x="82" y="36" width="156" height="100" rx="8" fill="#1E293B" stroke={main} strokeWidth="2" />
          <rect x="90" y="44" width="140" height="84" rx="3" fill="#060B19" />
          <path d="M100 112l22-26 18 14 24-34 26 22 30-30" fill="none" stroke={main} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="100" y="54" width="42" height="5" rx="2.5" fill={light} opacity="0.7" />
          <rect x="100" y="64" width="26" height="4" rx="2" fill="#475569" />
          <path d="M56 138h208l-10 10H66z" fill={dark} />
          <rect x="140" y="140" width="40" height="3" rx="1.5" fill="#0A1124" opacity="0.6" />
        </g>
      )}

      {item.category === 'guitars' && (
        <g transform="rotate(-18 160 96)">
          <rect x="150" y="80" width="150" height="12" rx="3" fill="#7C5A3A" />
          {[176, 198, 218, 236, 252, 266].map((x) => (
            <rect key={x} x={x} y="80" width="1.5" height="12" fill="#E2E8F0" opacity="0.6" />
          ))}
          <path d="M296 74h24c6 0 9 4 9 9v6c0 5-3 9-9 9h-24z" fill={dark} />
          <path d="M52 86c0-26 16-42 40-42 14 0 22 6 30 14 6 6 14 8 24 6 10-2 16 4 16 12v20c0 8-6 14-16 12-10-2-18 0-24 6-8 8-16 14-30 14-24 0-40-16-40-42z" fill={main} />
          <path d="M70 86c0-14 9-24 22-24 9 0 15 5 20 11 3 4 4 8 4 13s-1 9-4 13c-5 6-11 11-20 11-13 0-22-10-22-24z" fill="#0A1124" opacity="0.28" />
          <rect x="112" y="74" width="9" height="24" rx="2" fill="#E2E8F0" />
          <rect x="130" y="74" width="9" height="24" rx="2" fill="#E2E8F0" />
          <rect x="88" y="76" width="7" height="20" rx="2" fill="#94A3B8" />
          <path d="M92 83h206M92 86h206M92 89h206" stroke="#F8FAFC" strokeWidth="0.6" opacity="0.7" />
          <circle cx="78" cy="108" r="3.5" fill={light} />
          <circle cx="90" cy="114" r="3.5" fill={light} />
        </g>
      )}
    </svg>
  );
}
