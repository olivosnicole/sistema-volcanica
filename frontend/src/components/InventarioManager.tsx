import { useCallback, useEffect, useState } from 'react';
import {
  Package,
  RefreshCw,
  Droplets,
  Truck,
  Users,
  Archive,
  AlertTriangle,
  Sparkles,
  PackagePlus,
  Trash2,
  ClipboardCheck,
  History,
  CalendarDays,
  BarChart3,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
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
  EmptyState,
  Skeleton,
  type Tono,
} from './ui';
import { usePaginas } from './ui/Paginacion';
import GraficoSemanal from './inventario/GraficoSemanal';

// ---------- Tipos ----------

interface Resumen {
  stock: { vacios: number; llenos: number; enRuta: number; enClientes: number; total: number };
  hoy: { lavados: number; despachados: number; mermas: number; vendidos: number; envasesNuevos: number; vaciosRecibidos: number };
  demandaPendiente: number;
  serie: { fecha: string; lavados: number; vendidos: number }[];
  deudores: { id: number; nombre: string; bidonesPrestados: number }[];
  alertas: { nivel: 'alta' | 'media'; mensaje: string }[];
}

interface Movimiento {
  id: number;
  tipo: string;
  cantidad: number;
  deltaVacios: number;
  deltaLlenos: number;
  deltaEnRuta: number;
  nota: string | null;
  responsable: string | null;
  fecha: string;
  pedido: { id: number; cliente: { nombre: string } } | null;
}

type TipoManual = 'LAVADO' | 'INGRESO_ENVASES' | 'MERMA' | 'AJUSTE';

const TIPOS: Record<string, { label: string; tone: Tono }> = {
  INGRESO_ENVASES: { label: 'Ingreso envases', tone: 'violet' },
  LAVADO: { label: 'Lavado', tone: 'brand' },
  SALIDA_RUTA: { label: 'Salida a ruta', tone: 'amber' },
  ENTREGA: { label: 'Entrega', tone: 'green' },
  RETORNO_RUTA: { label: 'Retorno', tone: 'slate' },
  MERMA: { label: 'Merma', tone: 'red' },
  AJUSTE: { label: 'Ajuste', tone: 'slate' },
};

const FORMULARIOS: Record<TipoManual, { titulo: string; subtitulo: string }> = {
  LAVADO: { titulo: 'Registrar lavado y llenado', subtitulo: 'Pasa bidones de vacíos a llenos' },
  INGRESO_ENVASES: { titulo: 'Ingreso de envases', subtitulo: 'Compra de bidones nuevos para la planta' },
  MERMA: { titulo: 'Registrar merma', subtitulo: 'Bidones rotos, rajados o descartados' },
  AJUSTE: { titulo: 'Conteo físico', subtitulo: 'Corrige el stock con lo que hay realmente en planta' },
};

const formInicial = { cantidad: '', destino: 'VACIOS', estado: 'VACIOS', vacios: '', llenos: '', nota: '', responsable: '', empleadoId: '' };

// ---------- Subcomponentes ----------

function Delta({ v }: { v: number }) {
  if (v === 0) return <span className="text-slate-300">—</span>;
  return (
    <span className={`font-semibold tabular-nums ${v > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
      {v > 0 ? `+${v}` : v}
    </span>
  );
}

function FilaHoy({ label, value, icon: Icon }: { label: string; value: number; icon: typeof Package }) {
  return (
    <li className="flex items-center justify-between py-2.5">
      <span className="flex items-center gap-2.5 text-sm text-slate-600">
        <Icon size={16} className="text-slate-400" />
        {label}
      </span>
      <span className="text-base font-bold tabular-nums text-slate-900">{value}</span>
    </li>
  );
}

// ---------- Pantalla ----------

export default function InventarioManager() {
  const esOperario = useAuth().usuario?.rol === 'OPERARIO';
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [movimientos, setMovimientos] = useState<Movimiento[]>([]);
  const [filtroTipo, setFiltroTipo] = useState('');
  const { visibles, pie } = usePaginas(movimientos, filtroTipo);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modal, setModal] = useState<TipoManual | null>(null);
  const [form, setForm] = useState(formInicial);
  const [guardando, setGuardando] = useState(false);
  // Operarios para atribuir el lavado (historial de producción). El operario no elige: se le atribuye a él.
  const [operarios, setOperarios] = useState<{ id: number; nombre: string; cargo: string }[]>([]);
  useEffect(() => {
    if (esOperario) return;
    api<{ id: number; nombre: string; cargo: string }[]>('/empleados?activos=1')
      .then((e) => setOperarios(e.filter((x) => x.cargo !== 'REPARTIDOR')))
      .catch(() => {});
  }, [esOperario]);

  const cargar = useCallback(async () => {
    try {
      const qs = `?limite=1000${filtroTipo ? `&tipo=${filtroTipo}` : ''}`;
      const [r, m] = await Promise.all([
        api<Resumen>('/inventario/resumen'),
        api<Movimiento[]>(`/inventario/movimientos${qs}`),
      ]);
      setResumen(r);
      setMovimientos(m);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Error de conexión con el servidor');
    } finally {
      setCargando(false);
    }
  }, [filtroTipo]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const abrir = (tipo: TipoManual) => {
    setForm({
      ...formInicial,
      // El conteo físico parte de lo que dice el sistema
      vacios: tipo === 'AJUSTE' && resumen ? String(Math.max(0, resumen.stock.vacios)) : '',
      llenos: tipo === 'AJUSTE' && resumen ? String(Math.max(0, resumen.stock.llenos)) : '',
    });
    setModal(tipo);
  };

  const guardar = async () => {
    if (!modal) return;
    setGuardando(true);
    try {
      await api('/inventario/movimientos', {
        method: 'POST',
        body: JSON.stringify({
          tipo: modal,
          cantidad: Number(form.cantidad),
          destino: form.destino,
          estado: form.estado,
          vacios: Number(form.vacios),
          llenos: Number(form.llenos),
          nota: form.nota.trim() || undefined,
          responsable: form.responsable.trim() || undefined,
          empleadoId: form.empleadoId ? Number(form.empleadoId) : undefined,
        }),
      });
      toast.success('Movimiento registrado');
      setModal(null);
      cargar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo registrar');
    } finally {
      setGuardando(false);
    }
  };

  const set = (k: keyof typeof formInicial) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  // ---------- Estados de carga / error ----------

  if (cargando) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-12 w-72" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}
        </div>
        <Skeleton className="h-72" />
      </div>
    );
  }

  if (error || !resumen) {
    return (
      <Card>
        <EmptyState icon={AlertTriangle} title="No se pudo cargar el inventario" text={error ?? undefined} />
        <div className="flex justify-center">
          <Button variant="secondary" icon={RefreshCw} onClick={cargar}>Reintentar</Button>
        </div>
      </Card>
    );
  }

  const { stock, hoy } = resumen;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Control de Bidones"
        subtitle="Inventario de envases, producción diaria y kardex"
        icon={Package}
        actions={
          <>
            <Button variant="ghost" icon={RefreshCw} onClick={cargar} aria-label="Actualizar" />
            {!esOperario && <Button variant="secondary" icon={PackagePlus} onClick={() => abrir('INGRESO_ENVASES')}>Ingreso</Button>}
            <Button variant="secondary" icon={Trash2} onClick={() => abrir('MERMA')}>Merma</Button>
            {!esOperario && <Button variant="secondary" icon={ClipboardCheck} onClick={() => abrir('AJUSTE')}>Conteo físico</Button>}
            <Button icon={Sparkles} onClick={() => abrir('LAVADO')}>Registrar lavado</Button>
          </>
        }
      />

      {/* Alertas */}
      {resumen.alertas.length > 0 && (
        <div className="space-y-2">
          {resumen.alertas.map((a, i) => (
            <div
              key={i}
              role="alert"
              className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${
                a.nivel === 'alta' ? 'border-red-200 bg-red-50 text-red-800' : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              <AlertTriangle size={18} className="mt-0.5 shrink-0" />
              <span><strong className="font-semibold">{a.nivel === 'alta' ? 'Atención: ' : 'Aviso: '}</strong>{a.mensaje}</span>
            </div>
          ))}
        </div>
      )}

      {/* Stock actual */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Vacíos en planta" value={stock.vacios} hint="Esperando lavado" icon={Archive} tone="amber" />
        <StatCard
          label="Llenos listos"
          value={stock.llenos}
          hint={resumen.demandaPendiente > 0 ? `${resumen.demandaPendiente} solicitados en pedidos pendientes` : 'Sin pedidos pendientes'}
          icon={Droplets}
          destacado
        />
        <StatCard label="En ruta" value={stock.enRuta} hint="Cargados en reparto" icon={Truck} tone="violet" />
        <StatCard label="En clientes" value={stock.enClientes} hint={`Total de envases: ${stock.total}`} icon={Users} tone="green" />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card title="Últimos 7 días" icon={BarChart3} className="xl:col-span-2">
          <GraficoSemanal data={resumen.serie} />
        </Card>

        <Card title="Producción de hoy" icon={CalendarDays} bodyClassName="px-5 py-2">
          <ul className="divide-y divide-slate-100">
            <FilaHoy label="Lavados y llenados" value={hoy.lavados} icon={Sparkles} />
            <FilaHoy label="Despachados a ruta" value={hoy.despachados} icon={Truck} />
            <FilaHoy label="Vendidos (entregados)" value={hoy.vendidos} icon={Droplets} />
            <FilaHoy label="Envases nuevos vendidos" value={hoy.envasesNuevos} icon={PackagePlus} />
            <FilaHoy label="Vacíos recibidos" value={hoy.vaciosRecibidos} icon={Archive} />
            <FilaHoy label="Mermas" value={hoy.mermas} icon={Trash2} />
          </ul>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Kardex */}
        <Card
          title="Kardex de movimientos"
          icon={History}
          className="xl:col-span-2"
          bodyClassName="p-0"
          actions={
            <Select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value)} className="max-w-44 py-1.5" aria-label="Filtrar por tipo">
              <option value="">Todos los tipos</option>
              {Object.entries(TIPOS).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
            </Select>
          }
        >
          {movimientos.length === 0 ? (
            <EmptyState icon={History} title="Sin movimientos" text="Registra un ingreso de envases o un conteo físico para empezar." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Fecha</th>
                    <th className="px-3 py-3 font-medium">Movimiento</th>
                    <th className="px-3 py-3 text-center font-medium">Vacíos</th>
                    <th className="px-3 py-3 text-center font-medium">Llenos</th>
                    <th className="px-3 py-3 text-center font-medium">En ruta</th>
                    <th className="px-5 py-3 font-medium">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibles.map((m) => {
                    const t = TIPOS[m.tipo] ?? { label: m.tipo, tone: 'slate' as Tono };
                    const f = new Date(m.fecha);
                    return (
                      <tr key={m.id} className="hover:bg-slate-50">
                        <td className="whitespace-nowrap px-5 py-3">
                          <p className="font-medium text-slate-700">{f.toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })}</p>
                          <p className="text-xs text-slate-400">{f.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}</p>
                        </td>
                        <td className="px-3 py-3"><Badge tone={t.tone}>{t.label}</Badge></td>
                        <td className="px-3 py-3 text-center"><Delta v={m.deltaVacios} /></td>
                        <td className="px-3 py-3 text-center"><Delta v={m.deltaLlenos} /></td>
                        <td className="px-3 py-3 text-center"><Delta v={m.deltaEnRuta} /></td>
                        <td className="px-5 py-3 text-slate-600">
                          {m.pedido && <p className="font-medium text-slate-700">Pedido #{m.pedido.id} · {m.pedido.cliente.nombre}</p>}
                          {m.nota && <p className="text-xs">{m.nota}</p>}
                          {m.responsable && <p className="text-xs text-slate-400">Por: {m.responsable}</p>}
                          {!m.pedido && !m.nota && !m.responsable && <span className="text-slate-300">—</span>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {pie}
        </Card>

        {/* Deuda de envases */}
        <Card title="Clientes con más envases" icon={Users} actions={!esOperario && <Link to="/deudas" className="text-sm font-semibold text-brand-700 hover:underline">Ver todos</Link>}>
          {resumen.deudores.length === 0 ? (
            <EmptyState title="Ningún cliente debe envases" />
          ) : (
            <ul className="space-y-3">
              {resumen.deudores.map((c) => {
                const pct = (c.bidonesPrestados / resumen.deudores[0].bidonesPrestados) * 100;
                return (
                  <li key={c.id}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="truncate font-medium capitalize text-slate-700">{c.nombre}</span>
                      <span className="font-semibold tabular-nums text-slate-900">{c.bidonesPrestados}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100">
                      <div className="h-1.5 rounded-full bg-brand-600" style={{ width: `${pct}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* Formulario de movimiento manual */}
      <Modal
        open={modal !== null}
        onClose={() => setModal(null)}
        title={modal ? FORMULARIOS[modal].titulo : ''}
        subtitle={modal ? FORMULARIOS[modal].subtitulo : ''}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(null)}>Cancelar</Button>
            <Button onClick={guardar} disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</Button>
          </>
        }
      >
        {modal === 'AJUSTE' ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Vacíos contados" hint={`Sistema: ${stock.vacios}`}>
                <Input type="number" min={0} value={form.vacios} onChange={set('vacios')} />
              </Field>
              <Field label="Llenos contados" hint={`Sistema: ${stock.llenos}`}>
                <Input type="number" min={0} value={form.llenos} onChange={set('llenos')} />
              </Field>
            </div>
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
              Se registrará la diferencia entre lo contado y lo que indica el sistema.
            </p>
          </>
        ) : (
          <Field
            label="Cantidad de bidones"
            hint={modal === 'LAVADO' ? `Disponibles para lavar: ${stock.vacios}` : undefined}
          >
            <Input type="number" min={1} autoFocus value={form.cantidad} onChange={set('cantidad')} placeholder="0" />
          </Field>
        )}

        {modal === 'INGRESO_ENVASES' && (
          <Field label="Ingresan como">
            <Select value={form.destino} onChange={set('destino')}>
              <option value="VACIOS">Vacíos (por lavar)</option>
              <option value="LLENOS">Llenos (listos para venta)</option>
            </Select>
          </Field>
        )}

        {modal === 'MERMA' && (
          <Field label="Estado del bidón">
            <Select value={form.estado} onChange={set('estado')}>
              <option value="VACIOS">Vacío</option>
              <option value="LLENOS">Lleno</option>
            </Select>
          </Field>
        )}

        <Field label={modal === 'MERMA' ? 'Motivo (obligatorio)' : 'Nota'}>
          <Input value={form.nota} onChange={set('nota')} placeholder={modal === 'MERMA' ? 'Ej. bidón rajado' : 'Opcional'} />
        </Field>

        {modal === 'LAVADO' && !esOperario && (
          <Field label="¿Quién lavó?" hint="Queda en su historial de producción">
            {operarios.length > 0 ? (
              <Select value={form.empleadoId} onChange={set('empleadoId')}>
                <option value="">Sin asignar</option>
                {operarios.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
              </Select>
            ) : (
              <Input value={form.responsable} onChange={set('responsable')} placeholder="Nombre del operario" />
            )}
          </Field>
        )}
      </Modal>
    </div>
  );
}
