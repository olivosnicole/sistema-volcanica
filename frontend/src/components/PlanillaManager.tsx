import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Wallet, Users, Plus, Edit2, CheckCircle2, Undo2, AlertTriangle, Sparkles, Truck, HardHat, Briefcase, Info, FileText } from 'lucide-react';
import { abrirReporte } from '../lib/reportes';
import toast from 'react-hot-toast';
import { api } from '../lib/api';
import { soles, mesActual, SelectorMes, nombreMes } from '../lib/formato';
import {
  PageHeader, Card, StatCard, Badge, Button, IconButton, Modal, ConfirmDialog, Field, Input, Select, Segmented, Avatar, EmptyState, Skeleton, type Tono,
} from './ui';

type Cargo = 'OPERARIO' | 'REPARTIDOR' | 'JEFE_PLANTA';

interface Empleado {
  id: number;
  nombre: string;
  dni: string | null;
  cargo: Cargo;
  sueldoBase: string | number;
  tarifaLavado: string | number;
  tarifaEntrega: string | number;
  tarifaPlanta: string | number;
  activo: boolean;
  usuarioId: number | null;
  usuario: { id: number; nombre: string; email: string } | null;
}

interface Linea {
  empleadoId: number;
  nombre: string;
  cargo: Cargo;
  lavados: number;
  entregas: number;
  lavadosPlanta: number;
  tarifas: { sueldoBase: number; tarifaLavado: number; tarifaEntrega: number; tarifaPlanta: number };
  montoBase: number;
  montoProduccion: number;
  bonos: number;
  descuentos: number;
  total: number;
  pagado: boolean;
  pagadoEn: string | null;
  nota: string | null;
}

interface Planilla {
  mes: string;
  lineas: Linea[];
  total: number;
  totalPagado: number;
  produccion: { lavadosPlanta: number };
  sinAsignar: { lavados: number; entregas: number };
}

const CARGOS: Record<Cargo, { label: string; icon: typeof HardHat; tone: Tono }> = {
  JEFE_PLANTA: { label: 'Jefe de Planta', icon: Briefcase, tone: 'violet' },
  OPERARIO: { label: 'Operario', icon: HardHat, tone: 'amber' },
  REPARTIDOR: { label: 'Repartidor', icon: Truck, tone: 'brand' },
};

// Texto que explica de dónde sale el pago por producción
function detalleProduccion(l: Linea) {
  const partes: string[] = [];
  if (l.tarifas.tarifaLavado > 0) partes.push(`${l.lavados} lavados × ${soles(l.tarifas.tarifaLavado)}`);
  if (l.tarifas.tarifaEntrega > 0) partes.push(`${l.entregas} entregados × ${soles(l.tarifas.tarifaEntrega)}`);
  if (l.tarifas.tarifaPlanta > 0) partes.push(`${l.lavadosPlanta} de planta × ${soles(l.tarifas.tarifaPlanta)}`);
  return partes.join(' + ') || 'Sin tarifa por producción';
}

const empVacio = { nombre: '', dni: '', cargo: 'OPERARIO' as Cargo, sueldoBase: '0', tarifaLavado: '0', tarifaEntrega: '0', tarifaPlanta: '0', usuarioId: '', activo: true };
const TARIFAS_SUGERIDAS: Record<Cargo, Partial<typeof empVacio>> = {
  OPERARIO: { tarifaLavado: '0.60', tarifaEntrega: '0', tarifaPlanta: '0' },
  REPARTIDOR: { tarifaLavado: '0', tarifaEntrega: '1.00', tarifaPlanta: '0' },
  JEFE_PLANTA: { tarifaLavado: '0', tarifaEntrega: '0', tarifaPlanta: '0.20' },
};

export default function PlanillaManager() {
  const [vista, setVista] = useState<'planilla' | 'empleados'>('planilla');
  const [mes, setMes] = useState(mesActual());
  const [planilla, setPlanilla] = useState<Planilla | null>(null);
  const [empleados, setEmpleados] = useState<Empleado[]>([]);
  const [usuarios, setUsuarios] = useState<{ id: number; nombre: string; email: string }[]>([]);
  const [cargando, setCargando] = useState(true);

  // Pago
  const [aPagar, setAPagar] = useState<Linea | null>(null);
  const [ajuste, setAjuste] = useState({ bonos: '', descuentos: '', nota: '' });
  const [pagando, setPagando] = useState(false);
  const [aAnular, setAAnular] = useState<Linea | null>(null);

  // Empleado
  const [modalEmp, setModalEmp] = useState(false);
  const [editando, setEditando] = useState<Empleado | null>(null);
  const [formEmp, setFormEmp] = useState(empVacio);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      const [p, e] = await Promise.all([api<Planilla>(`/planilla?mes=${mes}`), api<Empleado[]>('/empleados')]);
      setPlanilla(p);
      setEmpleados(e);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al cargar la planilla');
    } finally {
      setCargando(false);
    }
  }, [mes]);

  useEffect(() => {
    cargar();
  }, [cargar]);
  useEffect(() => {
    api<{ id: number; nombre: string; email: string }[]>('/usuarios').then(setUsuarios).catch(() => {});
  }, []);

  // ---------- Pago ----------
  const totalConAjuste = aPagar ? aPagar.montoBase + aPagar.montoProduccion + Number(ajuste.bonos || 0) - Number(ajuste.descuentos || 0) : 0;

  const pagar = async (e: FormEvent) => {
    e.preventDefault();
    if (!aPagar) return;
    setPagando(true);
    try {
      await api('/planilla/pagar', {
        method: 'POST',
        body: JSON.stringify({ mes, empleadoId: aPagar.empleadoId, bonos: Number(ajuste.bonos || 0), descuentos: Number(ajuste.descuentos || 0), nota: ajuste.nota }),
      });
      toast.success(`Pago de ${aPagar.nombre} registrado`);
      setAPagar(null);
      cargar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo registrar el pago');
    } finally {
      setPagando(false);
    }
  };

  const anular = async () => {
    if (!aAnular) return;
    try {
      await api(`/planilla/${aAnular.empleadoId}?mes=${mes}`, { method: 'DELETE' });
      toast.success('Pago anulado; se volvió a calcular');
      cargar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo anular');
    } finally {
      setAAnular(null);
    }
  };

  // ---------- Empleados ----------
  const abrirEmp = (e?: Empleado) => {
    setEditando(e ?? null);
    setFormEmp(
      e
        ? {
            nombre: e.nombre, dni: e.dni ?? '', cargo: e.cargo,
            sueldoBase: String(Number(e.sueldoBase)), tarifaLavado: String(Number(e.tarifaLavado)),
            tarifaEntrega: String(Number(e.tarifaEntrega)), tarifaPlanta: String(Number(e.tarifaPlanta)),
            usuarioId: e.usuarioId ? String(e.usuarioId) : '', activo: e.activo,
          }
        : { ...empVacio, ...TARIFAS_SUGERIDAS.OPERARIO }
    );
    setModalEmp(true);
  };

  const guardarEmp = async (ev: FormEvent) => {
    ev.preventDefault();
    setGuardando(true);
    try {
      const body = JSON.stringify({ ...formEmp, usuarioId: formEmp.usuarioId ? Number(formEmp.usuarioId) : null });
      if (editando) await api(`/empleados/${editando.id}`, { method: 'PUT', body });
      else await api('/empleados', { method: 'POST', body });
      toast.success(editando ? 'Empleado actualizado' : 'Empleado registrado');
      setModalEmp(false);
      cargar();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo guardar');
    } finally {
      setGuardando(false);
    }
  };

  const setE = (k: keyof typeof empVacio) => (e: { target: { value: string } }) => setFormEmp((f) => ({ ...f, [k]: e.target.value }));
  const lineas = planilla?.lineas ?? [];
  const pendiente = (planilla?.total ?? 0) - (planilla?.totalPagado ?? 0);
  const usuariosLibres = usuarios.filter((u) => !empleados.some((e) => e.usuarioId === u.id && e.id !== editando?.id));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Planilla"
        subtitle="Pago a empleados por producción y sueldo básico"
        icon={Wallet}
        actions={
          <>
            <Segmented
              value={vista}
              onChange={setVista}
              options={[
                { value: 'planilla', label: <><Wallet size={14} /> Planilla</> },
                { value: 'empleados', label: <><Users size={14} /> Empleados</> },
              ]}
            />
            {vista === 'planilla' ? (
              <>
                <SelectorMes mes={mes} onChange={setMes} />
                <Button variant="secondary" icon={FileText} onClick={() => abrirReporte('planilla', 'pdf', { mes }).catch((e) => toast.error(e.message))}>Ver PDF</Button>
              </>
            ) : (
              <Button icon={Plus} onClick={() => abrirEmp()}>Nuevo empleado</Button>
            )}
          </>
        }
      />

      {vista === 'planilla' ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard label={`Planilla de ${nombreMes(mes).split(' ')[0].toLowerCase()}`} value={soles(planilla?.total ?? 0)} icon={Wallet} tone="brand" hint={`${lineas.length} empleados`} />
            <StatCard label="Ya pagado" value={soles(planilla?.totalPagado ?? 0)} icon={CheckCircle2} tone="green" hint={`${lineas.filter((l) => l.pagado).length} de ${lineas.length} empleados`} />
            <StatCard label="Por pagar" value={soles(pendiente)} icon={AlertTriangle} tone={pendiente > 0 ? 'amber' : 'slate'} hint={`Producción de planta: ${planilla?.produccion.lavadosPlanta ?? 0} bidones lavados`} />
          </div>

          {planilla && (planilla.sinAsignar.lavados > 0 || planilla.sinAsignar.entregas > 0) && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              <Info size={16} className="mt-0.5 shrink-0" />
              <p>
                Hay producción sin empleado asignado este mes
                {planilla.sinAsignar.lavados > 0 && <> · <b>{planilla.sinAsignar.lavados}</b> bidones lavados</>}
                {planilla.sinAsignar.entregas > 0 && <> · <b>{planilla.sinAsignar.entregas}</b> bidones entregados</>}. No se paga a nadie por ella:
                elige el repartidor en Pedidos y quién lavó en Control de Bidones.
              </p>
            </div>
          )}

          <Card bodyClassName="p-0">
            {cargando && !planilla ? (
              <div className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}</div>
            ) : lineas.length === 0 ? (
              <EmptyState icon={Users} title="Sin empleados" text="Registra a tus empleados en la pestaña Empleados." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3 font-medium">Empleado</th>
                      <th className="px-3 py-3 font-medium">Producción del mes</th>
                      <th className="px-3 py-3 text-right font-medium">Básico</th>
                      <th className="px-3 py-3 text-right font-medium">Por producción</th>
                      <th className="px-3 py-3 text-right font-medium">Ajustes</th>
                      <th className="px-3 py-3 text-right font-medium">Total</th>
                      <th className="px-5 py-3 text-right font-medium">Estado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {lineas.map((l) => {
                      const C = CARGOS[l.cargo];
                      const ajusteNeto = l.bonos - l.descuentos;
                      return (
                        <tr key={l.empleadoId} className="hover:bg-slate-50">
                          <td className="px-5 py-3">
                            <div className="flex items-center gap-3">
                              <Avatar nombre={l.nombre} tone={C.tone} />
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-slate-800">{l.nombre}</p>
                                <p className="text-xs text-slate-500">{C.label}</p>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <p className="font-medium tabular-nums text-slate-700">
                              {l.cargo === 'REPARTIDOR' ? `${l.entregas} entregados` : l.cargo === 'JEFE_PLANTA' ? `${l.lavadosPlanta} de planta` : `${l.lavados} lavados`}
                            </p>
                            <p className="text-xs text-slate-500">{detalleProduccion(l)}</p>
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-slate-600">{soles(l.montoBase)}</td>
                          <td className="px-3 py-3 text-right tabular-nums text-slate-600">{soles(l.montoProduccion)}</td>
                          <td className={`px-3 py-3 text-right tabular-nums ${ajusteNeto > 0 ? 'text-emerald-600' : ajusteNeto < 0 ? 'text-red-600' : 'text-slate-400'}`}>
                            {ajusteNeto === 0 ? '—' : `${ajusteNeto > 0 ? '+' : '−'} ${soles(Math.abs(ajusteNeto))}`}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-right font-bold tabular-nums text-slate-900">{soles(l.total)}</td>
                          <td className="px-5 py-3">
                            <div className="flex items-center justify-end gap-1">
                              {l.pagado ? (
                                <>
                                  <span title={l.nota ?? undefined}><Badge tone="green">Pagado {new Date(l.pagadoEn!).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })}</Badge></span>
                                  <IconButton icon={Undo2} label="Anular pago" tone="red" onClick={() => setAAnular(l)} />
                                </>
                              ) : (
                                <Button
                                  className="px-3 py-1.5 text-xs"
                                  onClick={() => {
                                    setAjuste({ bonos: '', descuentos: '', nota: '' });
                                    setAPagar(l);
                                  }}
                                >
                                  Registrar pago
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-semibold">
                    <tr>
                      <td className="px-5 py-3 text-slate-700" colSpan={2}>Total planilla</td>
                      <td className="px-3 py-3 text-right tabular-nums">{soles(lineas.reduce((s, l) => s + l.montoBase, 0))}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{soles(lineas.reduce((s, l) => s + l.montoProduccion, 0))}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{soles(lineas.reduce((s, l) => s + l.bonos - l.descuentos, 0))}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-900">{soles(planilla?.total ?? 0)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </Card>
          <p className="flex items-center gap-1.5 text-xs text-slate-500">
            <Sparkles size={13} /> La producción se cuenta sola: lavados registrados en Control de Bidones y bidones entregados en pedidos completados. Al registrar el pago, los números quedan congelados.
          </p>
        </>
      ) : (
        <Card bodyClassName="p-0">
          {empleados.length === 0 ? (
            <EmptyState icon={Users} title="Sin empleados" text="Registra a los trabajadores de planta y reparto." />
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Empleado</th>
                  <th className="px-3 py-3 font-medium">Cargo</th>
                  <th className="px-3 py-3 text-right font-medium">Básico</th>
                  <th className="px-3 py-3 font-medium">Tarifa por producción</th>
                  <th className="px-3 py-3 font-medium">Acceso al sistema</th>
                  <th className="px-5 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {empleados.map((e) => {
                  const C = CARGOS[e.cargo];
                  const t = [
                    Number(e.tarifaLavado) > 0 && `${soles(Number(e.tarifaLavado))} por bidón lavado`,
                    Number(e.tarifaEntrega) > 0 && `${soles(Number(e.tarifaEntrega))} por bidón entregado`,
                    Number(e.tarifaPlanta) > 0 && `${soles(Number(e.tarifaPlanta))} por bidón de planta`,
                  ].filter(Boolean);
                  return (
                    <tr key={e.id} className={`hover:bg-slate-50 ${e.activo ? '' : 'opacity-50'}`}>
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar nombre={e.nombre} tone={C.tone} />
                          <div>
                            <p className="font-semibold text-slate-800">{e.nombre}</p>
                            <p className="text-xs text-slate-500">{e.dni ? `DNI ${e.dni}` : 'Sin DNI'}{!e.activo && ' · Inactivo'}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3"><Badge tone={C.tone}>{C.label}</Badge></td>
                      <td className="px-3 py-3 text-right tabular-nums text-slate-700">{soles(Number(e.sueldoBase))}</td>
                      <td className="px-3 py-3 text-slate-600">{t.length ? t.join(' · ') : <span className="text-slate-400">—</span>}</td>
                      <td className="px-3 py-3 text-slate-600">{e.usuario ? e.usuario.email : <span className="text-slate-400">Sin usuario</span>}</td>
                      <td className="px-5 py-3 text-right"><IconButton icon={Edit2} label="Editar empleado" tone="brand" onClick={() => abrirEmp(e)} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {/* Registrar pago */}
      <Modal
        open={aPagar !== null}
        onClose={() => setAPagar(null)}
        size="sm"
        title={`Pagar a ${aPagar?.nombre ?? ''}`}
        subtitle={`Planilla de ${nombreMes(mes).toLowerCase()}`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAPagar(null)}>Cancelar</Button>
            <Button type="submit" form="form-pago" disabled={pagando || totalConAjuste < 0}>{pagando ? 'Registrando…' : `Pagar ${soles(Math.max(totalConAjuste, 0))}`}</Button>
          </>
        }
      >
        {aPagar && (
          <form id="form-pago" onSubmit={pagar} className="space-y-4">
            <dl className="space-y-1.5 rounded-xl bg-slate-50 p-4 text-sm">
              <div className="flex justify-between"><dt className="text-slate-500">Sueldo básico</dt><dd className="tabular-nums">{soles(aPagar.montoBase)}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-slate-500">Producción <span className="block text-xs">{detalleProduccion(aPagar)}</span></dt><dd className="tabular-nums">{soles(aPagar.montoProduccion)}</dd></div>
            </dl>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Bonos (S/)"><Input type="number" min="0" step="0.01" value={ajuste.bonos} onChange={(e) => setAjuste({ ...ajuste, bonos: e.target.value })} placeholder="0.00" /></Field>
              <Field label="Descuentos (S/)" hint="Adelantos, faltantes"><Input type="number" min="0" step="0.01" value={ajuste.descuentos} onChange={(e) => setAjuste({ ...ajuste, descuentos: e.target.value })} placeholder="0.00" /></Field>
            </div>
            <Field label="Nota"><Input value={ajuste.nota} onChange={(e) => setAjuste({ ...ajuste, nota: e.target.value })} placeholder="Opcional" /></Field>
            <div className="flex items-center justify-between rounded-xl border border-brand-100 bg-brand-50/60 px-4 py-3">
              <span className="text-sm font-medium text-brand-800">Total a pagar</span>
              <span className={`text-xl font-bold tabular-nums ${totalConAjuste < 0 ? 'text-red-600' : 'text-brand-800'}`}>{soles(totalConAjuste)}</span>
            </div>
          </form>
        )}
      </Modal>

      {/* Empleado */}
      <Modal
        open={modalEmp}
        onClose={() => setModalEmp(false)}
        title={editando ? 'Editar empleado' : 'Nuevo empleado'}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModalEmp(false)}>Cancelar</Button>
            <Button type="submit" form="form-emp" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</Button>
          </>
        }
      >
        <form id="form-emp" onSubmit={guardarEmp} className="space-y-4">
          <div className="grid grid-cols-3 gap-4">
            <div className="col-span-2"><Field label="Nombre completo"><Input autoFocus value={formEmp.nombre} onChange={setE('nombre')} /></Field></div>
            <Field label="DNI"><Input value={formEmp.dni} onChange={setE('dni')} maxLength={8} placeholder="Opcional" /></Field>
          </div>
          <Field label="Cargo">
            <Segmented
              full
              value={formEmp.cargo}
              onChange={(c) => setFormEmp((f) => ({ ...f, cargo: c, ...(editando ? {} : TARIFAS_SUGERIDAS[c]) }))}
              options={(Object.keys(CARGOS) as Cargo[]).map((c) => ({ value: c, label: CARGOS[c].label }))}
            />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Sueldo básico mensual (S/)" hint="0 si solo cobra por producción"><Input type="number" min="0" step="0.01" value={formEmp.sueldoBase} onChange={setE('sueldoBase')} /></Field>
            <Field label="Por bidón que lava (S/)"><Input type="number" min="0" step="0.01" value={formEmp.tarifaLavado} onChange={setE('tarifaLavado')} /></Field>
            <Field label="Por bidón que entrega (S/)"><Input type="number" min="0" step="0.01" value={formEmp.tarifaEntrega} onChange={setE('tarifaEntrega')} /></Field>
            <Field label="Por bidón lavado en planta (S/)" hint="Comisión sobre toda la producción"><Input type="number" min="0" step="0.01" value={formEmp.tarifaPlanta} onChange={setE('tarifaPlanta')} /></Field>
          </div>
          <Field label="Usuario del sistema" hint="Si entra al sistema, lo que registre se le atribuye solo">
            <Select value={formEmp.usuarioId} onChange={setE('usuarioId')}>
              <option value="">Sin acceso al sistema</option>
              {usuariosLibres.map((u) => <option key={u.id} value={u.id}>{u.nombre} ({u.email})</option>)}
            </Select>
          </Field>
          {editando && (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" className="accent-brand-700" checked={formEmp.activo} onChange={(e) => setFormEmp({ ...formEmp, activo: e.target.checked })} />
              Empleado activo (desmarca si ya no trabaja; su historial se conserva)
            </label>
          )}
        </form>
      </Modal>

      <ConfirmDialog
        open={aAnular !== null}
        title="Anular pago"
        message={`Se anulará el pago de ${aAnular?.nombre} (${soles(aAnular?.total ?? 0)}) y su planilla se volverá a calcular con la producción actual.`}
        confirmLabel="Anular pago"
        danger
        onConfirm={anular}
        onCancel={() => setAAnular(null)}
      />
    </div>
  );
}
