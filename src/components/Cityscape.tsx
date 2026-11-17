import { useMemo } from 'react';

interface Building {
  x: number;
  w: number;
  h: number;
  layer: number;
  windows: { x: number; y: number; lit: number }[];
}

/** Sabit toxumlu təsadüfi ədədlər: mənzərə hər yükləmədə eyni qalır. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

/** Bakı siluetindən ilhamlanan gecə mənzərəsi: alov formalı qüllələr, teleqüllə və dəniz. */
export function Cityscape({ className = '' }: { className?: string }) {
  const buildings = useMemo(() => {
    const rnd = seeded(20261117);
    const out: Building[] = [];
    for (let layer = 0; layer < 2; layer++) {
      let x = -10;
      while (x < 1210) {
        const w = 34 + rnd() * 52;
        const h = (layer === 0 ? 50 : 34) + rnd() * (layer === 0 ? 90 : 70);
        const windows: Building['windows'] = [];
        for (let wy = 10; wy < h - 8; wy += 11) {
          for (let wx = 6; wx < w - 8; wx += 9) {
            const r = rnd();
            if (r > 0.52) windows.push({ x: wx, y: wy, lit: r });
          }
        }
        out.push({ x, w, h, layer, windows });
        x += w + (rnd() > 0.7 ? 8 : 2);
      }
    }
    return out;
  }, []);

  const base = 262;
  return (
    <svg viewBox="0 0 1200 320" preserveAspectRatio="xMidYMax slice" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#060B19" />
          <stop offset="0.7" stopColor="#0B1B3F" />
          <stop offset="1" stopColor="#12306B" />
        </linearGradient>
        <linearGradient id="flame" x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#1D4ED8" />
          <stop offset="0.6" stopColor="#38BDF8" />
          <stop offset="1" stopColor="#BAE6FD" />
        </linearGradient>
        <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0B1B3F" />
          <stop offset="1" stopColor="#060B19" />
        </linearGradient>
        <radialGradient id="halo" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#38BDF8" stopOpacity="0.45" />
          <stop offset="1" stopColor="#38BDF8" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1200" height="320" fill="url(#sky)" />
      {Array.from({ length: 46 }, (_, i) => (
        <circle key={i} cx={(i * 197) % 1200} cy={(i * 53) % 150} r={i % 5 === 0 ? 1.2 : 0.7} fill="#E0F2FE" opacity={0.25 + (i % 4) * 0.12} />
      ))}
      <circle cx="930" cy="150" r="170" fill="url(#halo)" />

      {/* arxa plan */}
      {buildings.filter((b) => b.layer === 0).map((b, i) => (
        <rect key={`b0-${i}`} x={b.x} y={base - b.h} width={b.w} height={b.h} fill="#0E1D40" />
      ))}

      {/* teleqüllə */}
      <g fill="#16306A">
        <rect x="246" y="92" width="5" height="170" />
        <rect x="238" y="128" width="21" height="14" rx="3" />
        <rect x="247.5" y="52" width="2" height="42" />
      </g>
      <circle cx="248.5" cy="50" r="2.5" fill="#F87171" />

      {/* alov formalı üç qüllə */}
      <g>
        <path d="M858 262c-12-58-6-112 26-164 10 52 22 104 22 164z" fill="url(#flame)" opacity="0.8" />
        <path d="M912 262c-16-72-8-142 34-206 14 64 30 132 28 206z" fill="url(#flame)" />
        <path d="M982 262c-8-52 0-100 30-146 8 48 18 96 16 146z" fill="url(#flame)" opacity="0.7" />
        <path d="M946 74c-18 50-22 110-12 188M884 112c-12 46-12 98-4 150M1012 130c-12 40-14 86-8 132" fill="none" stroke="#E0F2FE" strokeOpacity="0.35" />
      </g>

      {/* ön plan */}
      {buildings.filter((b) => b.layer === 1).map((b, i) => (
        <g key={`b1-${i}`} transform={`translate(${b.x} ${base - b.h})`}>
          <rect width={b.w} height={b.h} fill="#081226" />
          {b.windows.map((w, j) => (
            <rect key={j} x={w.x} y={w.y} width="4" height="5" fill={w.lit > 0.86 ? '#FDE68A' : '#38BDF8'} opacity={w.lit > 0.86 ? 0.75 : 0.28} />
          ))}
        </g>
      ))}

      {/* dəniz və əkslər */}
      <rect y={base} width="1200" height={320 - base} fill="url(#sea)" />
      <path d={`M0 ${base}h1200`} stroke="#38BDF8" strokeOpacity="0.35" />
      {[0, 1, 2, 3, 4].map((i) => (
        <rect key={i} x={900 + i * 9 - i * i} y={base + 6 + i * 9} width={70 - i * 12} height="2" rx="1" fill="#38BDF8" opacity={0.4 - i * 0.07} />
      ))}
    </svg>
  );
}
