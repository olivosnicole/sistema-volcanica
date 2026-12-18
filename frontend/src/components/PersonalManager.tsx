// Personal: quiénes trabajan, qué rol tienen y qué días trabajaron.
// Operarios y repartidores cobran por día trabajado, así que la asistencia es la base de la planilla.
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { HardHat, Truck, Briefcase, Plus, Edit2, Check, X, IdCard, CalendarCheck2, Users, Lock } from 'lucide-react';
import toast from 'react-hot-toast';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { hoyISO, mesActual, nombreMes, SelectorMes, soles } from '../lib/formato';
import { Avatar, Badge, Button, Card, EmptyState, Field, IconButton, Input, Modal, PageHeader, Segmented, Select, Skeleton, StatCard, type Tono } from './ui';

type Cargo = 'OPERARIO' | 'REPARTIDOR' | 'JEFE_PLANTA';

interface Empleado {
  id: number;
  nombre: string;
  dni: string | null;
  cargo: Cargo;
  pagoDiario: string | number;
  sueldoBase: string | number;
  tarifaPlanta: string | number;
  activo: boolean;
  usuarioId: number | null;
  usuario: { id: number; nombre: string; email: string } | null;
}

interface AsistenciaEmpleado {
  id: number;
  nombre: string;
  cargo: Cargo;
  pagoDiario: number;
  planillaPagada: boolean;
  dias: { fecha: string; trabajo: boolean; marcadoPor: string | null }[];
  actividad: string[]; // días con entregas o lavados a su nombre
}

const CARGOS: Record<Cargo, { label: string; icon: typeof HardHat; tone: Tono }> = {
  REPARTIDOR: { label: 'Repartidor', icon: Truck, tone: 'brand' },
  OPERARIO: { label: 'Operario', icon: HardHat, tone: 'amber' },
  JEFE_PLANTA: { label: 'Jefe de Planta', icon: Briefcase, tone: 'violet' },
};

const vacio = { nombre: '', dni: '', cargo: 'REPARTIDOR' as Cargo, pagoDiario: '40', sueldoBase: '0', tarifaPlanta: '0', usuarioId: '', activo: true };
const textoFecha = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(y, m - 1, d).toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

export default function PersonalManager() {
  const esCeo = useAuth().usuario?.rol === 'CEO';
  const [empleados, setEmpleados] = useState<Empleado[]>([]);
  const [asistencia, setAsistencia] = useState<AsistenciaEmpleado[]>([]);
  const [cargando, setCargando] = useState(true);
  const [mes, setMes] = useState(mesActual());
  const [fecha, setFecha] = useState(hoyISO());
  const [usuarios, setUsuarios] = useState<{ id: number; nombre: string; email: string }[]>([]);

  const [modal, setModal] = useState(false);
  const [editando, setEditando] = useState<Empleado | null>(null);
  const [form, setForm] = useState(vacio);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const [e, a] = await Promise.all([api<Empleado[]>('/empleados'), api<{ empleados: AsistenciaEmpleado[] }>(`/asistencia?mes=${mes}`)]);
      setEmpleados(e);
      setAsistencia(a.empleados);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al cargar el personal');
    } finally {
      setCargando(false);
    }
  }, [mes]);
  useEffect(() => {
    cargar();
  }, [cargar]);
  useEffect(() => {
    if (esCeo) api<{ id: number; nombre: string; email: string }[]>('/usuarios').then(setUsuarios).catch(() => {});
  }, [esCeo]);

  // El día y el mes van juntos: cambiar uno mueve el otro
  const cambiarFecha = (f: string) => {
    if (!f || f > hoyISO()) return;
    setFecha(f);
    setMes(f.slice(0, 7));
  };
  const cambiarMes = (m: string) => {
    setMes(m);
    setFecha(m === mesActual() ? hoyISO() : `${m}-01`);
  };

  const marcar = async (empleadoId: number, dia: string, trabajo: boolean | null) => {
    try {
      await api('/asistencia', { method: 'PUT', body: JSON.stringify({ empleadoId, fecha: dia, trabajo }) });
      await cargar();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo marcar', { duration: 6000 });
    }
  };

  const abrir = (e?: Empleado) => {
    setEditando(e ?? null);
    setForm(
      e
        ? {
            nombre: e.nombre, dni: e.dni ?? '', cargo: e.cargo, pagoDiario: String(Number(e.pagoDiario)), sueldoBase: String(Number(e.sueldoBase)),
            tarifaPlanta: String(Number(e.tarifaPlanta)), usuarioId: e.usuarioId ? String(e.usuarioId) : '', activo: e.activo,
          }
        : vacio
    );
    setModal(true);
  };

  const guardar = async (ev: FormEvent) => {
    ev.preventDefault();
    setGuardando(true);
    try {
      const body = JSON.stringify({ ...form, usuarioId: form.usuarioId ? Number(form.usuarioId) : null });
      await api(editando ? `/empleados/${editando.id}` : '/empleados', { method: editando ? 'PUT' : 'POST', body });
      toast.success(editando ? 'Trabajador actualizado' : 'Trabajador registrado');
      setModal(false);
      cargar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar');
    } finally {
      setGuardando(false);
    }
  };

  const set = (k: keyof typeof vacio) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const datosDe = new Map(asistencia.map((a) => [a.id, a]));
  const marcaDe = (a: AsistenciaEmpleado | undefined, dia: string) => a?.dias.find((d) => d.fecha === dia);
  const activos = empleados.filter((e) => e.activo);
  const trabajaron = activos.filter((e) => marcaDe(datosDe.get(e.id), fecha)?.trabajo);
  const sinMarcar = activos.filter((e) => e.cargo !== 'JEFE_PLANTA' && !marcaDe(datosDe.get(e.id), fecha));
  const aPagarDia = trabajaron.reduce((s, e) => s + Number(e.pagoDiario), 0);

  const [anio, numMes] = mes.split('-').map(Number);
  const dias = Array.from({ length: new Date(anio, numMes, 0).getDate() }, (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`);
  const usuariosLibres = usuarios.filter((u) => !empleados.some((e) => e.usuarioId === u.id && e.id !== editando?.id));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Personal"
        subtitle="Operarios y repartidores, su rol y los días que trabajaron"
        icon={IdCard}
        actions={<Button icon={Plus} onClick={() => abrir()}>Agregar trabajador</Button>}
      />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard label="Trabajadores activos" value={activos.length} icon={Users} tone="brand" hint={`${activos.filter((e) => e.cargo === 'REPARTIDOR').length} repartidores · ${activos.filter((e) => e.cargo === 'OPERARIO').length} operarios`} />
        <StatCard label={fecha === hoyISO() ? 'Trabajaron hoy' : 'Trabajaron ese día'} value={trabajaron.length} icon={CalendarCheck2} tone="green" hint={sinMarcar.length ? `${sinMarcar.length} sin marcar` : 'Asistencia completa'} />
        <StatCard label="Pago del día" value={soles(aPagarDia)} icon={Briefcase} tone="amber" hint="Operarios y repartidores que trabajaron" />
      </div>

      <Card
        title="Asistencia del día"
        icon={CalendarCheck2}
        bodyClassName="p-0"
        actions={
          <div className="flex items-center gap-2">
            <span className="hidden whitespace-nowrap text-sm text-slate-500 md:inline">{textoFecha(fecha)}</span>
            <Input type="date" value={fecha} max={hoyISO()} onChange={(e) => cambiarFecha(e.target.value)} className="max-w-40 py-1.5" aria-label="Día de asistencia" />
          </div>
        }
      >
        {cargando ? (
          <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</div>
        ) : empleados.length === 0 ? (
          <EmptyState icon={Users} title="Sin trabajadores" text="Agrega a tus operarios y repartidores para marcar su asistencia." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {empleados.map((e) => {
              const C = CARGOS[e.cargo];
              const a = datosDe.get(e.id);
              const m = marcaDe(a, fecha);
              const nDias = a?.dias.filter((d) => d.trabajo).length ?? 0;
              const puedeEditar = esCeo || e.cargo !== 'JEFE_PLANTA';
              return (
                <li key={e.id} className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3 ${e.activo ? '' : 'opacity-60'}`}>
                  <Avatar nombre={e.nombre} tone={C.tone} />
                  <div className="min-w-40 flex-1">
                    <p className="font-semibold text-slate-800">{e.nombre}{!e.activo && <span className="font-normal text-slate-500"> · Ya no trabaja</span>}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <Badge tone={C.tone}>{C.label}</Badge>
                      {e.cargo !== 'JEFE_PLANTA' && <span>{soles(Number(e.pagoDiario))} por día</span>}
                    </p>
                  </div>
                  <div className="w-36 text-sm">
                    <p className="font-semibold tabular-nums text-slate-800">{nDias} {nDias === 1 ? 'día' : 'días'}</p>
                    <p className="text-xs text-slate-500">{e.cargo === 'JEFE_PLANTA' ? 'Cobra por mes' : `${soles(nDias * Number(e.pagoDiario))} en ${nombreMes(mes).split(' ')[0].toLowerCase()}`}</p>
                  </div>
                  <div className="flex items-center justify-end gap-2 sm:w-64">
                    {a?.planillaPagada ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-slate-500"><Lock size={13} /> Mes ya pagado</span>
                    ) : e.activo ? (
                      <div className="flex gap-1.5" role="group" aria-label={`Asistencia de ${e.nombre}`}>
                        <button
                          type="button"
                          aria-pressed={m?.trabajo === true}
                          onClick={() => marcar(e.id, fecha, m?.trabajo === true ? null : true)}
                          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm font-medium transition-colors ${m?.trabajo === true ? 'border-emerald-600 bg-emerald-600 text-white' : 'border-slate-200 text-slate-600 hover:border-emerald-400'}`}
                        >
                          <Check size={14} /> Trabajó
                        </button>
                        <button
                          type="button"
                          aria-pressed={m?.trabajo === false}
                          onClick={() => marcar(e.id, fecha, m?.trabajo === false ? null : false)}
                          className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-sm font-medium transition-colors ${m?.trabajo === false ? 'border-red-600 bg-red-600 text-white' : 'border-slate-200 text-slate-600 hover:border-red-300'}`}
                        >
                          <X size={14} /> No trabajó
                        </button>
                      </div>
                    ) : null}
                    {puedeEditar ? <IconButton icon={Edit2} label={`Editar a ${e.nombre}`} tone="brand" onClick={() => abrir(e)} /> : <span className="w-8" />}
                  </div>
                  {!m && a?.actividad.includes(fecha) && !a.planillaPagada && (
                    <p className="w-full rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-800">Hay {e.cargo === 'REPARTIDOR' ? 'entregas' : 'lavados'} a su nombre ese día, pero su asistencia está sin marcar.</p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <Card title="Historial del mes" icon={CalendarCheck2} bodyClassName="p-0" actions={<SelectorMes mes={mes} onChange={cambiarMes} />}>
        {asistencia.length === 0 ? (
          <EmptyState icon={CalendarCheck2} title="Sin trabajadores en este mes" />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="sticky left-0 z-[1] bg-slate-50 px-5 py-2.5 text-left font-medium">Trabajador</th>
                    {dias.map((d) => (
                      <th key={d} className={`px-px py-2.5 text-center font-medium tabular-nums ${d === fecha ? 'text-brand-700' : ''}`}>{Number(d.slice(8))}</th>
                    ))}
                    <th className="px-4 py-2.5 text-right font-medium">Días</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {asistencia.map((a) => (
                    <tr key={a.id}>
                      <th scope="row" className="sticky left-0 z-[1] whitespace-nowrap bg-white px-5 py-2 text-left font-medium text-slate-800">{a.nombre}</th>
                      {dias.map((d) => {
                        const m = marcaDe(a, d);
                        const conActividad = !m && a.actividad.includes(d);
                        const texto = m ? (m.trabajo ? 'Trabajó' : 'No trabajó') : conActividad ? 'Sin marcar, pero tuvo actividad' : 'Sin marcar';
                        return (
                          <td key={d} className="px-px py-2 text-center">
                            <button
                              type="button"
                              disabled={d > hoyISO()}
                              onClick={() => setFecha(d)}
                              title={`${textoFecha(d)}: ${texto}${m?.marcadoPor ? ` (marcó ${m.marcadoPor})` : ''}`}
                              aria-label={`${a.nombre}, ${textoFecha(d)}: ${texto}`}
                              className={`mx-auto flex h-6 w-6 items-center justify-center rounded-md disabled:opacity-30 ${
                                m ? (m.trabajo ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700') : conActividad ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-400'
                              } ${d === fecha ? 'ring-2 ring-brand-500' : ''}`}
                            >
                              {m ? (m.trabajo ? <Check size={13} /> : <X size={13} />) : conActividad ? '?' : ''}
                            </button>
                          </td>
                        );
                      })}
                      <td className="px-4 py-2 text-right font-semibold tabular-nums text-slate-900">{a.dias.filter((d) => d.trabajo).length}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-1 border-t border-slate-100 px-5 py-3 text-xs text-slate-600">
              <span className="flex items-center gap-1.5"><Check size={13} className="text-emerald-700" /> Trabajó</span>
              <span className="flex items-center gap-1.5"><X size={13} className="text-red-700" /> No trabajó</span>
              <span className="flex items-center gap-1.5"><span className="font-semibold text-amber-800">?</span> Sin marcar, pero tuvo entregas o lavados</span>
              <span>Toca un día para marcarlo en la lista de arriba.</span>
            </div>
          </>
        )}
      </Card>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        title={editando ? 'Editar trabajador' : 'Agregar trabajador'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal(false)}>Cancelar</Button>
            <Button type="submit" form="form-personal" disabled={guardando || !form.nombre.trim()}>{guardando ? 'Guardando…' : 'Guardar'}</Button>
          </>
        }
      >
        <form id="form-personal" onSubmit={guardar} className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div className="col-span-2"><Field label="Nombre completo"><Input autoFocus value={form.nombre} onChange={set('nombre')} /></Field></div>
            <Field label="DNI"><Input value={form.dni} onChange={set('dni')} maxLength={8} placeholder="Opcional" /></Field>
          </div>
          <div>
            <span className="mb-1.5 block text-sm font-medium text-slate-700">Rol</span>
            <Segmented<Cargo>
              full
              value={form.cargo}
              onChange={(cargo) => setForm((f) => ({ ...f, cargo, pagoDiario: cargo !== 'JEFE_PLANTA' && !Number(f.pagoDiario) ? '40' : f.pagoDiario }))}
              options={(Object.keys(CARGOS) as Cargo[]).filter((c) => esCeo || c !== 'JEFE_PLANTA').map((c) => ({ value: c, label: CARGOS[c].label }))}
            />
          </div>
          {form.cargo !== 'JEFE_PLANTA' ? (
            <Field label="Pago por día trabajado (S/)" hint={esCeo ? 'Solo se pagan los días marcados como trabajados' : 'Solo el CEO puede cambiar el pago'}>
              <Input type="number" min="0" step="0.50" value={form.pagoDiario} onChange={set('pagoDiario')} disabled={!esCeo} className="disabled:bg-slate-50 disabled:text-slate-500" />
            </Field>
          ) : (
            <div className="grid grid-cols-2 gap-4">
              <Field label="Sueldo básico mensual (S/)"><Input type="number" min="0" step="0.01" value={form.sueldoBase} onChange={set('sueldoBase')} /></Field>
              <Field label="Por bidón lavado en planta (S/)" hint="Comisión; 0 si no aplica"><Input type="number" min="0" step="0.01" value={form.tarifaPlanta} onChange={set('tarifaPlanta')} /></Field>
            </div>
          )}
          {esCeo && (
            <Field label="Usuario del sistema" hint="Si entra al sistema, lo que registre se le atribuye solo">
              <Select value={form.usuarioId} onChange={set('usuarioId')}>
                <option value="">Sin acceso al sistema</option>
                {usuariosLibres.map((u) => <option key={u.id} value={u.id}>{u.nombre} ({u.email})</option>)}
              </Select>
            </Field>
          )}
          {editando && (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" className="accent-brand-700" checked={form.activo} onChange={(e) => setForm({ ...form, activo: e.target.checked })} />
              Sigue trabajando (si lo desmarcas, su historial se conserva)
            </label>
          )}
        </form>
      </Modal>
    </div>
  );
}
