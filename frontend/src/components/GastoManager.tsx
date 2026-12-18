import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  TrendingDown,
  Plus,
  Edit2,
  Trash2,
  Repeat,
  CopyPlus,
  Fuel,
  Zap,
  Wrench,
  Home,
  Package,
  Landmark,
  FlaskConical,
  CircleEllipsis,
  type LucideIcon,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../lib/api';
import { soles, mesActual, hoyISO, SelectorMes, nombreMes } from '../lib/formato';
import {
  PageHeader, Card, StatCard, Badge, Button, IconButton, Modal, ConfirmDialog, Field, Input, Select, SearchInput, EmptyState, Skeleton,
} from './ui';
import { usePaginas } from './ui/Paginacion';

interface Gasto {
  id: number;
  fecha: string;
  categoria: string;
  descripcion: string;
  monto: string | number;
  metodoPago: string;
  comprobante: string | null;
  recurrente: boolean;
  usuario: { nombre: string } | null;
  empleadoId: number | null;
  empleado: { id: number; nombre: string } | null;
}

interface Respuesta {
  mes: string;
  gastos: Gasto[];
  total: number;
  totalFijos: number;
  totalAnterior: number;
  fijosMesAnterior: number;
  porCategoria: Record<string, number>;
  gasolina: { empleadoId: number | null; nombre: string; monto: number; registros: number }[];
}

export const CATEGORIAS: Record<string, { label: string; icon: LucideIcon }> = {
  INSUMOS: { label: 'Insumos', icon: FlaskConical },
  SERVICIOS: { label: 'Servicios (luz, agua)', icon: Zap },
  COMBUSTIBLE: { label: 'Gasolina / combustible', icon: Fuel },
  MANTENIMIENTO: { label: 'Mantenimiento', icon: Wrench },
  ALQUILER: { label: 'Alquiler', icon: Home },
  ENVASES: { label: 'Compra de envases', icon: Package },
  IMPUESTOS: { label: 'Impuestos', icon: Landmark },
  OTROS: { label: 'Otros', icon: CircleEllipsis },
};

const formVacio = () => ({
  fecha: hoyISO(),
  categoria: 'INSUMOS',
  descripcion: '',
  monto: '',
  metodoPago: 'Efectivo',
  comprobante: '',
  recurrente: false,
  empleadoId: '',
});

const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' });
const isoDe = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function GastoManager() {
  const [mes, setMes] = useState(mesActual());
  const [datos, setDatos] = useState<Respuesta | null>(null);
  const [cargando, setCargando] = useState(true);
  const [q, setQ] = useState('');
  const [categoria, setCategoria] = useState('');

  const [modal, setModal] = useState(false);
  const [editando, setEditando] = useState<Gasto | null>(null);
  const [form, setForm] = useState(formVacio());
  const [guardando, setGuardando] = useState(false);
  const [repartidores, setRepartidores] = useState<{ id: number; nombre: string; cargo: string }[]>([]);
  useEffect(() => {
    api<{ id: number; nombre: string; cargo: string }[]>('/empleados?activos=1')
      .then((e) => setRepartidores(e.filter((x) => x.cargo === 'REPARTIDOR')))
      .catch(() => {});
  }, []);
  const [aEliminar, setAEliminar] = useState<Gasto | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      setDatos(await api<Respuesta>(`/gastos?mes=${mes}`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error al cargar gastos');
    } finally {
      setCargando(false);
    }
  }, [mes]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const abrir = (g?: Gasto) => {
    setEditando(g ?? null);
    if (g) {
      setForm({
        fecha: isoDe(g.fecha),
        categoria: g.categoria,
        descripcion: g.descripcion,
        monto: String(Number(g.monto)),
        metodoPago: g.metodoPago,
        comprobante: g.comprobante ?? '',
        recurrente: g.recurrente,
        empleadoId: g.empleadoId ? String(g.empleadoId) : '',
      });
    } else {
      // Si se está viendo un mes pasado, el gasto nuevo se propone en ese mes
      setForm({ ...formVacio(), fecha: mes === mesActual() ? hoyISO() : `${mes}-01` });
    }
    setModal(true);
  };

  const guardar = async (e: FormEvent) => {
    e.preventDefault();
    if (form.categoria === 'COMBUSTIBLE' && !form.empleadoId) return toast.error('Elige qué repartidor usó la gasolina');
    setGuardando(true);
    try {
      const body = JSON.stringify({ ...form, monto: Number(form.monto), empleadoId: form.empleadoId ? Number(form.empleadoId) : null });
      if (editando) await api(`/gastos/${editando.id}`, { method: 'PUT', body });
      else await api('/gastos', { method: 'POST', body });
      toast.success(editando ? 'Gasto actualizado' : 'Gasto registrado');
      setModal(false);
      cargar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar');
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async () => {
    if (!aEliminar) return;
    try {
      await api(`/gastos/${aEliminar.id}`, { method: 'DELETE' });
      toast.success('Gasto eliminado');
      cargar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo eliminar');
    } finally {
      setAEliminar(null);
    }
  };

  const copiarFijos = async () => {
    try {
      const r = await api<{ copiados: number }>('/gastos/copiar-fijos', { method: 'POST', body: JSON.stringify({ mes }) });
      toast.success(r.copiados ? `Se copiaron ${r.copiados} gastos fijos` : 'Los gastos fijos ya estaban registrados');
      cargar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo copiar');
    }
  };

  const gastos = (datos?.gastos ?? []).filter(
    (g) => (!categoria || g.categoria === categoria) && (!q.trim() || g.descripcion.toLowerCase().includes(q.trim().toLowerCase()))
  );
  const { visibles, pie } = usePaginas(gastos, `${mes}|${categoria}|${q}`);
  const categoriasOrdenadas = Object.entries(datos?.porCategoria ?? {}).sort((a, b) => b[1] - a[1]);
  const maxCat = categoriasOrdenadas[0]?.[1] ?? 0;
  const variacion = datos && datos.totalAnterior > 0 ? ((datos.total - datos.totalAnterior) / datos.totalAnterior) * 100 : null;
  const faltanFijos = datos && datos.fijosMesAnterior > 0 && !datos.gastos.some((g) => g.recurrente);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Gastos del mes"
        subtitle="Egresos del negocio por categoría"
        icon={TrendingDown}
        actions={
          <>
            <SelectorMes mes={mes} onChange={setMes} />
            <Button icon={Plus} onClick={() => abrir()}>Registrar gasto</Button>
          </>
        }
      />

      {faltanFijos && (
        <div className="flex flex-col gap-3 rounded-xl border border-brand-100 bg-brand-50/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2 text-sm text-brand-800">
            <Repeat size={16} /> {nombreMes(mes)} aún no tiene los {datos!.fijosMesAnterior} gastos fijos del mes anterior (alquiler, luz…).
          </p>
          <Button variant="secondary" icon={CopyPlus} onClick={copiarFijos} className="shrink-0">Copiar gastos fijos</Button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          label="Total del mes"
          value={cargando && !datos ? '…' : soles(datos?.total ?? 0)}
          icon={TrendingDown}
          tone="red"
          hint={
            variacion === null ? 'Sin datos del mes anterior' : (
              <span className={variacion > 0 ? 'text-red-600' : 'text-emerald-600'}>
                {variacion > 0 ? '▲' : '▼'} {Math.abs(variacion).toFixed(0)}% vs mes anterior ({soles(datos!.totalAnterior)})
              </span>
            )
          }
        />
        <StatCard label="Gastos fijos" value={soles(datos?.totalFijos ?? 0)} icon={Repeat} tone="violet" hint="Se repiten cada mes" />
        <StatCard
          label="Gastos variables"
          value={soles((datos?.total ?? 0) - (datos?.totalFijos ?? 0))}
          icon={Fuel}
          tone="amber"
          hint={`${datos?.gastos.length ?? 0} registros en el mes`}
        />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        {/* Por categoría y gasolina por repartidor */}
        <div className="space-y-6 xl:order-2">
        <Card title="Por categoría">
          {categoriasOrdenadas.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">Sin gastos en el mes</p>
          ) : (
            <ul className="space-y-3.5">
              {categoriasOrdenadas.map(([cat, monto]) => {
                const C = CATEGORIAS[cat] ?? CATEGORIAS.OTROS;
                const activo = categoria === cat;
                return (
                  <li key={cat}>
                    <button
                      type="button"
                      onClick={() => setCategoria(activo ? '' : cat)}
                      className={`w-full rounded-lg p-1.5 text-left transition-colors hover:bg-slate-50 ${activo ? 'bg-brand-50/70 ring-1 ring-brand-200' : ''}`}
                      aria-pressed={activo}
                    >
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="flex items-center gap-2 text-slate-700"><C.icon size={15} className="text-slate-400" /> {C.label}</span>
                        <span className="tabular-nums">
                          <span className="font-semibold text-slate-900">{soles(monto)}</span>
                          <span className="ml-2 inline-block w-9 text-right text-xs text-slate-500">{Math.round((monto / (datos?.total || 1)) * 100)}%</span>
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-slate-100">
                        <div className="h-1.5 rounded-full bg-[#0e9f9a]" style={{ width: `${(monto / maxCat) * 100}%` }} />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <Card title="Gasolina por repartidor" icon={Fuel}>
          {!datos?.gasolina.length ? (
            <p className="py-2 text-sm text-slate-500">Sin gastos de gasolina en el mes.</p>
          ) : (
            <ul className="space-y-3 text-sm">
              {datos.gasolina.map((g) => (
                <li key={g.empleadoId ?? 'sin'} className="flex items-center justify-between gap-3">
                  <span className={g.empleadoId ? 'text-slate-700' : 'text-amber-800'}>
                    {g.nombre} <span className="text-xs text-slate-500">· {g.registros} {g.registros === 1 ? 'carga' : 'cargas'}</span>
                  </span>
                  <span className="font-semibold tabular-nums text-slate-900">{soles(g.monto)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        </div>

        {/* Lista */}
        <Card bodyClassName="p-0" className="xl:order-1 xl:col-span-2">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center">
            <div className="w-full sm:max-w-xs">
              <SearchInput placeholder="Buscar gasto…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <Select value={categoria} onChange={(e) => setCategoria(e.target.value)} className="sm:max-w-56" aria-label="Categoría">
              <option value="">Todas las categorías</option>
              {Object.entries(CATEGORIAS).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
            </Select>
          </div>
          {cargando && !datos ? (
            <div className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-11" />)}</div>
          ) : gastos.length === 0 ? (
            <EmptyState icon={TrendingDown} title="Sin gastos" text={datos?.gastos.length ? 'Ningún gasto coincide con el filtro.' : 'Registra el primer gasto del mes.'} />
          ) : (
            <div className="max-h-[560px] overflow-y-auto">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Fecha</th>
                    <th className="px-3 py-3 font-medium">Detalle</th>
                    <th className="px-3 py-3 font-medium">Categoría</th>
                    <th className="px-3 py-3 text-right font-medium">Monto</th>
                    <th className="w-20 px-3 py-3" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visibles.map((g) => {
                    const C = CATEGORIAS[g.categoria] ?? CATEGORIAS.OTROS;
                    return (
                      <tr key={g.id} className="group hover:bg-slate-50">
                        <td className="whitespace-nowrap px-5 py-3 text-slate-600">{fechaCorta(g.fecha)}</td>
                        <td className="px-3 py-3">
                          <p className="flex items-center gap-1.5 font-medium text-slate-800">
                            {g.descripcion}
                            {g.recurrente && <span title="Gasto fijo mensual"><Repeat size={12} className="text-violet-500" /></span>}
                          </p>
                          <p className="text-xs text-slate-500">
                            {g.empleado && <span className="font-medium text-slate-700">{g.empleado.nombre} · </span>}
                            {g.metodoPago}
                            {g.comprobante && ` · ${g.comprobante}`}
                            {g.usuario && ` · ${g.usuario.nombre}`}
                          </p>
                        </td>
                        <td className="px-3 py-3"><Badge tone="slate">{C.label}</Badge></td>
                        <td className="whitespace-nowrap px-3 py-3 text-right font-semibold tabular-nums text-slate-900">{soles(Number(g.monto))}</td>
                        <td className="px-3 py-3">
                          <div className="flex justify-end gap-0.5 opacity-60 group-hover:opacity-100">
                            <IconButton icon={Edit2} label="Editar gasto" tone="brand" onClick={() => abrir(g)} />
                            <IconButton icon={Trash2} label="Eliminar gasto" tone="red" onClick={() => setAEliminar(g)} />
                          </div>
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
      </div>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={editando ? 'Editar gasto' : 'Registrar gasto'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(false)}>Cancelar</Button>
            <Button type="submit" form="form-gasto" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</Button>
          </>
        }
      >
        <form id="form-gasto" onSubmit={guardar} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Fecha">
              <Input type="date" value={form.fecha} max={hoyISO()} onChange={(e) => setForm({ ...form, fecha: e.target.value })} />
            </Field>
            <Field label="Monto (S/)">
              <Input type="number" min="0.01" step="0.01" autoFocus value={form.monto} onChange={(e) => setForm({ ...form, monto: e.target.value })} placeholder="0.00" />
            </Field>
          </div>
          <Field label="Categoría">
            <Select value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })}>
              {Object.entries(CATEGORIAS).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
            </Select>
          </Field>
          {form.categoria === 'COMBUSTIBLE' && (
            <Field label="¿Qué repartidor la usó?" hint={repartidores.length ? undefined : 'Primero agrega repartidores en Personal'}>
              <Select value={form.empleadoId} onChange={(e) => setForm({ ...form, empleadoId: e.target.value })} required>
                <option value="">Elegir repartidor…</option>
                {editando?.empleado && !repartidores.some((r) => r.id === editando.empleado!.id) && <option value={editando.empleado.id}>{editando.empleado.nombre}</option>}
                {repartidores.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}
              </Select>
            </Field>
          )}
          <Field label="Descripción">
            <Input value={form.descripcion} onChange={(e) => setForm({ ...form, descripcion: e.target.value })} placeholder="Ej. Compra de tapas" />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Pagado con">
              <Select value={form.metodoPago} onChange={(e) => setForm({ ...form, metodoPago: e.target.value })}>
                <option>Efectivo</option>
                <option>Transferencia</option>
                <option>Yape</option>
                <option>Tarjeta</option>
              </Select>
            </Field>
            <Field label="N° comprobante">
              <Input value={form.comprobante} onChange={(e) => setForm({ ...form, comprobante: e.target.value })} placeholder="Opcional" />
            </Field>
          </div>
          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3 hover:bg-slate-50">
            <input type="checkbox" className="mt-0.5 accent-brand-700" checked={form.recurrente} onChange={(e) => setForm({ ...form, recurrente: e.target.checked })} />
            <span>
              <span className="block text-sm font-medium text-slate-800">Gasto fijo mensual</span>
              <span className="text-xs text-slate-500">Alquiler, luz, internet… Se podrá copiar al mes siguiente con un clic.</span>
            </span>
          </label>
        </form>
      </Modal>

      <ConfirmDialog
        open={aEliminar !== null}
        title="Eliminar gasto"
        message={`Se eliminará "${aEliminar?.descripcion}" por ${soles(Number(aEliminar?.monto ?? 0))}. Quedará registrado en la bitácora.`}
        confirmLabel="Eliminar"
        danger
        onConfirm={eliminar}
        onCancel={() => setAEliminar(null)}
      />
    </div>
  );
}
