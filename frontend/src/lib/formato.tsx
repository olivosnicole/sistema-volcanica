import { ChevronLeft, ChevronRight } from 'lucide-react';

export const soles = (n: number) =>
  `S/ ${n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const mesActual = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export const moverMes = (mes: string, k: number) => {
  const [y, m] = mes.split('-').map(Number);
  const d = new Date(y, m - 1 + k, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export const nombreMes = (mes: string, corto = false) => {
  const [y, m] = mes.split('-').map(Number);
  const t = new Date(y, m - 1, 1).toLocaleDateString('es-PE', corto ? { month: 'short' } : { month: 'long', year: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1).replace('.', '');
};

export const hoyISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Selector "‹ Diciembre de 2026 ›" (no deja avanzar al futuro)
export function SelectorMes({ mes, onChange }: { mes: string; onChange: (m: string) => void }) {
  const esActual = mes >= mesActual();
  const btn = 'rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 disabled:opacity-30 disabled:hover:bg-transparent';
  return (
    <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 shadow-sm">
      <button type="button" className={btn} onClick={() => onChange(moverMes(mes, -1))} aria-label="Mes anterior">
        <ChevronLeft size={16} />
      </button>
      <span className="min-w-36 text-center text-sm font-semibold text-slate-800">{nombreMes(mes)}</span>
      <button type="button" className={btn} onClick={() => onChange(moverMes(mes, 1))} disabled={esActual} aria-label="Mes siguiente">
        <ChevronRight size={16} />
      </button>
    </div>
  );
}
