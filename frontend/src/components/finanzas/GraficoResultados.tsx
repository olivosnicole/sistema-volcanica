import { useState } from 'react';
import { soles, nombreMes } from '../../lib/formato';

// Barras agrupadas por mes: ventas (azul) vs egresos (naranja), un solo eje en soles.
// Paleta validada del sistema; naranja < 3:1 contra blanco → leyenda y tooltip siempre muestran valores.
const AZUL = '#0e9f9a';
const NARANJA = '#e8692a';

type Punto = { mes: string; ventas: number; egresos: number; utilidad: number };

export default function GraficoResultados({ serie, seleccionado }: { serie: Punto[]; seleccionado: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 640, H = 240, PI = 56, PD = 12, PS = 12, PB = 28;
  const max = Math.max(1, ...serie.flatMap((p) => [p.ventas, p.egresos]));
  // Escala "bonita" para las líneas guía
  const paso = Math.pow(10, Math.floor(Math.log10(max))) * (max / Math.pow(10, Math.floor(Math.log10(max))) > 5 ? 2 : 1);
  const tope = Math.ceil(max / paso) * paso;
  const guias = Array.from({ length: Math.round(tope / paso) + 1 }, (_, i) => i * paso);
  const ancho = (W - PI - PD) / serie.length;
  const barra = Math.min(22, ancho / 3.2);
  const y = (v: number) => PS + (H - PS - PB) * (1 - v / tope);
  const base = y(0);

  const barraPath = (x: number, v: number) => {
    const top = y(v);
    const h = base - top;
    if (h <= 0) return '';
    const r = Math.min(4, h, barra / 2);
    return `M${x},${base} V${top + r} Q${x},${top} ${x + r},${top} H${x + barra - r} Q${x + barra},${top} ${x + barra},${top + r} V${base} Z`;
  };

  const h = hover !== null ? serie[hover] : null;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-slate-600">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: AZUL }} /> Ventas</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: NARANJA }} /> Egresos (gastos + planilla)</span>
      </div>
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Ventas y egresos de los últimos 6 meses" onMouseLeave={() => setHover(null)}>
          {guias.map((g) => (
            <g key={g}>
              <line x1={PI} x2={W - PD} y1={y(g)} y2={y(g)} stroke="#d9e6e4" strokeDasharray={g === 0 ? undefined : '3 3'} />
              <text x={PI - 8} y={y(g)} dy="0.32em" textAnchor="end" className="fill-slate-400 text-[10px] tabular-nums">
                {g >= 1000 ? `${(g / 1000).toLocaleString('es-PE')}k` : g}
              </text>
            </g>
          ))}
          {serie.map((p, i) => {
            const cx = PI + ancho * i + ancho / 2;
            const activo = hover === null || hover === i;
            return (
              <g key={p.mes} opacity={activo ? 1 : 0.4}>
                {p.mes === seleccionado && <rect x={PI + ancho * i + 2} y={PS} width={ancho - 4} height={base - PS} rx={6} fill="#f4f9f9" />}
                <path d={barraPath(cx - barra - 1, p.ventas)} fill={AZUL} />
                <path d={barraPath(cx + 1, p.egresos)} fill={NARANJA} />
                <text x={cx} y={H - 8} textAnchor="middle" className={`text-[11px] ${p.mes === seleccionado ? 'fill-slate-800 font-semibold' : 'fill-slate-500'}`}>
                  {nombreMes(p.mes, true)}
                </text>
                <rect x={PI + ancho * i} y={0} width={ancho} height={H} fill="transparent" onMouseEnter={() => setHover(i)} />
              </g>
            );
          })}
        </svg>
        {h && hover !== null && (
          <div
            className="pointer-events-none absolute top-2 z-10 w-48 -translate-x-1/2 rounded-lg border border-slate-200 bg-white p-3 text-xs shadow-lg"
            style={{ left: `${((PI + ancho * hover + ancho / 2) / W) * 100}%` }}
          >
            <p className="mb-1.5 font-semibold text-slate-800">{nombreMes(h.mes)}</p>
            <p className="flex justify-between"><span className="flex items-center gap-1.5 text-slate-500"><span className="h-2 w-2 rounded-sm" style={{ background: AZUL }} />Ventas</span><span className="tabular-nums text-slate-800">{soles(h.ventas)}</span></p>
            <p className="flex justify-between"><span className="flex items-center gap-1.5 text-slate-500"><span className="h-2 w-2 rounded-sm" style={{ background: NARANJA }} />Egresos</span><span className="tabular-nums text-slate-800">{soles(h.egresos)}</span></p>
            <p className="mt-1.5 flex justify-between border-t border-slate-100 pt-1.5 font-semibold">
              <span className="text-slate-600">Utilidad</span>
              <span className={`tabular-nums ${h.utilidad >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>{soles(h.utilidad)}</span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
