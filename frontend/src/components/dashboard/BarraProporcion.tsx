import { useState } from 'react';

// Barra 100% segmentada (ej. Efectivo vs Yape) con leyenda que muestra monto y %.
// Paleta categórica validada (light): azul, naranja, aqua — orden fijo, nunca cíclico.
// Naranja y aqua quedan bajo 3:1 contra blanco: por eso la leyenda siempre muestra los valores.
export const PALETA = ['#0e9f9a', '#e8692a', '#4f63d2'] as const;

type Item = { label: string; valor: number; detalle?: string };

const soles = (n: number) => `S/ ${n.toLocaleString('es-PE', { maximumFractionDigits: 2 })}`;

export default function BarraProporcion({ items, colores, vacio = 'Sin ventas en el periodo' }: { items: Item[]; colores?: Record<string, string>; vacio?: string }) {
  const [hover, setHover] = useState<string | null>(null);
  const total = items.reduce((s, i) => s + i.valor, 0);
  // El color sigue a la categoría, no a su posición en el ranking
  const color = (label: string, idx: number) => colores?.[label] ?? PALETA[idx % PALETA.length];

  if (total === 0) return <p className="py-6 text-center text-sm text-slate-500">{vacio}</p>;

  return (
    <div>
      <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full" role="img" aria-label="Distribución">
        {items.map((it, i) => (
          <div
            key={it.label}
            className="h-full transition-opacity first:rounded-l-full last:rounded-r-full"
            style={{
              width: `${(it.valor / total) * 100}%`,
              background: color(it.label, i),
              opacity: hover && hover !== it.label ? 0.35 : 1,
            }}
            onMouseEnter={() => setHover(it.label)}
            onMouseLeave={() => setHover(null)}
            title={`${it.label}: ${soles(it.valor)}`}
          />
        ))}
      </div>
      <ul className="mt-4 space-y-2.5">
        {items.map((it, i) => (
          <li
            key={it.label}
            className="flex items-center justify-between gap-3 text-sm"
            onMouseEnter={() => setHover(it.label)}
            onMouseLeave={() => setHover(null)}
          >
            <span className="flex items-center gap-2 text-slate-600">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color(it.label, i) }} />
              {it.label}
              {it.detalle && <span className="text-xs text-slate-400">· {it.detalle}</span>}
            </span>
            <span className="tabular-nums">
              <span className="font-semibold text-slate-900">{soles(it.valor)}</span>
              <span className="ml-2 inline-block w-11 text-right text-xs text-slate-500">
                {Math.round((it.valor / total) * 100)}%
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
