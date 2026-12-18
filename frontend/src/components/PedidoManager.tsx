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
  Banknote,
  AlertTriangle,
  Home,
  Building2,
  Link2,
  Copy,
  MessageCircle,
  HandCoins,
  History,
  LayoutGrid,
  ScrollText,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { api } from '../lib/api';
import { soles } from '../lib/formato';
import { PageHeader, Badge, Button, IconButton, Modal, ConfirmDialog, Field, Input, Segmented, SearchInput, Select, Skeleton } from './ui';
import SelectorCobro, { cobroInicial, resolverCobro } from './pedidos/SelectorCobro';
import CobrarDeuda, { type DeudaPedido } from './pedidos/CobrarDeuda';
import DetallePedido from './pedidos/DetallePedido';
import HistorialPedidos from './pedidos/HistorialPedidos';
import DireccionInput, { ubicacionVacia } from './clientes/DireccionInput';
import { hace, hora, TONO_METODO, urlMapa, urlWhatsApp, type Cliente, type EmpleadoMin, type Pedido } from './pedidos/tipos';

// ---------- Utilidades ----------

const esHoy = (iso: string | null) => {
  if (!iso) return false;
  const d = new Date(iso);
  const h = new Date();
  return d.getFullYear() === h.getFullYear() && d.getMonth() === h.getMonth() && d.getDate() === h.getDate();
};

// Link público de pago (lo abre el cliente en su celular)
const urlPago = (token: string) => `${window.location.origin}/pagar/${token}`;
const mensajeWhatsApp = (p: { cliente: { nombre: string } }, monto: number, token: string) =>
  `Hola ${p.cliente.nombre.split(' ')[0]}, gracias por tu pedido de agua Volcánica. Puedes pagar S/ ${monto.toFixed(2)} con tarjeta aquí: ${urlPago(token)}`;

const aDeuda = (p: Pedido): DeudaPedido => ({ id: p.id, cliente: p.cliente.nombre, total: Number(p.montoTotal ?? 0), saldo: p.saldo });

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

// Dirección del cliente; si está validada, abre la ubicación en el mapa
function Direccion({ c }: { c: Cliente }) {
  const cls = 'mt-0.5 flex items-center gap-1 truncate text-xs text-slate-500';
  if (c.latitud == null || c.longitud == null) {
    return <p className={cls}><MapPin size={12} className="shrink-0" /><span className="truncate">{c.direccion}</span></p>;
  }
  return (
    <a href={urlMapa(c.latitud, c.longitud)} target="_blank" rel="noreferrer" className={`${cls} hover:text-brand-700 hover:underline`} title="Abrir en el mapa">
      <MapPin size={12} className="shrink-0 text-brand-600" /><span className="truncate">{c.direccion}</span>
    </a>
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
  const [nuevoCliente, setNuevoCliente] = useState({ ...ubicacionVacia, telefono: '', tipo: 'Hogar' });
  const [editandoId, setEditandoId] = useState<number | null>(null);
  const [cantidad, setCantidad] = useState('1');
  const [precio, setPrecio] = useState('10');

  // Cancelación
  const [aCancelar, setACancelar] = useState<Pedido | null>(null);

  // Modal de cierre
  const [aCerrar, setACerrar] = useState<Pedido | null>(null);
  const [cierre, setCierre] = useState({ entregados: '1', devueltos: '1', nuevos: '0', precioNuevo: '30' });
  const [cobro, setCobro] = useState(cobroInicial());
  const [cerrando, setCerrando] = useState(false);
  // Link de pago recién generado o consultado (modal para copiar / enviar por WhatsApp)
  const [linkPago, setLinkPago] = useState<{ pedido: Pedido; token: string; monto: number } | null>(null);
  const [aCobrar, setACobrar] = useState<DeudaPedido | null>(null);

  const [vista, setVista] = useState<'tablero' | 'historial'>('tablero');
  const [abierto, setAbierto] = useState<Pedido | null>(null);

  // Cada pedido lleva su propio repartidor; los chips de arriba filtran el tablero
  const [repartidores, setRepartidores] = useState<EmpleadoMin[]>([]);
  const [filtroRep, setFiltroRep] = useState<number | null>(null);
  const [repartidorNuevo, setRepartidorNuevo] = useState('');
  useEffect(() => {
    api<EmpleadoMin[]>('/empleados?activos=1')
      .then((e) => setRepartidores(e.filter((x) => x.cargo === 'REPARTIDOR')))
      .catch(() => {});
  }, []);
  const asignar = async (p: Pedido, id: string) => {
    try {
      await api(`/pedidos/${p.id}/repartidor`, { method: 'PUT', body: JSON.stringify({ repartidorId: id ? Number(id) : null }) });
      cargar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo asignar el repartidor');
    }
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

  // ---------- Acciones: pedido ----------

  const limpiar = () => {
    setCliente(null);
    setBusqueda('');
    setCreandoCliente(false);
    setEditandoId(null);
    setCantidad('1');
    setPrecio('10');
    setNuevoCliente({ ...ubicacionVacia, telefono: '', tipo: 'Hogar' });
    setRepartidorNuevo('');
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
    setRepartidorNuevo(p.repartidor ? String(p.repartidor.id) : '');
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
        body: JSON.stringify({ clienteId: cliente.id, cantidadSolicitada: Number(cantidad), precioUnitarioRecarga: Number(precio), repartidorId: repartidorNuevo ? Number(repartidorNuevo) : null }),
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
    if (!p.repartidor && repartidores.length > 0) return toast.error('Elige qué repartidor lleva el pedido');
    try {
      await api(`/pedidos/${p.id}/en-ruta`, { method: 'PUT', body: JSON.stringify({}) });
      toast.success(`Pedido de ${p.cliente.nombre} en ruta${p.repartidor ? ` con ${p.repartidor.nombre}` : ''}`);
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
    setCobro(cobroInicial());
    setCierre({
      entregados: String(p.cantidadSolicitada),
      devueltos: String(p.cantidadSolicitada),
      nuevos: '0',
      precioNuevo: String(Number(p.precioUnitarioEnvase)),
    });
  };

  const entregados = Number(cierre.entregados) || 0;
  const devueltos = Number(cierre.devueltos) || 0;
  const nuevos = Number(cierre.nuevos) || 0;
  const precioRecarga = aCerrar ? Number(aCerrar.precioUnitarioRecarga) : 10;
  const recargas = entregados - nuevos;
  const deuda = entregados - devueltos - nuevos;
  const total = recargas * precioRecarga + nuevos * Number(cierre.precioNuevo);
  const cob = resolverCobro(cobro, Math.max(0, total));
  // Falta decidir qué pasa con lo no pagado (ej. solo llegó un Yape de 30 para 35)
  const faltaDecidir = cob.falta > 0 && !cob.cuerpo.resto;
  const cierreInvalido = total < 0 || nuevos > entregados || cob.manualDeMas || faltaDecidir;

  const completar = async () => {
    if (!aCerrar) return;
    setCerrando(true);
    try {
      const r = await api<Pedido>(`/pedidos/${aCerrar.id}/completar`, {
        method: 'PUT',
        body: JSON.stringify({ cantidadEntregada: entregados, vaciosDevueltos: devueltos, envasesNuevosVendidos: nuevos, ...cob.cuerpo }),
      });
      const link = cob.cuerpo.resto === 'LINK' && r.solicitudPago;
      toast.success(link ? 'Entrega completada. Envía el link de pago al cliente.' : cob.falta > 0 ? `Entrega completada. ${aCerrar.cliente.nombre} debe ${soles(cob.falta)}` : '¡Entrega completada!');
      if (link) setLinkPago({ pedido: aCerrar, token: link.token, monto: Number(link.monto) });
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

  const copiar = async (texto: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      toast.success('Link copiado');
    } catch {
      toast.error('No se pudo copiar; selecciónalo manualmente');
    }
  };

  // ---------- Datos derivados ----------

  // Entregados que aún deben dinero (cualquier día)
  const porCobrar = pedidos.filter((p) => p.saldo > 0);
  const delRepartidor = (p: Pedido) => filtroRep === null || p.repartidor?.id === filtroRep;

  const pendientes = pedidos.filter((p) => p.estado === 'PENDIENTE' && delRepartidor(p));
  const enRuta = pedidos.filter((p) => p.estado === 'EN_RUTA' && delRepartidor(p));
  const completadosHoy = pedidos
    .filter((p) => p.estado === 'COMPLETADO' && esHoy(p.fechaCompletado) && delRepartidor(p))
    .sort((a, b) => new Date(b.fechaCompletado!).getTime() - new Date(a.fechaCompletado!).getTime());

  const bidonesPendientes = pendientes.reduce((s, p) => s + p.cantidadSolicitada, 0);
  const bidonesRuta = enRuta.reduce((s, p) => s + p.cantidadSolicitada, 0);
  const cobradoHoy = completadosHoy.reduce((s, p) => s + Number(p.montoTotal ?? 0) - p.saldo, 0);
  const reparto = repartidores.map((r) => {
    const suyos = pedidos.filter((p) => p.repartidor?.id === r.id);
    return { ...r, enRuta: suyos.filter((p) => p.estado === 'EN_RUTA').length, hoy: suyos.filter((p) => p.estado === 'COMPLETADO' && esHoy(p.fechaCompletado)).length };
  });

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
            <Segmented
              value={vista}
              onChange={setVista}
              options={[
                { value: 'tablero', label: <><LayoutGrid size={14} /> Tablero</> },
                { value: 'historial', label: <><History size={14} /> Historial</> },
              ]}
            />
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

      {/* Pedidos entregados con deuda */}
      {vista === 'tablero' && porCobrar.length > 0 && (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-amber-900">
              <HandCoins size={16} /> Por cobrar
              <span className="font-normal text-amber-800">
                · {porCobrar.length} pedido{porCobrar.length !== 1 && 's'} · {soles(porCobrar.reduce((s, p) => s + p.saldo, 0))}
              </span>
            </h3>
            <Link to="/deudas" className="shrink-0 text-sm font-semibold text-amber-900 hover:underline">Ver deudas</Link>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">
            {porCobrar.slice(0, 6).map((p) => (
              <div key={p.id} className="flex items-center gap-1 rounded-xl border border-amber-200 bg-white px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold capitalize text-slate-800">{p.cliente.nombre}</p>
                  <p className="text-xs text-slate-500">
                    #{p.id} · {new Date(p.fechaCompletado!).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })} · debe{' '}
                    <span className="font-semibold text-slate-700">{soles(p.saldo)}</span>
                    {p.saldo < Number(p.montoTotal) && ` de ${soles(Number(p.montoTotal))}`}
                  </p>
                </div>
                <IconButton icon={Link2} label="Link de pago con tarjeta" tone="brand" onClick={() => verLink(p)} />
                <IconButton icon={Banknote} label="Registrar cobro" tone="brand" onClick={() => setACobrar(aDeuda(p))} />
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Repartidores: resumen del día y filtro */}
      {vista === 'tablero' && !cargando && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrar por repartidor">
          <span className="flex items-center gap-1.5 text-sm font-medium text-slate-600"><Truck size={15} className="text-slate-400" /> Repartidores</span>
          {reparto.length === 0 && <span className="text-sm text-slate-500">Aún no hay repartidores.</span>}
          {reparto.map((r) => (
            <button
              key={r.id}
              type="button"
              aria-pressed={filtroRep === r.id}
              onClick={() => setFiltroRep(filtroRep === r.id ? null : r.id)}
              className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${filtroRep === r.id ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'}`}
            >
              <span className="font-semibold">{r.nombre}</span>
              <span className="text-xs text-slate-500"> · {r.enRuta} en ruta · {r.hoy} hoy</span>
            </button>
          ))}
          <Link to="/personal" className="text-sm font-semibold text-brand-700 hover:underline">Administrar personal</Link>
        </div>
      )}

      {vista === 'historial' && !cargando && <HistorialPedidos pedidos={pedidos} repartidores={repartidores} onAbrir={setAbierto} />}

      {/* Tablero */}
      {cargando ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-96" />)}
        </div>
      ) : vista === 'tablero' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <Columna titulo="Pendientes" icono={Clock} color="bg-amber-100 text-amber-700" cantidad={pendientes.length} extra={`${bidonesPendientes} bidones`} vacio="No hay pedidos por despachar">
            {pendientes.map((p) => (
              <article key={p.id} className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm transition-shadow hover:shadow-md">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-semibold capitalize text-slate-900">{p.cliente.nombre}</p>
                    <Direccion c={p.cliente} />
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
                {repartidores.length > 0 && (
                  <Select
                    value={p.repartidor?.id ?? ''}
                    onChange={(e) => asignar(p, e.target.value)}
                    className={`mt-2.5 py-1.5 text-xs ${p.repartidor ? '' : 'border-amber-300 text-amber-800'}`}
                    aria-label={`Repartidor del pedido de ${p.cliente.nombre}`}
                  >
                    <option value="">Elegir repartidor…</option>
                    {repartidores.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
                  </Select>
                )}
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
                    <Direccion c={p.cliente} />
                  </div>
                  <span className="flex shrink-0 items-center gap-1 rounded-lg bg-brand-50 px-2 py-1 text-xs font-bold text-brand-700">
                    <Droplets size={12} />
                    {p.cantidadSolicitada}
                  </span>
                </div>
                {repartidores.length > 0 && (
                  <label className="mt-2 flex items-center gap-1.5 text-xs text-slate-500">
                    <Truck size={13} className="shrink-0" />
                    <Select value={p.repartidor?.id ?? ''} onChange={(e) => asignar(p, e.target.value)} className="py-1 text-xs font-medium" aria-label={`Repartidor del pedido de ${p.cliente.nombre}`}>
                      {!p.repartidor && <option value="">Sin asignar</option>}
                      {repartidores.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
                    </Select>
                  </label>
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
              <article key={p.id} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white py-2.5 pl-3.5 pr-1.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold capitalize text-slate-800">{p.cliente.nombre}</p>
                  <p className="truncate text-xs text-slate-500">
                    {hora(p.fechaCompletado!)} · {p.cantidadEntregada ?? 0} bidones{p.repartidor && ` · ${p.repartidor.nombre}`}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-bold tabular-nums text-slate-900">{soles(Number(p.montoTotal ?? 0))}</p>
                  {p.saldo > 0 ? <Badge tone="amber">Debe {soles(p.saldo)}</Badge> : <Badge tone={TONO_METODO[p.metodoPago ?? ''] ?? 'slate'}>{p.metodoPago ?? 'Pagado'}</Badge>}
                </div>
                <IconButton icon={ScrollText} label="Ver o corregir pedido" tone="brand" onClick={() => setAbierto(p)} />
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
        <div>
          <span className="mb-1.5 block text-sm font-medium text-slate-700">Cliente</span>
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
              <DireccionInput placeholder="Dirección de entrega" value={nuevoCliente} onChange={(u) => setNuevoCliente({ ...nuevoCliente, ...u })} />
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
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Field label="Bidones">
            <Stepper value={cantidad} onChange={setCantidad} min={1} />
          </Field>
          <Field label="Precio por recarga (S/)">
            <Input type="number" step="0.10" min={0} value={precio} onChange={(e) => setPrecio(e.target.value)} className="text-center font-bold" />
          </Field>
        </div>

        {repartidores.length > 0 && (
          <Field label="Repartidor" hint="Puedes dejarlo para cuando salga a ruta">
            <Select value={repartidorNuevo} onChange={(e) => setRepartidorNuevo(e.target.value)}>
              <option value="">Sin asignar todavía</option>
              {repartidores.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
            </Select>
          </Field>
        )}

        <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
          <span className="text-sm text-slate-600">Total estimado</span>
          <span className="text-lg font-bold tabular-nums text-slate-900">{soles((Number(cantidad) || 0) * (Number(precio) || 0))}</span>
        </div>
      </Modal>

      {/* ---------- Modal: finalizar entrega ---------- */}
      <Modal
        open={aCerrar !== null}
        onClose={() => setACerrar(null)}
        size="xl"
        title="Finalizar entrega"
        subtitle={aCerrar ? `Pedido #${aCerrar.id}` : ''}
        footer={
          <>
            {faltaDecidir && (
              <span className="mr-auto self-center text-sm font-medium text-amber-700">
                {cob.pagado > 0 ? `Faltan ${soles(cob.falta)}: elige qué pasa con eso` : 'Marca el pago recibido'}
              </span>
            )}
            <Button variant="secondary" onClick={() => setACerrar(null)}>Volver</Button>
            <button
              onClick={completar}
              disabled={cerrando || cierreInvalido}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50"
            >
              <Check size={16} /> {cerrando ? 'Cerrando…' : cob.pagado > 0 ? `Confirmar y cobrar ${soles(cob.pagado)}` : 'Confirmar entrega'}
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

            {nuevos > entregados ? (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">Los envases nuevos no pueden superar los bidones entregados.</p>
            ) : total > 0 ? (
              <SelectorCobro total={total} value={cobro} onChange={setCobro} />
            ) : null}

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
              href={urlWhatsApp(linkPago.pedido.cliente.telefono ?? '', mensajeWhatsApp(linkPago.pedido, linkPago.monto, linkPago.token))}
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

      <CobrarDeuda deuda={aCobrar} onClose={() => setACobrar(null)} onCobrado={cargar} />
      <DetallePedido
        pedido={abierto}
        repartidores={repartidores}
        onClose={() => setAbierto(null)}
        onCambio={cargar}
        onCobrar={(p) => {
          setAbierto(null);
          setACobrar(aDeuda(p));
        }}
      />
    </div>
  );
}
