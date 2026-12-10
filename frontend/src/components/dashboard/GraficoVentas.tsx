import { useRef, useState } from 'react';

// Ventas diarias (S/): línea 2px + área suave, una sola serie (el título de la tarjeta la nombra).
// Hover: línea guía vertical + tooltip con ventas y bidones del día.
const COLOR = '#0e9f9a';

type Punto = { fecha: string; ventas: number; bidones: number };

const W = 720;
const H = 260;
const M = { top: 16, right: 12, bottom: 28, left: 52 };

const fechaCorta = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' });
};
const fechaLarga = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });
};
const soles = (n: number) => `S/ ${n.toLocaleString('es-PE', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

// Escala "bonita" para el eje Y
function escalaY(max: number) {
  if (max <= 0) return { tope: 100, paso: 25 };
  const crudo = max / 4;
  const mag = 10 ** Math.floor(Math.log10(crudo));
  const paso = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((p) => p >= crudo) ?? crudo;
  return { tope: paso * 4, paso };
}

export default function GraficoVentas({ data }: { data: Punto[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  const innerW = W - M.left - M.right;
  const innerH = H - M.top - M.bottom;
  const { tope, paso } = escalaY(Math.max(0, ...data.map((d) => d.ventas)));
  const x = (i: number) => M.left + (data.length <= 1 ? innerW / 2 : (i / (data.length - 1)) * innerW);
  const y = (v: number) => M.top + innerH - (v / tope) * innerH;

  const linea = data.map((d, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(d.ventas)}`).join(' ');
  const area = `${linea} L${x(data.length - 1)},${y(0)} L${x(0)},${y(0)} Z`;

  // Etiquetas del eje X: ~6 marcas
  const cadaX = Math.max(1, Math.ceil(data.length / 6));

  const onMove = (e: React.MouseEvent<SVGRectElement>) => {
    const svg = svgRef.current;
    if (!svg || data.length === 0) return;
    const r = svg.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    const i = Math.round(((px - M.left) / innerW) * (data.length - 1));
    setHover(Math.max(0, Math.min(data.length - 1, i)));
  };

  const h = hover !== null ? data[hover] : null;
  const maxIdx = data.reduce((best, d, i) => (d.ventas > data[best].ventas ? i : best), 0);

  return (
    <div className="relative">
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Ventas diarias en soles">
        <defs>
          <linearGradient id="areaVentas" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor={COLOR} stopOpacity={0.18} />
            <stop offset="100%" stopColor={COLOR} stopOpacity={0} />
          </linearGradient>
        </defs>

        {[0, 1, 2, 3, 4].map((k) => {
          const v = paso * k;
          return (
            <g key={k}>
              <line x1={M.left} x2={W - M.right} y1={y(v)} y2={y(v)} stroke={k === 0 ? '#bccfcc' : '#e8f1f0'} />
              <text x={M.left - 8} y={y(v) + 4} textAnchor="end" className="fill-slate-400 text-[11px]">
                {v >= 1000 ? `${v / 1000}k` : v}
              </text>
            </g>
          );
        })}

        {data.map((d, i) =>
          i % cadaX === 0 || i === data.length - 1 ? (
            <text key={d.fecha} x={x(i)} y={H - 8} textAnchor="middle" className="fill-slate-500 text-[11px]">
              {fechaCorta(d.fecha)}
            </text>
          ) : null
        )}

        {data.length > 0 && (
          <>
            <path d={area} fill="url(#areaVentas)" />
            <path d={linea} fill="none" stroke={COLOR} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

            {/* Etiqueta directa solo en el máximo */}
            {data[maxIdx].ventas > 0 && hover === null && (
              <g>
                <circle cx={x(maxIdx)} cy={y(data[maxIdx].ventas)} r={4} fill={COLOR} stroke="#fff" strokeWidth={2} />
                <text
                  x={x(maxIdx)}
                  y={y(data[maxIdx].ventas) - 10}
                  textAnchor={maxIdx > data.length * 0.85 ? 'end' : 'middle'}
                  className="fill-slate-700 text-[11px] font-semibold"
                >
                  Máx. {soles(data[maxIdx].ventas)}
                </text>
              </g>
            )}
          </>
        )}

        {h && hover !== null && (
          <g pointerEvents="none">
            <line x1={x(hover)} x2={x(hover)} y1={M.top} y2={M.top + innerH} stroke="#8ca4a1" strokeDasharray="3 3" />
            <circle cx={x(hover)} cy={y(h.ventas)} r={5} fill={COLOR} stroke="#fff" strokeWidth={2} />
          </g>
        )}

        <rect
          x={M.left}
          y={M.top}
          width={innerW}
          height={innerH}
          fill="transparent"
          onMouseMove={onMove}
          onMouseLeave={() => setHover(null)}
        />
      </svg>

      {h && hover !== null && (
        <div
          className="pointer-events-none absolute top-2 z-10 -translate-x-1/2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
          style={{ left: `${Math.min(88, Math.max(12, (x(hover) / W) * 100))}%` }}
        >
          <p className="mb-1 font-semibold capitalize text-slate-800">{fechaLarga(h.fecha)}</p>
          <p className="flex justify-between gap-4 text-slate-600">
            Ventas <span className="font-semibold tabular-nums text-slate-900">{soles(h.ventas)}</span>
          </p>
          <p className="flex justify-between gap-4 text-slate-600">
            Bidones <span className="font-semibold tabular-nums text-slate-900">{h.bidones}</span>
          </p>
        </div>
      )}
    </div>
  );
}
