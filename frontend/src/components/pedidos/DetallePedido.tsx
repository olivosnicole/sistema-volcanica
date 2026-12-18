// Seguimiento de un pedido cerrado (pagos, bidones, correcciones) y su corrección.
// Solo el CEO y el Jefe de Planta entran a Pedidos; el backend vuelve a validar el rol al corregir.
import { useEffect, useState } from 'react';
import { Edit2, History, Receipt, Truck, Banknote, Smartphone, CreditCard, Landmark } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../../lib/api';
import { soles } from '../../lib/formato';
import { Badge, Button, Field, Input, Modal, Select, Skeleton } from '../ui';
import SelectorCobro, { cobroInicial, resolverCobro } from './SelectorCobro';
import { fechaCorta, hora, TONO_METODO, type EmpleadoMin, type Pedido } from './tipos';

interface Seguimiento {
  correcciones: { id: number; fecha: string; usuarioNombre: string; motivo: string; cambios: string }[];
  movimientos: { id: number; tipo: string; cantidad: number; nota: string | null; fecha: string }[];
}

const ICONO: Record<string, typeof Banknote> = { Efectivo: Banknote, Yape: Smartphone, Tarjeta: CreditCard, Transferencia: Landmark };
const MOVIMIENTO: Record<string, string> = { SALIDA_RUTA: 'Salió a ruta', ENTREGA: 'Entregado', RETORNO_RUTA: 'Regresó a planta', AJUSTE: 'Corrección de stock' };
const cuando = (iso: string) => `${fechaCorta(iso)}, ${hora(iso)}`;

export default function DetallePedido({
  pedido,
  repartidores,
  onClose,
  onCambio,
  onCobrar,
}: {
  pedido: Pedido | null;
  repartidores: EmpleadoMin[];
  onClose: () => void;
  onCambio: () => void;
  onCobrar: (p: Pedido) => void;
}) {
  const [seg, setSeg] = useState<Seguimiento | null>(null);
  const [corrigiendo, setCorrigiendo] = useState(false);
  const [form, setForm] = useState({ entregados: '', devueltos: '', nuevos: '', precio: '', repartidorId: '', motivo: '' });
  const [cobro, setCobro] = useState(cobroInicial('MIXTO'));
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    setCorrigiendo(false);
    setSeg(null);
    if (!pedido) return;
    let vigente = true;
    api<Seguimiento>(`/pedidos/${pedido.id}/seguimiento`)
      .then((s) => vigente && setSeg(s))
      .catch((e) => toast.error(e instanceof Error ? e.message : 'No se pudo cargar el seguimiento'));
    return () => {
      vigente = false;
    };
  }, [pedido]);

  if (!pedido) return null;

  const suma = (m: string) => pedido.pagos.filter((p) => p.metodoPago === m).reduce((s, p) => s + Number(p.monto), 0);
  const yapesPropios = pedido.pagos.filter((p) => p.metodoPago.includes('Yape'));
  const tarjeta = suma('Tarjeta'); // el pago con tarjeta ya se cobró: no se puede editar

  const empezar = () => {
    setForm({
      entregados: String(pedido.cantidadEntregada ?? 0),
      devueltos: String(pedido.vaciosDevueltos ?? 0),
      nuevos: String(pedido.envasesNuevosVendidos),
      precio: String(Number(pedido.precioUnitarioRecarga)),
      repartidorId: pedido.repartidor ? String(pedido.repartidor.id) : '',
      motivo: '',
    });
    setCobro({ modo: 'MIXTO', yapes: yapesPropios, efectivo: suma('Efectivo') ? String(suma('Efectivo')) : '', transferencia: suma('Transferencia') ? String(suma('Transferencia')) : '', resto: '' });
    setCorrigiendo(true);
  };

  const entregados = Number(form.entregados) || 0;
  const nuevos = Number(form.nuevos) || 0;
  const total = Math.max(0, (entregados - nuevos) * (Number(form.precio) || 0) + nuevos * Number(pedido.precioUnitarioEnvase));
  const porCubrir = Math.max(0, total - tarjeta);
  const r = resolverCobro(cobro, porCubrir);

  const guardar = async () => {
    if (!form.motivo.trim()) return toast.error('Escribe el motivo de la corrección');
    setGuardando(true);
    try {
      await api(`/pedidos/${pedido.id}/corregir`, {
        method: 'PUT',
        body: JSON.stringify({
          cantidadEntregada: entregados,
          vaciosDevueltos: Number(form.devueltos) || 0,
          envasesNuevosVendidos: nuevos,
          precioUnitarioRecarga: Number(form.precio),
          repartidorId: form.repartidorId ? Number(form.repartidorId) : null,
          yapeIds: r.cuerpo.yapeIds,
          efectivo: r.cuerpo.efectivo,
          transferencia: r.cuerpo.transferencia,
          motivo: form.motivo.trim(),
        }),
      });
      toast.success(`Pedido #${pedido.id} corregido`);
      onClose();
      onCambio();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo corregir', { duration: 6000 });
    } finally {
      setGuardando(false);
    }
  };

  const campo = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const completado = pedido.estado === 'COMPLETADO';
  // Un repartidor que ya no trabaja sigue apareciendo en sus pedidos antiguos
  const opciones = pedido.repartidor && !repartidores.some((x) => x.id === pedido.repartidor!.id) ? [pedido.repartidor, ...repartidores] : repartidores;

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={corrigiendo ? `Corregir pedido #${pedido.id}` : `Pedido #${pedido.id}`}
      subtitle={pedido.cliente.nombre}
      footer={
        corrigiendo ? (
          <>
            <Button variant="secondary" onClick={() => setCorrigiendo(false)}>Volver</Button>
            <Button onClick={guardar} disabled={guardando || r.manualDeMas || nuevos > entregados}>{guardando ? 'Guardando…' : 'Guardar corrección'}</Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose}>Cerrar</Button>
            {completado && <Button variant={pedido.saldo > 0 ? 'secondary' : 'primary'} icon={Edit2} onClick={empezar}>Corregir pedido</Button>}
            {pedido.saldo > 0 && <Button icon={Banknote} onClick={() => onCobrar(pedido)}>Cobrar {soles(pedido.saldo)}</Button>}
          </>
        )
      }
    >
      {corrigiendo ? (
        <>
          <p className="rounded-xl bg-brand-50/70 px-4 py-3 text-sm text-brand-800">
            Escribe los datos como debieron quedar. El stock, los envases que debe el cliente y la Caja se ajustan solos por la diferencia.
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="Entregados"><Input type="number" min="0" value={form.entregados} onChange={campo('entregados')} /></Field>
            <Field label="Vacíos devueltos"><Input type="number" min="0" value={form.devueltos} onChange={campo('devueltos')} /></Field>
            <Field label="Envases nuevos"><Input type="number" min="0" value={form.nuevos} onChange={campo('nuevos')} /></Field>
            <Field label="Precio (S/)"><Input type="number" min="0" step="0.10" value={form.precio} onChange={campo('precio')} /></Field>
          </div>
          <Field label="Repartidor">
            <Select value={form.repartidorId} onChange={campo('repartidorId')}>
              <option value="">Sin asignar</option>
              {opciones.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </Select>
          </Field>
          <div className="flex items-center justify-between rounded-xl border border-slate-200 px-4 py-3 text-sm">
            <span className="text-slate-600">Nuevo total{tarjeta > 0 && <span className="text-xs text-slate-500"> · {soles(tarjeta)} ya pagados con tarjeta</span>}</span>
            <span className="text-lg font-bold tabular-nums text-slate-900">{soles(total)}</span>
          </div>
          <SelectorCobro total={porCubrir} value={cobro} onChange={setCobro} uso="correccion" yapesPropios={yapesPropios} />
          <Field label="Motivo de la corrección" hint="Queda en el historial del pedido y en la bitácora">
            <Input value={form.motivo} onChange={campo('motivo')} placeholder="Ej. Se registró efectivo, pero pagó por Yape" maxLength={200} />
          </Field>
        </>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-4">
            {[
              ['Estado', pedido.estado === 'COMPLETADO' ? 'Completado' : pedido.estado === 'CANCELADO' ? 'Cancelado' : pedido.estado],
              ['Fecha', cuando(pedido.fechaCompletado ?? pedido.fechaCreacion)],
              ['Repartidor', pedido.repartidor?.nombre ?? 'Sin asignar'],
              ['Total', soles(Number(pedido.montoTotal ?? 0))],
              ['Solicitados', pedido.cantidadSolicitada],
              ['Entregados', pedido.cantidadEntregada ?? '—'],
              ['Vacíos devueltos', pedido.vaciosDevueltos ?? '—'],
              ['Envases nuevos', pedido.envasesNuevosVendidos],
            ].map(([k, v]) => (
              <div key={String(k)}>
                <dt className="text-xs text-slate-500">{k}</dt>
                <dd className="font-semibold text-slate-900">{v}</dd>
              </div>
            ))}
          </dl>

          <section>
            <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800"><Receipt size={15} className="text-brand-500" /> Pagos</h4>
            {pedido.pagos.length === 0 && <p className="text-sm text-slate-500">Todavía no hay pagos.</p>}
            <ul className="divide-y divide-slate-100">
              {pedido.pagos.map((p) => {
                const I = ICONO[p.metodoPago] ?? Banknote;
                return (
                  <li key={p.id} className="flex items-center gap-3 py-2 text-sm">
                    <I size={16} className="shrink-0 text-slate-400" />
                    <div className="min-w-0 flex-1">
                      <Badge tone={TONO_METODO[p.metodoPago] ?? 'slate'}>{p.metodoPago}</Badge>
                      <p className="mt-0.5 truncate text-xs text-slate-500">
                        {cuando(p.fechaHora)}{p.remitente && ` · ${p.remitente.toLowerCase()}`}{p.numeroOperacion && ` · Op. ${p.numeroOperacion}`}
                      </p>
                    </div>
                    <span className="font-semibold tabular-nums text-slate-900">{soles(Number(p.monto))}</span>
                  </li>
                );
              })}
            </ul>
            {pedido.saldo > 0 && (
              <p className="mt-1 flex justify-between rounded-lg bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
                <span>Debe</span><span className="tabular-nums">{soles(pedido.saldo)}</span>
              </p>
            )}
          </section>

          <section>
            <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800"><Truck size={15} className="text-brand-500" /> Recorrido</h4>
            {!seg ? <Skeleton className="h-12" /> : (
              <ul className="space-y-1.5 text-sm">
                <li className="flex gap-3"><span className="w-28 shrink-0 text-xs leading-5 text-slate-500">{cuando(pedido.fechaCreacion)}</span><span className="text-slate-700">Pedido registrado</span></li>
                {seg.movimientos.map((m) => (
                  <li key={m.id} className="flex gap-3">
                    <span className="w-28 shrink-0 text-xs leading-5 text-slate-500">{cuando(m.fecha)}</span>
                    <span className="text-slate-700">{MOVIMIENTO[m.tipo] ?? m.tipo} · {m.cantidad} bidones{m.nota && m.tipo !== 'AJUSTE' && <span className="text-slate-500"> ({m.nota})</span>}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {seg && seg.correcciones.length > 0 && (
            <section>
              <h4 className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-800"><History size={15} className="text-brand-500" /> Correcciones</h4>
              <ul className="space-y-2">
                {seg.correcciones.map((c) => (
                  <li key={c.id} className="rounded-xl border border-slate-200 px-4 py-3 text-sm">
                    <p className="flex flex-wrap justify-between gap-x-3 font-medium text-slate-800">
                      <span>{c.motivo}</span>
                      <span className="text-xs font-normal leading-5 text-slate-500">{c.usuarioNombre} · {cuando(c.fecha)}</span>
                    </p>
                    <ul className="mt-1 text-xs text-slate-600">{c.cambios.split('; ').map((x) => <li key={x}>{x}</li>)}</ul>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </Modal>
  );
}
