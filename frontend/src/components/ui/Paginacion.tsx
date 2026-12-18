// Pie de página para listas largas: "Mostrando 1–10 de 313" y los botones de página.
import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

// Páginas a mostrar: primera, última y las vecinas de la actual (0 = puntos suspensivos)
function numeros(actual: number, total: number): number[] {
  const n = [...new Set([1, actual - 1, actual, actual + 1, total])].filter((x) => x >= 1 && x <= total).sort((a, b) => a - b);
  return n.flatMap((x, i) => {
    const salto = i > 0 ? x - n[i - 1] : 1;
    return salto === 1 ? [x] : salto === 2 ? [x - 1, x] : [0, x];
  });
}

const BOTON = 'inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-sm font-medium tabular-nums transition-colors';

/**
 * Divide una lista en páginas. `filtros` es un texto con los filtros activos: si cambia, se vuelve a la página 1.
 * `pie` es null cuando todo entra en una sola página.
 */
export function usePaginas<T>(lista: T[], filtros = '', porPagina = 10) {
  const [estado, setEstado] = useState({ pagina: 1, filtros });
  const total = Math.max(1, Math.ceil(lista.length / porPagina));
  const pagina = estado.filtros === filtros ? Math.min(estado.pagina, total) : 1;
  const inicio = (pagina - 1) * porPagina;
  const ir = (p: number) => setEstado({ pagina: p, filtros });

  const pie =
    total === 1 ? null : (
      <nav aria-label="Páginas" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-slate-100 px-5 py-3">
        <p className="text-sm text-slate-500" aria-live="polite">
          Mostrando <span className="font-medium tabular-nums text-slate-700">{inicio + 1}–{Math.min(inicio + porPagina, lista.length)}</span> de{' '}
          <span className="font-medium tabular-nums text-slate-700">{lista.length}</span>
        </p>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => ir(pagina - 1)} disabled={pagina === 1} aria-label="Página anterior" className={`${BOTON} text-slate-600 hover:bg-slate-100 disabled:opacity-40`}>
            <ChevronLeft size={16} />
          </button>
          {numeros(pagina, total).map((n, i) =>
            n === 0 ? (
              <span key={`salto${i}`} className="px-1 text-sm text-slate-400">…</span>
            ) : (
              <button
                key={n}
                type="button"
                onClick={() => ir(n)}
                aria-label={`Página ${n}`}
                aria-current={n === pagina ? 'page' : undefined}
                className={`${BOTON} ${n === pagina ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
              >
                {n}
              </button>
            )
          )}
          <button type="button" onClick={() => ir(pagina + 1)} disabled={pagina === total} aria-label="Página siguiente" className={`${BOTON} text-slate-600 hover:bg-slate-100 disabled:opacity-40`}>
            <ChevronRight size={16} />
          </button>
        </div>
      </nav>
    );

  return { visibles: lista.slice(inicio, inicio + porPagina), pie };
}
