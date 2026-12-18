// Pedidos cerrados de cualquier fecha, para hacerles seguimiento o corregirlos.
import { useMemo, useState } from 'react';
import { ChevronRight, History } from 'lucide-react';
import { soles } from '../../lib/formato';
import { Badge, Card, EmptyState, Input, SearchInput, Segmented, Select } from '../ui';
import { usePaginas } from '../ui/Paginacion';
import { fechaCorta, hora, TONO_METODO, type EmpleadoMin, type Pedido } from './tipos';

type Filtro = 'TODOS' | 'DEUDA' | 'CORREGIDOS' | 'CANCELADOS';
const dia = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const fechaDe = (p: Pedido) => p.fechaCompletado ?? p.fechaCreacion;

export default function HistorialPedidos({ pedidos, repartidores, onAbrir }: { pedidos: Pedido[]; repartidores: EmpleadoMin[]; onAbrir: (p: Pedido) => void }) {
  const [q, setQ] = useState('');
  const [filtro, setFiltro] = useState<Filtro>('TODOS');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [repartidor, setRepartidor] = useState('');

  const lista = useMemo(() => {
    const t = q.trim().toLowerCase().replace(/^#/, '');
    return pedidos
      .filter((p) => (filtro === 'CANCELADOS' ? p.estado === 'CANCELADO' : p.estado === 'COMPLETADO'))
      .filter((p) => (filtro === 'DEUDA' ? p.saldo > 0 : filtro === 'CORREGIDOS' ? p.correcciones > 0 : true))
      .filter((p) => !t || String(p.id) === t || p.cliente.nombre.toLowerCase().includes(t))
      .filter((p) => !repartidor || String(p.repartidor?.id ?? '') === repartidor)
      .filter((p) => (!desde || dia(fechaDe(p)) >= desde) && (!hasta || dia(fechaDe(p)) <= hasta))
      .sort((a, b) => new Date(fechaDe(b)).getTime() - new Date(fechaDe(a)).getTime());
  }, [pedidos, q, filtro, desde, hasta, repartidor]);

  const { visibles, pie } = usePaginas(lista, [q, filtro, desde, hasta, repartidor].join('|'));

  return (
    <Card bodyClassName="p-0">
      <div className="space-y-3 border-b border-slate-100 p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="w-full lg:max-w-xs"><SearchInput placeholder="Cliente o N° de pedido…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <Segmented<Filtro>
            value={filtro}
            onChange={setFiltro}
            options={[
              { value: 'TODOS', label: 'Completados' },
              { value: 'DEUDA', label: 'Con deuda' },
              { value: 'CORREGIDOS', label: 'Corregidos' },
              { value: 'CANCELADOS', label: 'Cancelados' },
            ]}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-500">
          <Input type="date" value={desde} max={hasta || undefined} onChange={(e) => setDesde(e.target.value)} className="max-w-40" aria-label="Desde" />
          <span>a</span>
          <Input type="date" value={hasta} min={desde || undefined} onChange={(e) => setHasta(e.target.value)} className="max-w-40" aria-label="Hasta" />
          <Select value={repartidor} onChange={(e) => setRepartidor(e.target.value)} className="max-w-56" aria-label="Repartidor">
            <option value="">Todos los repartidores</option>
            {repartidores.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
          </Select>
          <span className="ml-auto">{lista.length} pedidos</span>
        </div>
      </div>
      {lista.length === 0 ? (
        <EmptyState icon={History} title="Sin pedidos" text="Ningún pedido coincide con el filtro." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">Fecha</th>
                <th className="px-3 py-3 font-medium">Cliente</th>
                <th className="px-3 py-3 font-medium">Repartidor</th>
                <th className="px-3 py-3 text-right font-medium">Bidones</th>
                <th className="px-3 py-3 font-medium">Pago</th>
                <th className="px-3 py-3 text-right font-medium">Total</th>
                <th className="w-12 px-3 py-3"><span className="sr-only">Abrir</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibles.map((p) => (
                <tr key={p.id} className="cursor-pointer hover:bg-slate-50" onClick={() => onAbrir(p)}>
                  <td className="whitespace-nowrap px-5 py-3">
                    <p className="font-medium text-slate-700">{fechaCorta(fechaDe(p))}</p>
                    <p className="text-xs text-slate-500">{hora(fechaDe(p))}</p>
                  </td>
                  <td className="px-3 py-3">
                    <p className="font-medium capitalize text-slate-800">{p.cliente.nombre}</p>
                    <p className="text-xs text-slate-500">#{p.id}{p.correcciones > 0 && ' · Corregido'}</p>
                  </td>
                  <td className="px-3 py-3 text-slate-600">{p.repartidor?.nombre ?? <span className="text-slate-400">Sin asignar</span>}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-slate-700">{p.cantidadEntregada ?? p.cantidadSolicitada}</td>
                  <td className="px-3 py-3">
                    {p.estado === 'CANCELADO' ? <Badge tone="red">Cancelado</Badge> : p.saldo > 0 ? <Badge tone="amber">Debe {soles(p.saldo)}</Badge> : <Badge tone={TONO_METODO[p.metodoPago ?? ''] ?? 'slate'}>{p.metodoPago ?? 'Pagado'}</Badge>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums text-slate-900">{p.montoTotal === null ? '—' : soles(Number(p.montoTotal))}</td>
                  <td className="px-3 py-3 text-right">
                    <button type="button" onClick={(e) => { e.stopPropagation(); onAbrir(p); }} aria-label={`Ver pedido ${p.id}`} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                      <ChevronRight size={16} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pie}
    </Card>
  );
}
