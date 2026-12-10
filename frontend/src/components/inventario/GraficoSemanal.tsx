import { useState } from 'react';

// Barras agrupadas: lavados vs vendidos por día (últimos 7 días).
// Paleta validada (light): azul #257de0 / naranja #f47230. El naranja queda bajo 3:1
// contra blanco, por eso siempre hay leyenda + tooltip con valores.
const SERIES = [
  { key: 'lavados', label: 'Lavados', color: '#257de0' },
  { key: 'vendidos', label: 'Vendidos (entregados)', color: '#f47230' },
] as const;

type Punto = { fecha: string; lavados: number; vendidos: number };

const W = 640;
const H = 220;
const M = { top: 12, right: 8, bottom: 28, left: 36 };
const BAR_W = 18;
const GAP = 2;

const diaCorto = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric' });
};

// Barra con esquinas superiores redondeadas (4px) y base plana sobre el eje.
function barPath(x: number, y: number, w: number, h: number) {
  if (h <= 0) return '';
  const r = Math.min(4, h, w / 2);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

export default function GraficoSemanal({ data }: { data: Punto[] }) {
  const [hover, setHover] = useState<number | null>(null);

  const max = Math.max(1, ...data.flatMap((d) => [d.lavados, d.vendidos]));
  const paso = Math.max(1, Math.ceil(max / 4));
  const tope = paso * 4;
  const innerW = W - M.left - M.right;
  const innerH = H - M.top - M.bottom;
  const bandW = innerW / data.length;
  const yScale = (v: number) => M.top + innerH - (v / tope) * innerH;

  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-4 text-xs text-slate-600" aria-hidden>
        {SERIES.map((s) => (
          <span key={s.key} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>

      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Bidones lavados y vendidos en los últimos 7 días">
          {/* Grid y eje Y (recesivos) */}
          {[0, 1, 2, 3, 4].map((i) => {
            const v = paso * i;
            const y = yScale(v);
            return (
              <g key={i}>
                <line x1={M.left} x2={W - M.right} y1={y} y2={y} stroke={i === 0 ? '#cbd5e1' : '#f1f5f9'} />
                <text x={M.left - 8} y={y + 4} textAnchor="end" className="fill-slate-400 text-[11px]">
                  {v}
                </text>
              </g>
            );
          })}

          {data.map((d, i) => {
            const cx = M.left + bandW * i + bandW / 2;
            const groupW = BAR_W * 2 + GAP;
            return (
              <g key={d.fecha}>
                {hover === i && <rect x={M.left + bandW * i + 4} y={M.top} width={bandW - 8} height={innerH} rx={6} fill="#f1f5f9" />}
                {SERIES.map((s, j) => {
                  const v = d[s.key];
                  const y = yScale(v);
                  return <path key={s.key} d={barPath(cx - groupW / 2 + j * (BAR_W + GAP), y, BAR_W, M.top + innerH - y)} fill={s.color} />;
                })}
                <text x={cx} y={H - 8} textAnchor="middle" className="fill-slate-500 text-[11px] capitalize">
                  {diaCorto(d.fecha)}
                </text>
                {/* Zona de hover más grande que la barra */}
                <rect
                  x={M.left + bandW * i}
                  y={M.top}
                  width={bandW}
                  height={innerH + M.bottom}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                />
              </g>
            );
          })}
        </svg>

        {hover !== null && (
          <div
            className="pointer-events-none absolute top-2 z-10 min-w-36 -translate-x-1/2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
            style={{ left: `${((M.left + bandW * hover + bandW / 2) / W) * 100}%` }}
          >
            <p className="mb-1 font-semibold capitalize text-slate-800">{diaCorto(data[hover].fecha)}</p>
            {SERIES.map((s) => (
              <p key={s.key} className="flex items-center justify-between gap-3 text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-sm" style={{ background: s.color }} />
                  {s.label}
                </span>
                <span className="font-semibold tabular-nums text-slate-900">{data[hover][s.key]}</span>
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
