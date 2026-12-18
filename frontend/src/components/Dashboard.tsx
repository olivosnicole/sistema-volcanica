import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LayoutDashboard,
  RefreshCw,
  Wallet,
  ShoppingCart,
  Droplets,
  Receipt,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Info,
  ChevronRight,
  CalendarClock,
  Truck,
  Clock,
  Trophy,
  Building2,
  CreditCard,
  ArrowDownLeft,
  ArrowUpRight,
  Scale,
} from 'lucide-react';
import { api } from '../lib/api';
import { PageHeader, Card, StatCard, Badge, Button, Input, EmptyState, Skeleton } from './ui';
import GraficoVentas from './dashboard/GraficoVentas';
import BarraProporcion from './dashboard/BarraProporcion';

// ---------- Tipos ----------

interface DashboardData {
  rango: { desde: string; hasta: string; dias: number };
  kpis: {
    ventas: number;
    pedidos: number;
    bidones: number;
    envases: number;
    ticketPromedio: number;
    variacion: { ventas: number | null; pedidos: number | null; bidones: number | null; ticketPromedio: number | null };
    hoy: { ventas: number; pedidos: number; bidones: number };
    pendientes: number;
    enRuta: number;
  };
  flujo: {
    ingresos: number;
    porMetodo: { metodo: string; monto: number; pagos: number }[];
    gastos: number;
    numGastos: number;
    planilla: number;
    egresos: number;
    neto: number;
  };
  serie: { fecha: string; ventas: number; bidones: number }[];
  metodos: { metodo: string; monto: number; pedidos: number }[];
  topClientes: { id: number; nombre: string; tipo: string; monto: number; bidones: number }[];
  porTipo: { tipo: string; monto: number; pedidos: number }[];
  inventario: { vacios: number; llenos: number; enRuta: number; demandaPendiente: number };
  alertas: { nivel: 'alta' | 'media' | 'info'; mensaje: string; ruta: string }[];
}

// ---------- Utilidades ----------

const soles = (n: number) => `S/ ${n.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fechaTexto = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' });
};

type Preset = 'hoy' | '7d' | '30d' | 'mes';
const PRESETS: { id: Preset; label: string }[] = [
  { id: 'hoy', label: 'Hoy' },
  { id: '7d', label: '7 días' },
  { id: '30d', label: '30 días' },
  { id: 'mes', label: 'Este mes' },
];

function rangoPreset(p: Preset) {
  const hoy = new Date();
  const hasta = iso(hoy);
  if (p === 'hoy') return { desde: hasta, hasta };
  if (p === 'mes') return { desde: iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1)), hasta };
  const dias = p === '7d' ? 6 : 29;
  return { desde: iso(new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - dias)), hasta };
}

// Colores fijos por categoría (el color sigue a la categoría, no a su ranking)
const COLOR_METODO: Record<string, string> = { Efectivo: '#0e9f9a', Yape: '#e8692a', Transferencia: '#4f63d2', Tarjeta: '#8f2f74', 'Por cobrar': '#c3cecc' };
const COLOR_TIPO: Record<string, string> = { Hogar: '#0e9f9a', Empresa: '#e8692a' };

// ---------- Subcomponentes ----------

function Variacion({ v, claro = false }: { v: number | null; claro?: boolean }) {
  if (v === null) return <span className={claro ? 'text-white/80' : 'text-slate-400'}>Sin datos del periodo anterior</span>;
  const sube = v >= 0;
  const Icon = sube ? TrendingUp : TrendingDown;
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`inline-flex items-center gap-0.5 font-semibold ${claro ? 'rounded-md bg-white/20 px-1 text-white' : sube ? 'text-emerald-600' : 'text-red-600'}`}>
        <Icon size={13} />
        {sube ? '+' : ''}
        {v.toFixed(1)}%
      </span>
      <span className={claro ? 'text-white/80' : 'text-slate-400'}>vs periodo anterior</span>
    </span>
  );
}

function Dato({ label, value, icon: Icon }: { label: string; value: React.ReactNode; icon: typeof Clock }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
        <Icon size={17} />
      </div>
      <div className="min-w-0">
        <p className="text-xs text-slate-500">{label}</p>
        <p className="text-lg font-bold tabular-nums text-slate-900">{value}</p>
      </div>
    </div>
  );
}

const ESTILO_ALERTA = {
  alta: { cls: 'border-red-200 bg-red-50 text-red-800', Icon: AlertTriangle },
  media: { cls: 'border-amber-200 bg-amber-50 text-amber-800', Icon: AlertTriangle },
  info: { cls: 'border-brand-200 bg-brand-50 text-brand-800', Icon: Info },
};

// ---------- Pantalla ----------

export default function Dashboard() {
  const [preset, setPreset] = useState<Preset | null>('30d');
  const [rango, setRango] = useState(rangoPreset('30d'));
  const [data, setData] = useState<DashboardData | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      setData(await api<DashboardData>(`/dashboard?desde=${rango.desde}&hasta=${rango.hasta}`));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error de conexión');
    } finally {
      setCargando(false);
    }
  }, [rango]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const elegirPreset = (p: Preset) => {
    setPreset(p);
    setRango(rangoPreset(p));
  };
  const cambiarFecha = (campo: 'desde' | 'hasta') => (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.value) return;
    setPreset(null);
    setRango((r) => ({ ...r, [campo]: e.target.value }));
  };

  const filtros = (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5" role="group" aria-label="Periodo">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            onClick={() => elegirPreset(p.id)}
            aria-pressed={preset === p.id}
            className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              preset === p.id ? 'bg-brand-700 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1.5">
        <Input type="date" value={rango.desde} max={rango.hasta} onChange={cambiarFecha('desde')} className="max-w-36 py-1.5" aria-label="Desde" />
        <span className="text-slate-400">–</span>
        <Input type="date" value={rango.hasta} min={rango.desde} max={iso(new Date())} onChange={cambiarFecha('hasta')} className="max-w-36 py-1.5" aria-label="Hasta" />
      </div>
      <Button variant="ghost" icon={RefreshCw} onClick={cargar} aria-label="Actualizar" />
    </div>
  );

  const header = (
    <PageHeader
      title="Dashboard"
      subtitle={data ? `Resumen del negocio · ${fechaTexto(data.rango.desde)} – ${fechaTexto(data.rango.hasta)}` : 'Resumen del negocio'}
      icon={LayoutDashboard}
      actions={filtros}
    />
  );

  if (cargando && !data) {
    return (
      <div className="space-y-6">
        {header}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}
        </div>
        <Skeleton className="h-80" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-6">
        {header}
        <Card>
          <EmptyState icon={AlertTriangle} title="No se pudo cargar el dashboard" text={error ?? undefined} />
          <div className="flex justify-center">
            <Button variant="secondary" icon={RefreshCw} onClick={cargar}>Reintentar</Button>
          </div>
        </Card>
      </div>
    );
  }

  const { kpis, inventario, flujo } = data;
  const maxCliente = data.topClientes[0]?.monto || 1;

  return (
    <div className={`space-y-6 transition-opacity ${cargando ? 'opacity-60' : ''}`}>
      {header}

      {/* Alertas accionables */}
      {data.alertas.length > 0 && (
        <div className="grid grid-cols-1 gap-2 lg:grid-cols-2">
          {data.alertas.map((a, i) => {
            const { cls, Icon } = ESTILO_ALERTA[a.nivel];
            return (
              <Link key={i} to={a.ruta} className={`group flex items-center gap-3 rounded-xl border px-4 py-3 text-sm transition-shadow hover:shadow-sm ${cls}`}>
                <Icon size={18} className="shrink-0" />
                <span className="flex-1">{a.mensaje}</span>
                <ChevronRight size={16} className="opacity-50 transition-transform group-hover:translate-x-0.5" />
              </Link>
            );
          })}
        </div>
      )}

      {/* KPIs del periodo */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Ventas del periodo" value={soles(kpis.ventas)} hint={<Variacion v={kpis.variacion.ventas} claro />} icon={Wallet} destacado />
        <StatCard label="Pedidos completados" value={kpis.pedidos} hint={<Variacion v={kpis.variacion.pedidos} />} icon={ShoppingCart} tone="brand" />
        <StatCard
          label="Bidones vendidos"
          value={kpis.bidones}
          hint={<Variacion v={kpis.variacion.bidones} />}
          icon={Droplets}
          tone="violet"
        />
        <StatCard label="Ticket promedio" value={soles(kpis.ticketPromedio)} hint={<Variacion v={kpis.variacion.ticketPromedio} />} icon={Receipt} tone="amber" />
      </div>

      {/* Hoy y operación en curso */}
      <Card bodyClassName="grid grid-cols-2 gap-5 p-5 md:grid-cols-3 xl:grid-cols-6">
        <Dato label="Ventas de hoy" value={soles(kpis.hoy.ventas)} icon={CalendarClock} />
        <Dato label="Pedidos de hoy" value={kpis.hoy.pedidos} icon={ShoppingCart} />
        <Dato label="Pedidos pendientes" value={kpis.pendientes} icon={Clock} />
        <Dato label="Pedidos en ruta" value={kpis.enRuta} icon={Truck} />
        <Dato label="Bidones llenos" value={inventario.llenos} icon={Droplets} />
        <Dato label="Envases nuevos vendidos" value={kpis.envases} icon={Receipt} />
      </Card>

      {/* Dinero que entró y salió (según Caja y Gastos) */}
      <Card title="Ingresos y egresos" icon={Scale} bodyClassName="grid grid-cols-1 gap-6 p-5 lg:grid-cols-2">
        <div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Dato label="Ingresos" value={soles(flujo.ingresos)} icon={ArrowDownLeft} />
            <Dato label="Egresos" value={soles(flujo.egresos)} icon={ArrowUpRight} />
            <Dato label={flujo.neto < 0 ? 'Faltante' : 'Queda'} value={<span className={flujo.neto < 0 ? 'text-red-600' : 'text-emerald-700'}>{soles(flujo.neto)}</span>} icon={Wallet} />
          </div>
          <dl className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-sm">
            <div className="flex justify-between"><dt className="text-slate-600">Gastos <span className="text-xs text-slate-500">· {flujo.numGastos} registros</span></dt><dd className="font-semibold tabular-nums text-slate-900">{soles(flujo.gastos)}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-600">Planilla pagada</dt><dd className="font-semibold tabular-nums text-slate-900">{soles(flujo.planilla)}</dd></div>
          </dl>
        </div>
        <div>
          <p className="mb-3 text-sm font-medium text-slate-700">Ingresos por método</p>
          <BarraProporcion
            colores={COLOR_METODO}
            vacio="Sin ingresos en el periodo"
            items={flujo.porMetodo.map((m) => ({ label: m.metodo, valor: m.monto, detalle: `${m.pagos} ${m.pagos === 1 ? 'pago' : 'pagos'}` }))}
          />
        </div>
      </Card>

      {/* Ventas diarias + distribución */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card title="Ventas diarias (S/)" icon={TrendingUp} className="xl:col-span-2">
          <GraficoVentas data={data.serie} />
        </Card>

        <div className="space-y-6">
          <Card title="Ventas por método de pago" icon={CreditCard}>
            <BarraProporcion
              colores={COLOR_METODO}
              items={data.metodos.map((m) => ({ label: m.metodo, valor: m.monto, detalle: `${m.pedidos} pedidos` }))}
            />
          </Card>
          <Card title="Ventas por tipo de cliente" icon={Building2}>
            <BarraProporcion
              colores={COLOR_TIPO}
              items={data.porTipo.map((t) => ({ label: t.tipo, valor: t.monto, detalle: `${t.pedidos} pedidos` }))}
            />
          </Card>
        </div>
      </div>

      {/* Top clientes */}
      <Card title="Top 5 clientes del periodo" icon={Trophy} bodyClassName="p-0">
        {data.topClientes.length === 0 ? (
          <EmptyState icon={Trophy} title="Sin ventas en el periodo" />
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="w-12 px-5 py-3 font-medium">#</th>
                <th className="px-3 py-3 font-medium">Cliente</th>
                <th className="px-3 py-3 font-medium">Tipo</th>
                <th className="px-3 py-3 text-right font-medium">Bidones</th>
                <th className="w-1/3 px-5 py-3 font-medium">Ventas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.topClientes.map((c, i) => (
                <tr key={c.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 font-semibold text-slate-400">{i + 1}</td>
                  <td className="px-3 py-3 font-medium capitalize text-slate-800">{c.nombre}</td>
                  <td className="px-3 py-3"><Badge tone={c.tipo === 'Empresa' ? 'brand' : 'green'}>{c.tipo}</Badge></td>
                  <td className="px-3 py-3 text-right tabular-nums text-slate-700">{c.bidones}</td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <div className="h-1.5 flex-1 rounded-full bg-slate-100">
                        <div className="h-1.5 rounded-full bg-brand-600" style={{ width: `${(c.monto / maxCliente) * 100}%` }} />
                      </div>
                      <span className="w-24 text-right font-semibold tabular-nums text-slate-900">{soles(c.monto)}</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
