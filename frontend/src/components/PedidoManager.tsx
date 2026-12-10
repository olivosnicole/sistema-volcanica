import { useState, useEffect, type ReactNode } from 'react';
import {
  Plus,
  Minus,
  Clock,
  Truck,
  CheckCircle2,
  UserPlus,
  Edit2,
  XCircle,
  ArrowRight,
  Check,
  ShoppingCart,
  MapPin,
  Droplets,
  Wallet,
  Smartphone,
  Banknote,
  Landmark,
  AlertTriangle,
  Home,
  Building2,
  Link2,
  Copy,
  MessageCircle,
  CreditCard,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../lib/api';
import {
  PageHeader,
  Badge,
  Button,
  IconButton,
  Modal,
  ConfirmDialog,
  Field,
  Input,
  Segmented,
  SearchInput,
  Select,
  Skeleton,
  type Tono,
} from './ui';

// ---------- Tipos ----------

interface Cliente {
  id: number;
  nombre: string;
  direccion: string;
  telefono: string;
  tipo: string;
  bidonesPrestados: number;
}

interface Pedido {
  id: number;
  cliente: Cliente;
  cantidadSolicitada: number;
  cantidadEntregada: number | null;
  precioUnitarioRecarga: string | number;
  montoTotal: string | number | null;
  estado: 'PENDIENTE' | 'EN_RUTA' | 'COMPLETADO' | 'CANCELADO';
  metodoPago: string | null;
  fechaCreacion: string;
  fechaCompletado: string | null;
  repartidor?: { id: number; nombre: string } | null;
  pagoId?: number | null;
  solicitudPago?: { token: string; estado: string; expiraEn: string; monto: string | number } | null;
}

interface EmpleadoMin {
  id: number;
  nombre: string;
  cargo: string;
}

interface PagoYape {
  id: number;
  monto: string | number;
  remitente: string | null;
  numeroOperacion: string | null;
  fechaHora: string;
}

type Metodo = 'Efectivo' | 'Yape' | 'Transferencia' | 'Link de pago';

// ---------- Utilidades ----------

const soles = (n: number) => `S/ ${n.toFixed(2)}`;
const esHoy = (iso: string | null) => {
  if (!iso) return false;
  const d = new Date(iso);
  const h = new Date();
  return d.getFullYear() === h.getFullYear() && d.getMonth() === h.getMonth() && d.getDate() === h.getDate();
};
function hace(iso: string) {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return new Date(iso).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' });
}
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
const TONO_METODO: Record<string, Tono> = { Efectivo: 'green', Yape: 'violet', Transferencia: 'brand', Tarjeta: 'brand', 'Link de pago': 'amber' };

// Link público de pago (lo abre el cliente en su celular)
const urlPago = (token: string) => `${window.location.origin}/pagar/${token}`;
const telefonoWhatsApp = (tel: string) => {
  const d = tel.replace(/\D/g, '');
  return d.length === 9 ? `51${d}` : d; // celulares peruanos de 9 dígitos
};
const mensajeWhatsApp = (p: { id: number; cliente: { nombre: string } }, monto: number, token: string) =>
  `Hola ${p.cliente.nombre.split(' ')[0]}, gracias por tu pedido de agua Volcánica. Puedes pagar S/ ${monto.toFixed(2)} con tarjeta aquí: ${urlPago(token)}`;

// ---------- Subcomponentes ----------

function Columna({
  titulo,
  icono: Icon,
  color,
  cantidad,
  extra,
  vacio,
  children,
}: {
  titulo: string;
  icono: typeof Clock;
  color: string;
  cantidad: number;
  extra?: string;
  vacio: string;
  children: ReactNode;
}) {
  return (
    <section className="flex min-h-[420px] flex-col rounded-2xl border border-slate-200 bg-slate-100/60">
      <header className="flex items-center justify-between px-4 py-3">
        <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${color}`}>
            <Icon size={15} />
          </span>
          {titulo}
          <span className="rounded-full bg-white px-2 py-0.5 text-xs font-bold text-slate-600 ring-1 ring-slate-200">{cantidad}</span>
        </h3>
        {extra && <span className="text-xs font-medium text-slate-500">{extra}</span>}
      </header>
      <div className="flex max-h-[calc(100vh-330px)] min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-3 pb-3">
        {cantidad === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-xl border-2 border-dashed border-slate-200 p-6 text-center text-sm text-slate-400">
            {vacio}
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}

function Stepper({ value, onChange, min = 0 }: { value: string; onChange: (v: string) => void; min?: number }) {
  const n = Number(value) || 0;
  return (
    <div className="flex items-center rounded-lg border border-slate-300 bg-white focus-within:border-brand-600 focus-within:ring-2 focus-within:ring-brand-100">
      <button type="button" onClick={() => onChange(String(Math.max(min, n - 1)))} className="px-3 py-2 text-slate-500 hover:text-slate-800" aria-label="Restar">
        <Minus size={15} />
      </button>
      <input
        type="number"
        min={min}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full min-w-0 bg-transparent py-2 text-center text-sm font-bold text-slate-900 focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
      <button type="button" onClick={() => onChange(String(n + 1))} className="px-3 py-2 text-slate-500 hover:text-slate-800" aria-label="Sumar">
        <Plus size={15} />
      </button>
    </div>
  );
}

// ---------- Pantalla ----------

export default function PedidoManager() {
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [cargando, setCargando] = useState(true);

  // Modal nuevo / editar
  const [modalPedido, setModalPedido] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [encontrados, setEncontrados] = useState<Cliente[]>([]);
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [creandoCliente, setCreandoCliente] = useState(false);
  const [nuevoCliente, setNuevoCliente] = useState({ direccion: '', telefono: '', tipo: 'Hogar' });
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [cantidad, setCantidad] = useState('1');
  const [precio, setPrecio] = useState('10');

  // Cancelación
  const [aCancelar, setACancelar] = useState<Pedido | null>(null);

  // Modal de cierre
  const [aCerrar, setACerrar] = useState<Pedido | null>(null);
  const [yapes, setYapes] = useState<PagoYape[]>([]);
  const [pagoYapeId, setPagoYapeId] = useState<number | null>(null);
  const [cierre, setCierre] = useState({ entregados: '1', devueltos: '1', nuevos: '0', precioNuevo: '30', metodo: 'Efectivo' as Metodo });
  const [cerrando, setCerrando] = useState(false);
  // Link de pago recién generado o consultado (modal para copiar / enviar por WhatsApp)
  const [linkPago, setLinkPago] = useState<{ pedido: Pedido; token: string; monto: number } | null>(null);
  const [aCobrar, setACobrar] = useState<Pedido | null>(null);

  // Repartidor que sale con los pedidos (se recuerda entre visitas). Sirve para su pago por producción.
  const [repartidores, setRepartidores] = useState<EmpleadoMin[]>([]);
  const [repartidorId, setRepartidorId] = useState(() => localStorage.getItem('volcanica.repartidor') ?? '');
  useEffect(() => {
    api<EmpleadoMin[]>('/empleados?activos=1')
      .then((e) => setRepartidores(e.filter((x) => x.cargo === 'REPARTIDOR')))
      .catch(() => {});
  }, []);
  const elegirRepartidor = (v: string) => {
    setRepartidorId(v);
    localStorage.setItem('volcanica.repartidor', v);
  };

  const cargar = async () => {
    try {
      const data = await api<Pedido[]>('/pedidos');
      if (Array.isArray(data)) setPedidos(data);
    } catch {
      toast.error('Error al cargar pedidos');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    cargar();
  }, []);

  // Búsqueda de clientes con debounce
  useEffect(() => {
    if (cliente || creandoCliente || editandoId || busqueda.trim().length < 2) {
      setEncontrados([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        setEncontrados(await api<Cliente[]>(`/clientes/buscar?q=${encodeURIComponent(busqueda.trim())}`));
      } catch {
        setEncontrados([]);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [busqueda, cliente, creandoCliente, editandoId]);

  // Yapes libres al elegir Yape en el cierre
  useEffect(() => {
    if (!aCerrar || cierre.metodo !== 'Yape') return;
    api<PagoYape[]>('/pagos/yape-pendientes')
      .then((data) => setYapes(Array.isArray(data) ? data : []))
      .catch(() => {
        toast.error('Error al cargar Yapes');
        setYapes([]);
      });
  }, [cierre.metodo, aCerrar]);

  // ---------- Acciones: pedido ----------

  const limpiar = () => {
    setCliente(null);
    setBusqueda('');
    setCreandoCliente(false);
    setEditandoId(null);
    setCantidad('1');
    setPrecio('10');
    setNuevoCliente({ direccion: '', telefono: '', tipo: 'Hogar' });
  };

  const abrirNuevo = () => {
    limpiar();
    setModalPedido(true);
  };

  const abrirEdicion = (p: Pedido) => {
    limpiar();
    setEditandoId(p.id);
    setCliente(p.cliente);
    setCantidad(String(p.cantidadSolicitada));
    setPrecio(String(Number(p.precioUnitarioRecarga)));
    setModalPedido(true);
  };

  const elegirCliente = (c: Cliente) => {
    setCliente(c);
    setBusqueda(c.nombre);
    setEncontrados([]);
    setCreandoCliente(false);
    // Las empresas suelen tener precio preferencial; se puede cambiar a mano
    if (!editandoId) setPrecio(c.tipo === 'Empresa' ? '9' : '10');
  };

  const crearClienteRapido = async () => {
    if (!nuevoCliente.direccion.trim() || !nuevoCliente.telefono.trim()) return toast.error('Completa dirección y teléfono');
    try {
      const c = await api<Cliente>('/clientes', { method: 'POST', body: JSON.stringify({ nombre: busqueda.trim(), ...nuevoCliente }) });
      elegirCliente(c);
      toast.success('Cliente registrado');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error al registrar cliente');
    }
  };

  const guardarPedido = async () => {
    if (!cliente) return toast.error('Selecciona un cliente');
    if (!(Number(cantidad) > 0)) return toast.error('La cantidad debe ser mayor a 0');
    try {
      await api(editandoId ? `/pedidos/${editandoId}` : '/pedidos', {
        method: editandoId ? 'PUT' : 'POST',
        body: JSON.stringify({ clienteId: cliente.id, cantidadSolicitada: Number(cantidad), precioUnitarioRecarga: Number(precio) }),
      });
      toast.success(editandoId ? 'Pedido actualizado' : 'Pedido registrado');
      setModalPedido(false);
      limpiar();
      cargar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error al guardar');
    }
  };

  const moverARuta = async (p: Pedido) => {
    try {
      const rep = repartidores.find((r) => String(r.id) === repartidorId);
      await api(`/pedidos/${p.id}/en-ruta`, { method: 'PUT', body: JSON.stringify({ repartidorId: rep?.id ?? null }) });
      toast.success(`Pedido de ${p.cliente.nombre} en ruta${rep ? ` con ${rep.nombre}` : ''}`);
      cargar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo mover a ruta', { duration: 6000 });
    }
  };

  const cancelar = async () => {
    if (!aCancelar) return;
    try {
      await api(`/pedidos/${aCancelar.id}/cancelar`, { method: 'PUT' });
      toast.success('Pedido cancelado');
      cargar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error al cancelar');
    } finally {
      setACancelar(null);
    }
  };

  // ---------- Acciones: cierre ----------

  const abrirCierre = (p: Pedido) => {
    setACerrar(p);
    setPagoYapeId(null);
    setYapes([]);
    setCierre({
      entregados: String(p.cantidadSolicitada),
      devueltos: String(p.cantidadSolicitada),
      nuevos: '0',
      precioNuevo: '30',
      metodo: 'Efectivo',
    });
  };

  const entregados = Number(cierre.entregados) || 0;
  const devueltos = Number(cierre.devueltos) || 0;
  const nuevos = Number(cierre.nuevos) || 0;
  const precioRecarga = aCerrar ? Number(aCerrar.precioUnitarioRecarga) : 10;
  const recargas = entregados - nuevos;
  const deuda = entregados - devueltos - nuevos;
  const total = recargas * precioRecarga + nuevos * Number(cierre.precioNuevo);
  const yapeElegido = yapes.find((y) => y.id === pagoYapeId);

  const completar = async () => {
    if (!aCerrar) return;
    if (cierre.metodo === 'Yape' && !pagoYapeId) return toast.error('Selecciona el Yape recibido');
    setCerrando(true);
    try {
      const r = await api<Pedido>(`/pedidos/${aCerrar.id}/completar`, {
        method: 'PUT',
        body: JSON.stringify({
          cantidadEntregada: entregados,
          vaciosDevueltos: devueltos,
          envasesNuevosVendidos: nuevos,
          metodoPago: cierre.metodo,
          pagoId: cierre.metodo === 'Yape' ? pagoYapeId : undefined,
        }),
      });
      toast.success(cierre.metodo === 'Link de pago' ? 'Entrega completada. Envía el link de pago al cliente.' : '¡Entrega completada!');
      if (cierre.metodo === 'Link de pago' && r.solicitudPago) {
        setLinkPago({ pedido: aCerrar, token: r.solicitudPago.token, monto: Number(r.solicitudPago.monto) });
      }
      setACerrar(null);
      cargar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error al completar el pedido', { duration: 6000 });
    } finally {
      setCerrando(false);
    }
  };

  const verLink = async (p: Pedido) => {
    try {
      // Si venció o no existe se genera uno nuevo
      const vigente = p.solicitudPago && p.solicitudPago.estado === 'PENDIENTE' && new Date(p.solicitudPago.expiraEn) > new Date();
      const s = vigente ? p.solicitudPago! : await api<NonNullable<Pedido['solicitudPago']>>(`/pedidos/${p.id}/link-pago`, { method: 'POST' });
      setLinkPago({ pedido: p, token: s.token, monto: Number(s.monto) });
      if (!vigente) cargar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo generar el link');
    }
  };

  const cobrarEnEfectivo = async () => {
    if (!aCobrar) return;
    try {
      await api(`/pedidos/${aCobrar.id}/cobrar`, { method: 'PUT', body: JSON.stringify({ metodoPago: 'Efectivo' }) });
      toast.success(`Cobro de ${aCobrar.cliente.nombre} registrado en Caja`);
      cargar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo registrar el cobro');
    } finally {
      setACobrar(null);
    }
  };

  const copiar = async (texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success('Link copiado');
    } catch {
      toast.error('No se pudo copiar; selecciónalo manualmente');
    }
  };

  // ---------- Datos derivados ----------

  // Entregados que esperan pago por link (cualquier día)
  const porCobrar = pedidos.filter((p) => p.estado === 'COMPLETADO' && p.metodoPago === 'Link de pago' && !p.pagoId);

  const pendientes = pedidos.filter((p) => p.estado === 'PENDIENTE');
  const enRuta = pedidos.filter((p) => p.estado === 'EN_RUTA');
  const completadosHoy = pedidos
    .filter((p) => p.estado === 'COMPLETADO' && esHoy(p.fechaCompletado))
    .sort((a, b) => new Date(b.fechaCompletado!).getTime() - new Date(a.fechaCompletado!).getTime());

  const bidonesPendientes = pendientes.reduce((s, p) => s + p.cantidadSolicitada, 0);
  const bidonesRuta = enRuta.reduce((s, p) => s + p.cantidadSolicitada, 0);
  const cobradoHoy = completadosHoy.filter((p) => p.metodoPago !== 'Link de pago' || p.pagoId).reduce((s, p) => s + Number(p.montoTotal ?? 0), 0);

  const resumen = [
    { label: 'Pendientes', valor: pendientes.length, sub: `${bidonesPendientes} bidones`, icon: Clock, color: 'bg-amber-50 text-amber-600' },
    { label: 'En ruta', valor: enRuta.length, sub: `${bidonesRuta} bidones`, icon: Truck, color: 'bg-brand-50 text-brand-700' },
    { label: 'Entregados hoy', valor: completadosHoy.length, sub: `${completadosHoy.reduce((s, p) => s + (p.cantidadEntregada ?? 0), 0)} bidones`, icon: CheckCircle2, color: 'bg-emerald-50 text-emerald-600' },
    { label: 'Cobrado hoy', valor: soles(cobradoHoy), sub: 'Pedidos completados', icon: Wallet, color: 'bg-violet-50 text-violet-600' },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Gestión de Pedidos"
        subtitle="Registra ventas, despacha a ruta y concilia pagos"
        icon={ShoppingCart}
        actions={
          <>
            {repartidores.length > 0 && (
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <Truck size={16} className="text-slate-400" />
                <span className="hidden xl:inline">Repartidor</span>
                <Select value={repartidorId} onChange={(e) => elegirRepartidor(e.target.value)} className="max-w-48" aria-label="Repartidor que sale a ruta">
                  <option value="">Sin asignar</option>
                  {repartidores.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
                </Select>
              </label>
            )}
            <Button icon={Plus} onClick={abrirNuevo}>Nuevo pedido</Button>
          </>
        }
      />

      {/* Resumen del día */}
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {resumen.map((r) => (
          <div key={r.label} className="flex items-center gap-3 rounded-[20px] border border-slate-200/70 bg-white px-4 py-3 shadow-sm">
            <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${r.color}`}>
              <r.icon size={19} />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-500">{r.label}</p>
              <p className="text-xl font-bold tabular-nums text-slate-900">{r.valor}</p>
            </div>
            <p className="ml-auto hidden text-right text-xs text-slate-400 2xl:block">{r.sub}</p>
          </div>
        ))}
      </div>

      {/* Por cobrar con link de pago */}
      {porCobrar.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-900">
            <CreditCard size={16} /> Por cobrar con link de pago
            <span className="font-normal text-amber-700">
              · {porCobrar.length} pedido{porCobrar.length !== 1 && 's'} · {soles(porCobrar.reduce((s, p) => s + Number(p.montoTotal ?? 0), 0))}
            </span>
          </h3>
          <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
            {porCobrar.map((p) => (
              <div key={p.id} className="flex items-center gap-3 rounded-xl border border-amber-200 bg-white px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold capitalize text-slate-800">{p.cliente.nombre}</p>
                  <p className="text-xs text-slate-500">
                    #{p.id} · {new Date(p.fechaCompletado!).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })} ·{' '}
                    <span className="font-semibold text-slate-700">{soles(Number(p.montoTotal ?? 0))}</span>
                  </p>
                </div>
                <IconButton icon={Link2} label="Ver link de pago" tone="brand" onClick={() => verLink(p)} />
                <IconButton icon={Banknote} label="Pagó en efectivo" tone="brand" onClick={() => setACobrar(p)} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Tablero */}
      {cargando ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-96" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <Columna titulo="Pendientes" icono={Clock} color="bg-amber-100 text-amber-700" cantidad={pendientes.length} extra={`${bidonesPendientes} bidones`} vacio="No hay pedidos por despachar">
            {pendientes.map((p) => (
              <article key={p.id} className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm transition-shadow hover:shadow-md">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold capitalize text-slate-900">{p.cliente.nombre}</p>
                    <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-slate-500">
                      <MapPin size={12} className="shrink-0" />
                      {p.cliente.direccion}
                    </p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1 rounded-lg bg-brand-50 px-2 py-1 text-xs font-bold text-brand-700">
                    <Droplets size={12} />
                    {p.cantidadSolicitada}
                  </span>
                </div>
                <div className="mt-2 flex items-center gap-2 text-xs text-slate-500">
                  <span>{soles(Number(p.precioUnitarioRecarga))} c/u</span>
                  <span className="text-slate-300">·</span>
                  <span>{hace(p.fechaCreacion)}</span>
                  {p.cliente.bidonesPrestados > 0 && (
                    <>
                      <span className="text-slate-300">·</span>
                      <span className="font-medium text-amber-600">Debe {p.cliente.bidonesPrestados}</span>
                    </>
                  )}
                </div>
                <div className="mt-3 flex items-center gap-1 border-t border-slate-100 pt-2.5">
                  <IconButton icon={Edit2} label="Editar pedido" tone="brand" onClick={() => abrirEdicion(p)} />
                  <IconButton icon={XCircle} label="Cancelar pedido" tone="red" onClick={() => setACancelar(p)} />
                  <Button className="ml-auto px-3 py-1.5 text-xs" onClick={() => moverARuta(p)}>
                    Enviar a ruta <ArrowRight size={14} />
                  </Button>
                </div>
              </article>
            ))}
          </Columna>

          <Columna titulo="En ruta" icono={Truck} color="bg-brand-100 text-brand-700" cantidad={enRuta.length} extra={`${bidonesRuta} bidones`} vacio="Ningún pedido en reparto">
            {enRuta.map((p) => (
              <article key={p.id} className="rounded-xl border border-slate-200 border-l-4 border-l-brand-600 bg-white p-3.5 shadow-sm">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold capitalize text-slate-900">{p.cliente.nombre}</p>
                    <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-slate-500">
                      <MapPin size={12} className="shrink-0" />
                      {p.cliente.direccion}
                    </p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1 rounded-lg bg-brand-50 px-2 py-1 text-xs font-bold text-brand-700">
                    <Droplets size={12} />
                    {p.cantidadSolicitada}
                  </span>
                </div>
                {p.repartidor && (
                  <p className="mt-2 flex items-center gap-1 text-xs text-slate-500">
                    <Truck size={12} /> {p.repartidor.nombre}
                  </p>
                )}
                <p className="mt-1 text-xs text-slate-500">
                  A cobrar aprox. <span className="font-semibold text-slate-700">{soles(p.cantidadSolicitada * Number(p.precioUnitarioRecarga))}</span>
                </p>
                <div className="mt-3 flex items-center gap-1 border-t border-slate-100 pt-2.5">
                  <IconButton icon={XCircle} label="Cancelar pedido" tone="red" onClick={() => setACancelar(p)} />
                  <button
                    onClick={() => abrirCierre(p)}
                    className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700"
                  >
                    <Check size={14} /> Finalizar entrega
                  </button>
                </div>
              </article>
            ))}
          </Columna>

          <Columna titulo="Completados hoy" icono={CheckCircle2} color="bg-emerald-100 text-emerald-700" cantidad={completadosHoy.length} extra={soles(cobradoHoy)} vacio="Aún no hay entregas hoy">
            {completadosHoy.map((p) => (
              <article key={p.id} className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold capitalize text-slate-800">{p.cliente.nombre}</p>
                  <p className="text-xs text-slate-400">
                    {hora(p.fechaCompletado!)} · {p.cantidadEntregada ?? 0} bidones
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold tabular-nums text-slate-900">{soles(Number(p.montoTotal ?? 0))}</p>
                  {p.metodoPago === 'Link de pago' && !p.pagoId ? (
                    <button onClick={() => verLink(p)} className="inline-flex" title="Ver link de pago">
                      <Badge tone="amber">Por cobrar</Badge>
                    </button>
                  ) : (
                    <Badge tone={TONO_METODO[p.metodoPago ?? ''] ?? 'slate'}>{p.metodoPago ?? 'Pagado'}</Badge>
                  )}
                </div>
              </article>
            ))}
          </Columna>
        </div>
      )}

      {/* ---------- Modal: nuevo / editar pedido ---------- */}
      <Modal
        open={modalPedido}
        onClose={() => {
          setModalPedido(false);
          limpiar();
        }}
        title={editandoId ? `Editar pedido #${editandoId}` : 'Nuevo pedido'}
        subtitle={editandoId ? 'Cambia cantidad o precio' : 'Busca al cliente y define la cantidad'}
        footer={
          <>
            <Button variant="secondary" onClick={() => { setModalPedido(false); limpiar(); }}>Cancelar</Button>
            <Button onClick={guardarPedido} disabled={!cliente}>{editandoId ? 'Guardar cambios' : 'Registrar pedido'}</Button>
          </>
        }
      >
        <Field label="Cliente">
          {cliente ? (
            <div className="flex items-start justify-between gap-3 rounded-xl border border-brand-100 bg-brand-50/60 p-3">
              <div className="min-w-0">
                <p className="flex items-center gap-2 font-semibold capitalize text-slate-900">
                  {cliente.nombre}
                  <Badge tone={cliente.tipo === 'Empresa' ? 'violet' : 'green'}>{cliente.tipo}</Badge>
                </p>
                <p className="mt-0.5 truncate text-xs text-slate-600">{cliente.direccion} · {cliente.telefono}</p>
                {cliente.bidonesPrestados > 0 && (
                  <p className="mt-1.5 flex items-center gap-1 text-xs font-semibold text-amber-700">
                    <AlertTriangle size={13} /> Debe {cliente.bidonesPrestados} envase(s)
                  </p>
                )}
              </div>
              {!editandoId && (
                <button type="button" onClick={limpiar} className="shrink-0 text-sm font-medium text-brand-700 hover:underline">
                  Cambiar
                </button>
              )}
            </div>
          ) : creandoCliente ? (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm">
                  <span className="text-slate-500">Nuevo cliente:</span>{' '}
                  <span className="font-semibold capitalize text-slate-900">{busqueda}</span>
                </p>
                <Segmented
                  value={nuevoCliente.tipo}
                  onChange={(tipo) => setNuevoCliente({ ...nuevoCliente, tipo })}
                  options={[
                    { value: 'Hogar', label: <Home size={14} /> },
                    { value: 'Empresa', label: <Building2 size={14} /> },
                  ]}
                />
              </div>
              <Input placeholder="Dirección de entrega" value={nuevoCliente.direccion} onChange={(e) => setNuevoCliente({ ...nuevoCliente, direccion: e.target.value })} />
              <Input type="tel" placeholder="Teléfono" value={nuevoCliente.telefono} onChange={(e) => setNuevoCliente({ ...nuevoCliente, telefono: e.target.value })} />
              <div className="flex gap-2">
                <Button variant="secondary" className="flex-1" onClick={() => setCreandoCliente(false)}>Volver</Button>
                <Button className="flex-1" onClick={crearClienteRapido}>Guardar y elegir</Button>
              </div>
            </div>
          ) : (
            <div className="relative">
              <SearchInput autoFocus placeholder="Nombre o teléfono del cliente…" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
              {busqueda.trim().length >= 2 && (
                <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                  {encontrados.map((c) => (
                    <button
                      type="button"
                      key={c.id}
                      onClick={() => elegirCliente(c)}
                      className="block w-full border-b border-slate-100 px-4 py-2.5 text-left hover:bg-slate-50"
                    >
                      <p className="text-sm font-medium capitalize text-slate-800">{c.nombre}</p>
                      <p className="text-xs text-slate-500">{c.telefono} · {c.direccion}</p>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setCreandoCliente(true)}
                    className="flex w-full items-center gap-2 bg-slate-50 px-4 py-2.5 text-sm font-medium text-brand-700 hover:bg-brand-50"
                  >
                    <UserPlus size={16} /> Registrar "{busqueda.trim()}" como nuevo cliente
                  </button>
                </div>
              )}
            </div>
          )}
        </Field>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Bidones">
            <Stepper value={cantidad} onChange={setCantidad} min={1} />
          </Field>
          <Field label="Precio por recarga (S/)">
            <Input type="number" step="0.10" min={0} value={precio} onChange={(e) => setPrecio(e.target.value)} className="text-center font-bold" />
          </Field>
        </div>

        <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
          <span className="text-sm text-slate-600">Total estimado</span>
          <span className="text-lg font-bold tabular-nums text-slate-900">{soles((Number(cantidad) || 0) * (Number(precio) || 0))}</span>
        </div>
      </Modal>

      {/* ---------- Modal: finalizar entrega ---------- */}
      <Modal
        open={aCerrar !== null}
        onClose={() => setACerrar(null)}
        size="lg"
        title="Finalizar entrega"
        subtitle={aCerrar ? `Pedido #${aCerrar.id}` : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setACerrar(null)}>Volver</Button>
            <button
              onClick={completar}
              disabled={cerrando}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
            >
              <Check size={16} /> {cerrando ? 'Cerrando…' : `Confirmar y cobrar ${soles(total)}`}
            </button>
          </>
        }
      >
        {aCerrar && (
          <>
            <div className="flex items-center justify-between rounded-xl border border-brand-100 bg-brand-50/60 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate font-semibold capitalize text-slate-900">{aCerrar.cliente.nombre}</p>
                <p className="truncate text-xs text-slate-600">{aCerrar.cliente.direccion}</p>
              </div>
              <p className="shrink-0 text-right text-xs text-slate-600">
                Salieron <span className="font-bold text-slate-900">{aCerrar.cantidadSolicitada}</span> bidones
                <br />a {soles(precioRecarga)} c/u
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <Field label="Entregados">
                <Stepper value={cierre.entregados} onChange={(v) => setCierre({ ...cierre, entregados: v })} />
              </Field>
              <Field label="Vacíos devueltos">
                <Stepper value={cierre.devueltos} onChange={(v) => setCierre({ ...cierre, devueltos: v })} />
              </Field>
              <Field label={`Envases nuevos (S/ ${cierre.precioNuevo})`}>
                <Stepper value={cierre.nuevos} onChange={(v) => setCierre({ ...cierre, nuevos: v })} />
              </Field>
            </div>

            <Field label="Método de pago">
              <Segmented<Metodo>
                full
                value={cierre.metodo}
                onChange={(metodo) => setCierre({ ...cierre, metodo })}
                options={[
                  { value: 'Efectivo', label: <><Banknote size={15} /> Efectivo</> },
                  { value: 'Yape', label: <><Smartphone size={15} /> Yape</> },
                  { value: 'Transferencia', label: <><Landmark size={15} /> Transferencia</> },
                  { value: 'Link de pago', label: <><CreditCard size={15} /> Tarjeta (link)</> },
                ]}
              />
            </Field>

            {cierre.metodo === 'Link de pago' && (
              <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
                <Link2 size={16} className="mt-0.5 shrink-0" />
                Se generará un link para que el cliente pague {soles(total)} con tarjeta desde su celular. El pedido quedará <b>por cobrar</b> hasta que pague.
              </p>
            )}

            {cierre.metodo === 'Yape' && (
              <div className="rounded-xl border border-violet-200 bg-violet-50/50 p-3">
                <p className="mb-2 text-sm font-semibold text-violet-900">Yapes recibidos sin asociar</p>
                {yapes.length === 0 ? (
                  <p className="text-sm text-violet-700">No hay pagos Yape pendientes. Verifica que la app del celular esté enviando las notificaciones.</p>
                ) : (
                  <div className="max-h-48 space-y-1.5 overflow-y-auto">
                    {yapes.map((y) => {
                      const coincide = Math.abs(Number(y.monto) - total) < 0.01;
                      const elegido = pagoYapeId === y.id;
                      return (
                        <label
                          key={y.id}
                          className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm transition-colors ${
                            elegido ? 'border-violet-400 bg-white ring-2 ring-violet-200' : 'border-transparent bg-white/70 hover:bg-white'
                          }`}
                        >
                          <input type="radio" name="yape" checked={elegido} onChange={() => setPagoYapeId(y.id)} className="accent-violet-600" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate font-medium capitalize text-slate-800">{(y.remitente || 'Sin nombre').toLowerCase()}</p>
                            <p className="text-xs text-slate-500">{hora(y.fechaHora)} · {hace(y.fechaHora)}</p>
                          </div>
                          <span className="font-bold tabular-nums text-slate-900">{soles(Number(y.monto))}</span>
                          {coincide && <Badge tone="green">Coincide</Badge>}
                        </label>
                      );
                    })}
                  </div>
                )}
                {yapeElegido && Math.abs(Number(yapeElegido.monto) - total) >= 0.01 && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-amber-700">
                    <AlertTriangle size={14} />
                    El Yape ({soles(Number(yapeElegido.monto))}) no coincide con el total ({soles(total)}).
                  </p>
                )}
              </div>
            )}

            <div className="space-y-1.5 rounded-xl bg-slate-50 px-4 py-3 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Recargas ({recargas} × {soles(precioRecarga)})</span>
                <span className="tabular-nums">{soles(recargas * precioRecarga)}</span>
              </div>
              {nuevos > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>Envases nuevos ({nuevos} × {soles(Number(cierre.precioNuevo))})</span>
                  <span className="tabular-nums">{soles(nuevos * Number(cierre.precioNuevo))}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
                <span>Total a cobrar</span>
                <span className="tabular-nums text-emerald-600">{soles(total)}</span>
              </div>
            </div>

            {deuda !== 0 && (
              <p
                className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${
                  deuda > 0 ? 'bg-amber-50 text-amber-800' : 'bg-emerald-50 text-emerald-800'
                }`}
              >
                <AlertTriangle size={16} />
                {deuda > 0
                  ? `El cliente quedará debiendo ${deuda} envase(s).`
                  : `El cliente devuelve ${Math.abs(deuda)} envase(s) que debía.`}
              </p>
            )}
          </>
        )}
      </Modal>

      <ConfirmDialog
        open={aCancelar !== null}
        title="Cancelar pedido"
        message={
          aCancelar?.estado === 'EN_RUTA'
            ? `El pedido de ${aCancelar?.cliente.nombre} está en ruta. Sus ${aCancelar?.cantidadSolicitada} bidones regresarán a planta como llenos.`
            : `¿Cancelar el pedido de ${aCancelar?.cliente.nombre} (${aCancelar?.cantidadSolicitada} bidones)?`
        }
        confirmLabel="Cancelar pedido"
        danger
        onConfirm={cancelar}
        onCancel={() => setACancelar(null)}
      />

      {/* ---------- Modal: link de pago ---------- */}
      <Modal
        open={linkPago !== null}
        onClose={() => setLinkPago(null)}
        size="sm"
        title="Link de pago"
        subtitle={linkPago ? `Pedido #${linkPago.pedido.id} · ${linkPago.pedido.cliente.nombre}` : undefined}
        footer={<Button variant="secondary" onClick={() => setLinkPago(null)}>Cerrar</Button>}
      >
        {linkPago && (
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-4 text-center">
              <p className="text-xs uppercase tracking-wide text-slate-500">Monto a cobrar</p>
              <p className="mt-1 text-3xl font-bold tabular-nums text-slate-900">{soles(linkPago.monto)}</p>
            </div>
            <div className="flex items-center gap-2">
              <input
                readOnly
                value={urlPago(linkPago.token)}
                onFocus={(e) => e.target.select()}
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-700"
                aria-label="Link de pago"
              />
              <Button variant="secondary" icon={Copy} onClick={() => copiar(urlPago(linkPago.token))}>Copiar</Button>
            </div>
            <a
              href={`https://wa.me/${telefonoWhatsApp(linkPago.pedido.cliente.telefono ?? '')}?text=${encodeURIComponent(mensajeWhatsApp(linkPago.pedido, linkPago.monto, linkPago.token))}`}
              target="_blank"
              rel="noreferrer"
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#1f9d55] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#188046]"
            >
              <MessageCircle size={17} /> Enviar por WhatsApp
            </a>
            <p className="text-center text-xs text-slate-500">
              El cliente paga con tarjeta desde su celular. El pago entra solo a Caja y el pedido se marca como cobrado.
            </p>
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={aCobrar !== null}
        title="Registrar cobro en efectivo"
        message={`${aCobrar?.cliente.nombre} pagó ${soles(Number(aCobrar?.montoTotal ?? 0))} en efectivo. Se registrará en Caja y el link de pago quedará anulado.`}
        confirmLabel="Registrar cobro"
        onConfirm={cobrarEnEfectivo}
        onCancel={() => setACobrar(null)}
      />
    </div>
  );
}
