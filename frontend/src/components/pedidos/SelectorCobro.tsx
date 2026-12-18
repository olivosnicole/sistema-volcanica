// Selector de cómo pagó el cliente. Permite combinar varios Yapes, efectivo y transferencia.
// Lo usan: finalizar entrega, cobrar una deuda y corregir un pedido.
import { useCallback, useEffect, useState } from 'react';
import { Banknote, Smartphone, Landmark, CreditCard, Layers, Clock, RefreshCw, AlertTriangle, CheckCircle2, type LucideIcon } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { soles } from '../../lib/formato';
import { Badge, Field, Input, Segmented } from '../ui';
import { hace, hora, type PagoYape } from './tipos';

export type Modo = 'EFECTIVO' | 'YAPE' | 'TRANSFERENCIA' | 'MIXTO' | 'DEUDA' | 'LINK';
type Resto = '' | 'EFECTIVO' | 'DEUDA' | 'LINK';

export interface EstadoCobro {
  modo: Modo;
  yapes: PagoYape[];
  efectivo: string;
  transferencia: string;
  resto: Resto;
}
export const cobroInicial = (modo: Modo = 'EFECTIVO'): EstadoCobro => ({ modo, yapes: [], efectivo: '', transferencia: '', resto: '' });

const r2 = (n: number) => Math.round(n * 100) / 100;
const num = (s: string) => r2(Number(s) || 0);

// Traduce lo elegido en pantalla a lo que espera el backend
export function resolverCobro(c: EstadoCobro, total: number) {
  const usaYape = c.modo === 'YAPE' || c.modo === 'MIXTO';
  const yapes = usaYape ? c.yapes : [];
  const sumaYape = r2(yapes.reduce((s, y) => s + Number(y.monto), 0));
  const faltaYape = Math.max(0, r2(total - sumaYape));
  let efectivo = 0;
  let transferencia = 0;
  if (c.modo === 'EFECTIVO') efectivo = total;
  if (c.modo === 'TRANSFERENCIA') transferencia = total;
  if (c.modo === 'YAPE' && c.resto === 'EFECTIVO') efectivo = faltaYape;
  if (c.modo === 'MIXTO') {
    efectivo = num(c.efectivo);
    transferencia = num(c.transferencia);
  }
  const pagado = r2(sumaYape + efectivo + transferencia);
  const falta = Math.max(0, r2(total - pagado));
  const resto = falta === 0 ? undefined : c.modo === 'DEUDA' ? 'DEUDA' : c.modo === 'LINK' ? 'LINK' : c.resto === 'DEUDA' || c.resto === 'LINK' ? c.resto : undefined;
  return {
    cuerpo: { yapeIds: yapes.map((y) => y.id), efectivo, transferencia, resto },
    sumaYape,
    pagado,
    falta,
    manualDeMas: r2(efectivo + transferencia) > faltaYape,
    yapeDeMas: r2(sumaYape - total) > 0 ? r2(sumaYape - total) : 0,
  };
}

const MODOS: { id: Modo; label: string; icon: LucideIcon }[] = [
  { id: 'EFECTIVO', label: 'Efectivo', icon: Banknote },
  { id: 'YAPE', label: 'Yape', icon: Smartphone },
  { id: 'MIXTO', label: 'Yape + efectivo', icon: Layers },
  { id: 'TRANSFERENCIA', label: 'Transferencia', icon: Landmark },
  { id: 'DEUDA', label: 'Paga después', icon: Clock },
  { id: 'LINK', label: 'Tarjeta (link)', icon: CreditCard },
];

function ListaYapes({ elegidos, propios, falta, onChange }: { elegidos: PagoYape[]; propios: PagoYape[]; falta: number; onChange: (y: PagoYape[]) => void }) {
  const [libres, setLibres] = useState<PagoYape[]>([]);
  const [cargando, setCargando] = useState(true);
  const cargar = useCallback(() => {
    setCargando(true);
    api<PagoYape[]>('/pagos/yape-pendientes')
      .then(setLibres)
      .catch(() => toast.error('No se pudieron cargar los Yapes'))
      .finally(() => setCargando(false));
  }, []);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const lista = [...propios, ...libres.filter((l) => !propios.some((p) => p.id === l.id))];
  const alternar = (y: PagoYape) => onChange(elegidos.some((e) => e.id === y.id) ? elegidos.filter((e) => e.id !== y.id) : [...elegidos, y]);

  return (
    <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-violet-900">
          Yapes recibidos <span className="font-normal text-violet-700">· puedes marcar más de uno</span>
        </p>
        <button type="button" onClick={cargar} className="rounded-lg p-1.5 text-violet-700 hover:bg-violet-100" aria-label="Actualizar Yapes" title="Actualizar Yapes">
          <RefreshCw size={14} className={cargando ? 'animate-spin' : ''} />
        </button>
      </div>
      {lista.length === 0 ? (
        <p className="text-sm text-violet-700">{cargando ? 'Buscando Yapes…' : 'No hay Yapes sin asociar. Si el cliente ya pagó, revisa que la app del celular esté enviando las notificaciones.'}</p>
      ) : (
        <div className="max-h-48 space-y-1.5 overflow-y-auto p-0.5">
          {lista.map((y) => {
            const elegido = elegidos.some((e) => e.id === y.id);
            return (
              <label
                key={y.id}
                className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors ${
                  elegido ? 'border-violet-400 bg-white ring-2 ring-violet-200' : 'border-transparent bg-white/70 hover:bg-white'
                }`}
              >
                <input type="checkbox" checked={elegido} onChange={() => alternar(y)} className="accent-violet-600" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium capitalize text-slate-800">{(y.remitente || 'Sin nombre').toLowerCase()}</span>
                  <span className="block text-xs text-slate-500">{hora(y.fechaHora)} · {hace(y.fechaHora)}</span>
                </span>
                {!elegido && falta > 0 && Math.abs(Number(y.monto) - falta) < 0.01 && <Badge tone="green">Coincide</Badge>}
                <span className="font-bold tabular-nums text-slate-900">{soles(Number(y.monto))}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function SelectorCobro({
  total,
  value,
  onChange,
  uso = 'cierre',
  yapesPropios = [],
}: {
  /** Monto por cubrir (en un cobro de deuda, el saldo) */
  total: number;
  value: EstadoCobro;
  onChange: (c: EstadoCobro) => void;
  /** cierre: hay que decidir qué pasa con lo que falte. deuda / correccion: lo que falte queda como deuda. */
  uso?: 'cierre' | 'deuda' | 'correccion';
  yapesPropios?: PagoYape[];
}) {
  const c = value;
  const r = resolverCobro(c, total);
  const set = (p: Partial<EstadoCobro>) => onChange({ ...c, ...p });
  const modos = uso === 'cierre' ? MODOS : uso === 'deuda' ? MODOS.filter((m) => m.id !== 'DEUDA' && m.id !== 'LINK') : [];
  const combina = c.modo === 'YAPE' || c.modo === 'MIXTO';

  return (
    <div className="space-y-3">
      {modos.length > 0 && (
        <div>
          <span className="mb-1.5 block text-sm font-medium text-slate-700">¿Cómo pagó?</span>
          <div className={`grid grid-cols-2 gap-2 ${modos.length > 4 ? 'sm:grid-cols-3' : ''}`} role="group" aria-label="Forma de pago">
            {modos.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={c.modo === m.id}
                onClick={() => set({ modo: m.id, resto: '' })}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-sm font-medium transition-colors ${
                  c.modo === m.id ? 'border-brand-500 bg-brand-50 text-brand-700 ring-2 ring-brand-100' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                }`}
              >
                <m.icon size={15} /> {m.id === 'MIXTO' && uso === 'deuda' ? 'Mixto o parcial' : m.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {combina && <ListaYapes elegidos={c.yapes} propios={yapesPropios} falta={r.falta} onChange={(yapes) => set({ yapes, resto: '' })} />}

      {c.modo === 'MIXTO' && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="En efectivo (S/)">
            <Input type="number" min="0" step="0.10" placeholder="0.00" value={c.efectivo} onChange={(e) => set({ efectivo: e.target.value, resto: '' })} />
          </Field>
          <Field label="Por transferencia (S/)">
            <Input type="number" min="0" step="0.10" placeholder="0.00" value={c.transferencia} onChange={(e) => set({ transferencia: e.target.value, resto: '' })} />
          </Field>
        </div>
      )}

      {combina && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-4 py-2.5 text-sm">
          <span className="text-slate-600">
            Suma <b className="tabular-nums text-slate-900">{soles(r.pagado)}</b> de <span className="tabular-nums">{soles(total)}</span>
          </span>
          {r.falta > 0 ? (
            <span className="font-semibold tabular-nums text-amber-700">Faltan {soles(r.falta)}</span>
          ) : (
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-700"><CheckCircle2 size={15} /> Completo</span>
          )}
        </div>
      )}

      {combina && (r.falta > 0 || c.resto === 'EFECTIVO') && uso === 'cierre' && (c.yapes.length > 0 || r.pagado > 0) && (
        <div>
          <span className="mb-1.5 block text-sm font-medium text-slate-700">¿Qué pasa con lo que falta?</span>
          <Segmented<Resto>
            full
            value={c.resto}
            onChange={(resto) => set({ resto })}
            options={[
              ...(c.modo === 'YAPE' ? [{ value: 'EFECTIVO' as const, label: 'Lo dio en efectivo' }] : []),
              { value: 'DEUDA', label: 'Queda como deuda' },
              { value: 'LINK', label: 'Link de pago' },
            ]}
          />
        </div>
      )}

      {r.falta > 0 && r.pagado > 0 && uso !== 'cierre' && (
        <p className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <AlertTriangle size={15} className="shrink-0" /> El cliente quedará debiendo {soles(r.falta)}.
        </p>
      )}
      {r.manualDeMas && (
        <p className="flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          <AlertTriangle size={15} className="shrink-0" /> El efectivo y la transferencia pasan de lo que falta cobrar. No incluyas el vuelto.
        </p>
      )}
      {r.yapeDeMas > 0 && (
        <p className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          <AlertTriangle size={15} className="shrink-0" /> Los Yapes superan el total por {soles(r.yapeDeMas)}. Revisa que sean de este pedido.
        </p>
      )}
      {c.modo === 'DEUDA' && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
          <Clock size={16} className="mt-0.5 shrink-0" /> El pedido se cierra y el cliente queda debiendo {soles(total)}. Podrás cobrarlo, completo o por partes, desde Pedidos o Deudas.
        </p>
      )}
      {c.modo === 'LINK' && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
          <CreditCard size={16} className="mt-0.5 shrink-0" /> Se generará un link para que el cliente pague {soles(total)} con tarjeta desde su celular. Queda por cobrar hasta que pague.
        </p>
      )}
    </div>
  );
}
