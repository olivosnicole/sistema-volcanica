import { useState, useEffect, useMemo, type FormEvent } from 'react';
import { Smartphone, Plus, RefreshCw, Wallet, Banknote, Monitor, Link2, Unlink, Receipt, Truck, CreditCard, Download } from 'lucide-react';
import toast from 'react-hot-toast';
import { api, API_URL } from '../lib/api';
import {
  PageHeader,
  Card,
  StatCard,
  Badge,
  Button,
  Modal,
  Field,
  Input,
  Select,
  Segmented,
  SearchInput,
  EmptyState,
  Skeleton,
  type Tono,
} from './ui';
import { usePaginas } from './ui/Paginacion';

interface Pago {
  id: number;
  monto: string | number;
  metodoPago: string;
  numeroOperacion: string | null;
  remitente: string | null;
  fechaHora: string;
  origen: string;
  pedido: { id: number; cliente: { nombre: string } } | null;
}

type Filtro = 'Todos' | 'Yape' | 'Efectivo' | 'Sin asociar';

const soles = (n: number) => `S/ ${n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const tonoMetodo = (m: string): Tono => (m.includes('Yape') ? 'violet' : m === 'Efectivo' ? 'green' : 'brand');
const formVacio = { monto: '', metodoPago: 'Efectivo', remitente: '', numeroOperacion: '' };

export default function CajaManager() {
  const [pagos, setPagos] = useState<Pago[]>([]);
  const [cargando, setCargando] = useState(true);
  const [filtro, setFiltro] = useState<Filtro>('Todos');
  const [busqueda, setBusqueda] = useState('');

  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(formVacio);
  const [guardando, setGuardando] = useState(false);

  const cargar = async () => {
    try {
      const data = await api<Pago[]>('/pagos');
      setPagos(Array.isArray(data) ? data : []);
    } catch {
      toast.error('Error al cargar el historial de pagos');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargar();
  }, []);

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (!(Number(form.monto) > 0)) return toast.error('Ingresa un monto válido');
    setGuardando(true);
    try {
      await api('/pagos', {
        method: 'POST',
        body: JSON.stringify({
          monto: Number(form.monto),
          metodoPago: form.metodoPago,
          numeroOperacion: form.numeroOperacion.trim() || undefined,
          remitente: form.remitente.trim() || undefined,
          origen: 'PANEL_WEB',
        }),
      });
      toast.success('Ingreso registrado');
      setForm(formVacio);
      setModal(false);
      cargar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error al registrar el pago');
    } finally {
      setGuardando(false);
    }
  };

  const total = pagos.reduce((s, p) => s + Number(p.monto), 0);
  const totalYape = pagos.filter((p) => p.metodoPago.includes('Yape')).reduce((s, p) => s + Number(p.monto), 0);
  const totalEfectivo = pagos.filter((p) => p.metodoPago === 'Efectivo').reduce((s, p) => s + Number(p.monto), 0);
  const sinAsociar = pagos.filter((p) => p.metodoPago.includes('Yape') && !p.pedido);
  const automaticos = pagos.filter((p) => p.origen === 'APP_ANDROID').length;

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return pagos.filter((p) => {
      const pasaFiltro =
        filtro === 'Todos' ||
        (filtro === 'Yape' && p.metodoPago.includes('Yape')) ||
        (filtro === 'Efectivo' && p.metodoPago === 'Efectivo') ||
        (filtro === 'Sin asociar' && p.metodoPago.includes('Yape') && !p.pedido);
      const pasaBusqueda =
        !q || (p.remitente ?? '').toLowerCase().includes(q) || (p.numeroOperacion ?? '').toLowerCase().includes(q);
      return pasaFiltro && pasaBusqueda;
    });
  }, [pagos, filtro, busqueda]);
  const { visibles, pie } = usePaginas(filtrados, `${filtro}|${busqueda}`);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Caja e ingresos"
        subtitle="Yapes detectados por la app, cobros de pedidos e ingresos manuales"
        icon={Wallet}
        actions={
          <>
            <Button variant="ghost" icon={RefreshCw} onClick={cargar} aria-label="Actualizar" />
            <Button
              variant="secondary"
              icon={Download}
              title="App Android que registra los Yapes. Ábrelo desde el celular que los recibe"
              onClick={() => window.location.assign(API_URL.replace(/\/api$/, '/app'))}
            >
              Descargar app
            </Button>
            <Button icon={Plus} onClick={() => setModal(true)}>Ingreso manual</Button>
          </>
        }
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Ingresos registrados" value={soles(total)} hint={`Últimos ${pagos.length} movimientos`} icon={Wallet} tone="green" />
        <StatCard label="Yape" value={soles(totalYape)} hint={`${automaticos} detectados por la app`} icon={Smartphone} tone="violet" />
        <StatCard label="Efectivo" value={soles(totalEfectivo)} icon={Banknote} tone="brand" />
        <StatCard
          label="Yapes sin asociar"
          value={sinAsociar.length}
          hint={sinAsociar.length ? `${soles(sinAsociar.reduce((s, p) => s + Number(p.monto), 0))} por conciliar` : 'Todo conciliado'}
          icon={Unlink}
          tone={sinAsociar.length ? 'amber' : 'slate'}
        />
      </div>

      <Card bodyClassName="p-0">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 md:flex-row md:items-center md:justify-between">
          <div className="w-full md:max-w-xs">
            <SearchInput placeholder="Buscar remitente u operación…" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
          </div>
          <Segmented<Filtro>
            value={filtro}
            onChange={setFiltro}
            options={[
              { value: 'Todos', label: 'Todos' },
              { value: 'Yape', label: 'Yape' },
              { value: 'Efectivo', label: 'Efectivo' },
              { value: 'Sin asociar', label: `Sin asociar (${sinAsociar.length})` },
            ]}
          />
        </div>

        {cargando ? (
          <div className="space-y-2 p-4">
            {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}
          </div>
        ) : filtrados.length === 0 ? (
          <EmptyState icon={Receipt} title="Sin movimientos" text="Aquí aparecerán los Yapes que capture la app y los cobros manuales." />
        ) : (
          <div className="max-h-[calc(100vh-380px)] min-h-80 overflow-auto">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-[1] bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Fecha</th>
                  <th className="px-3 py-3 font-medium">Remitente</th>
                  <th className="px-3 py-3 font-medium">Método</th>
                  <th className="px-3 py-3 font-medium">Origen</th>
                  <th className="px-3 py-3 font-medium">Conciliación</th>
                  <th className="px-5 py-3 text-right font-medium">Monto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibles.map((p) => {
                  const f = new Date(p.fechaHora);
                  const esYape = p.metodoPago.includes('Yape');
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="whitespace-nowrap px-5 py-3">
                        <p className="font-medium text-slate-700">{f.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })}</p>
                        <p className="text-xs text-slate-400">{f.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}</p>
                      </td>
                      <td className="px-3 py-3">
                        <p className="font-medium capitalize text-slate-800">{(p.remitente || 'Sin remitente').toLowerCase()}</p>
                        <p className="font-mono text-xs text-slate-400">{p.numeroOperacion ? `Op. ${p.numeroOperacion}` : '—'}</p>
                      </td>
                      <td className="px-3 py-3"><Badge tone={tonoMetodo(p.metodoPago)}>{p.metodoPago}</Badge></td>
                      <td className="px-3 py-3">
                        {p.origen === 'APP_ANDROID' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-700">
                            <Smartphone size={14} /> App automática
                          </span>
                        ) : p.origen === 'PASARELA' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-700">
                            <CreditCard size={14} /> Pasarela (link)
                          </span>
                        ) : p.origen === 'PEDIDO' ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                            <Truck size={14} /> Cierre de pedido
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                            <Monitor size={14} /> Panel web
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        {p.pedido ? (
                          <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                            <Link2 size={14} className="text-emerald-600" />
                            Pedido #{p.pedido.id} · <span className="capitalize">{p.pedido.cliente.nombre}</span>
                          </span>
                        ) : esYape ? (
                          <Badge tone="amber">Sin asociar</Badge>
                        ) : (
                          <span className="text-slate-300">—</span>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right text-base font-bold tabular-nums text-slate-900">{soles(Number(p.monto))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {pie}
      </Card>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title="Ingreso manual"
        subtitle="Solo para cobros fuera de un pedido: los pedidos cerrados ya se registran solos"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(false)}>Cancelar</Button>
            <Button type="submit" form="form-pago" disabled={guardando}>{guardando ? 'Guardando…' : 'Registrar ingreso'}</Button>
          </>
        }
      >
        <form id="form-pago" onSubmit={guardar} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Monto (S/)">
              <Input type="number" step="0.10" min={0} autoFocus value={form.monto} onChange={(e) => setForm({ ...form, monto: e.target.value })} placeholder="0.00" />
            </Field>
            <Field label="Método">
              <Select value={form.metodoPago} onChange={(e) => setForm({ ...form, metodoPago: e.target.value })}>
                <option value="Efectivo">Efectivo</option>
                <option value="Transferencia">Transferencia</option>
                <option value="Yape">Yape (manual)</option>
              </Select>
            </Field>
          </div>
          <Field label="Remitente">
            <Input value={form.remitente} onChange={(e) => setForm({ ...form, remitente: e.target.value })} placeholder="Nombre de quien paga" />
          </Field>
          <Field label="N° de operación" hint="Opcional. Evita registrar dos veces el mismo pago.">
            <Input value={form.numeroOperacion} onChange={(e) => setForm({ ...form, numeroOperacion: e.target.value })} />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
