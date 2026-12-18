import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Wallet, Users, CheckCircle2, Undo2, AlertTriangle, Truck, HardHat, Briefcase, FileText, CalendarCheck2 } from 'lucide-react';
import { abrirReporte } from '../lib/reportes';
import toast from 'react-hot-toast';
import { api } from '../lib/api';
import { soles, mesActual, SelectorMes, nombreMes } from '../lib/formato';
import {
  PageHeader, Card, StatCard, Badge, Button, IconButton, Modal, ConfirmDialog, Field, Input, Avatar, EmptyState, Skeleton, type Tono,
} from './ui';

type Cargo = 'OPERARIO' | 'REPARTIDOR' | 'JEFE_PLANTA';

interface Linea {
  empleadoId: number;
  nombre: string;
  cargo: Cargo;
  dias: number;
  montoDias: number;
  lavados: number;
  entregas: number;
  lavadosPlanta: number;
  tarifas: { pagoDiario: number; tarifaPlanta: number };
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
}

const CARGOS: Record<Cargo, { label: string; icon: typeof HardHat; tone: Tono }> = {
  JEFE_PLANTA: { label: 'Jefe de Planta', icon: Briefcase, tone: 'violet' },
  OPERARIO: { label: 'Operario', icon: HardHat, tone: 'amber' },
  REPARTIDOR: { label: 'Repartidor', icon: Truck, tone: 'brand' },
};

// Detalle debajo de los días: la producción de operarios y repartidores es solo informativa
function detalle(l: Linea) {
  if (l.cargo === 'REPARTIDOR') return `${l.entregas} ${l.entregas === 1 ? 'bidón entregado' : 'bidones entregados'}`;
  if (l.cargo === 'OPERARIO') return `${l.lavados} ${l.lavados === 1 ? 'bidón lavado' : 'bidones lavados'}`;
  return l.tarifas.tarifaPlanta > 0 ? `${l.lavadosPlanta} bidones de planta × ${soles(l.tarifas.tarifaPlanta)}` : 'Sin comisión';
}

export default function PlanillaManager() {
  const [mes, setMes] = useState(mesActual());
  const [planilla, setPlanilla] = useState<Planilla | null>(null);
  const [cargando, setCargando] = useState(true);

  // Pago
  const [aPagar, setAPagar] = useState<Linea | null>(null);
  const [ajuste, setAjuste] = useState({ bonos: '', descuentos: '', nota: '' });
  const [pagando, setPagando] = useState(false);
  const [aAnular, setAAnular] = useState<Linea | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      setPlanilla(await api<Planilla>(`/planilla?mes=${mes}`));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Error al cargar la planilla');
    } finally {
      setCargando(false);
    }
  }, [mes]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  // ---------- Pago ----------
  const totalConAjuste = aPagar ? aPagar.montoDias + aPagar.montoBase + aPagar.montoProduccion + Number(ajuste.bonos || 0) - Number(ajuste.descuentos || 0) : 0;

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

  const lineas = planilla?.lineas ?? [];
  const pendiente = (planilla?.total ?? 0) - (planilla?.totalPagado ?? 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Planilla"
        subtitle="Pago por día trabajado y sueldo del jefe de planta"
        icon={Wallet}
        actions={
          <>
            <SelectorMes mes={mes} onChange={setMes} />
            <Button variant="secondary" icon={FileText} onClick={() => abrirReporte('planilla', 'pdf', { mes }).catch((e) => toast.error(e.message))}>Ver PDF</Button>
            <Link to="/personal" className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"><Users size={16} /> Asistencia</Link>
          </>
        }
      />

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <StatCard label={`Planilla de ${nombreMes(mes).split(' ')[0].toLowerCase()}`} value={soles(planilla?.total ?? 0)} icon={Wallet} tone="brand" hint={`${lineas.length} empleados`} />
            <StatCard label="Ya pagado" value={soles(planilla?.totalPagado ?? 0)} icon={CheckCircle2} tone="green" hint={`${lineas.filter((l) => l.pagado).length} de ${lineas.length} empleados`} />
            <StatCard label="Por pagar" value={soles(pendiente)} icon={AlertTriangle} tone={pendiente > 0 ? 'amber' : 'slate'} hint={`Producción de planta: ${planilla?.produccion.lavadosPlanta ?? 0} bidones lavados`} />
          </div>

          <Card bodyClassName="p-0">
            {cargando && !planilla ? (
              <div className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-14" />)}</div>
            ) : lineas.length === 0 ? (
              <EmptyState icon={Users} title="Sin empleados" text="Registra a tus trabajadores en Personal." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3 font-medium">Empleado</th>
                      <th className="px-3 py-3 font-medium">Trabajo del mes</th>
                      <th className="px-3 py-3 text-right font-medium">Por días</th>
                      <th className="px-3 py-3 text-right font-medium">Básico y comisión</th>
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
                              {l.cargo === 'JEFE_PLANTA' ? 'Sueldo mensual' : `${l.dias} ${l.dias === 1 ? 'día' : 'días'} × ${soles(l.tarifas.pagoDiario)}`}
                            </p>
                            <p className="text-xs text-slate-500">{detalle(l)}</p>
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-slate-600">{l.montoDias ? soles(l.montoDias) : '—'}</td>
                          <td className="px-3 py-3 text-right tabular-nums text-slate-600">{l.montoBase + l.montoProduccion ? soles(l.montoBase + l.montoProduccion) : '—'}</td>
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
                      <td className="px-3 py-3 text-right tabular-nums">{soles(lineas.reduce((s, l) => s + l.montoDias, 0))}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{soles(lineas.reduce((s, l) => s + l.montoBase + l.montoProduccion, 0))}</td>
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
            <CalendarCheck2 size={13} /> Los días salen de la asistencia marcada en Personal. Al registrar el pago, los números quedan congelados.
          </p>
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
              {aPagar.cargo !== 'JEFE_PLANTA' && <div className="flex justify-between"><dt className="text-slate-500">{aPagar.dias} días × {soles(aPagar.tarifas.pagoDiario)}</dt><dd className="tabular-nums">{soles(aPagar.montoDias)}</dd></div>}
              {aPagar.montoBase > 0 && <div className="flex justify-between"><dt className="text-slate-500">Sueldo básico</dt><dd className="tabular-nums">{soles(aPagar.montoBase)}</dd></div>}
              {aPagar.montoProduccion > 0 && <div className="flex justify-between gap-4"><dt className="text-slate-500">Comisión <span className="block text-xs">{detalle(aPagar)}</span></dt><dd className="tabular-nums">{soles(aPagar.montoProduccion)}</dd></div>}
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

      <ConfirmDialog
        open={aAnular !== null}
        title="Anular pago"
        message={`Se anulará el pago de ${aAnular?.nombre} (${soles(aAnular?.total ?? 0)}) y su planilla se volverá a calcular con la asistencia actual.`}
        confirmLabel="Anular pago"
        danger
        onConfirm={anular}
        onCancel={() => setAAnular(null)}
      />
    </div>
  );
}
