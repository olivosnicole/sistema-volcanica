import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { LineChart, TrendingUp, TrendingDown, Wallet, Percent, Droplets, Info, ArrowRight, FileText, FileSpreadsheet } from 'lucide-react';
import { abrirReporte } from '../lib/reportes';
import toast from 'react-hot-toast';
import { api } from '../lib/api';
import { soles, mesActual, SelectorMes, nombreMes } from '../lib/formato';
import { PageHeader, Card, StatCard, Button, Skeleton } from './ui';
import { CATEGORIAS } from './GastoManager';
import GraficoResultados from './finanzas/GraficoResultados';

interface Resultados {
  mes: string;
  ventas: number;
  ventaRecargas: number;
  ventaEnvases: number;
  cobrado: number;
  pedidos: number;
  bidones: number;
  gastosPorCategoria: Record<string, number>;
  totalGastos: number;
  planilla: { total: number; pagado: number; estimado: boolean };
  egresos: number;
  utilidad: number;
  margen: number | null;
  precioPromedio: number | null;
  costoPorBidon: number | null;
  anterior: { ventas: number; egresos: number; utilidad: number };
  serie: { mes: string; ventas: number; egresos: number; utilidad: number }[];
}

function Variacion({ actual, anterior, inverso = false }: { actual: number; anterior: number; inverso?: boolean }) {
  if (!anterior) return <span className="text-slate-400">Sin datos del mes anterior</span>;
  const v = ((actual - anterior) / Math.abs(anterior)) * 100;
  const bueno = inverso ? v <= 0 : v >= 0;
  return (
    <span className={bueno ? 'text-emerald-600' : 'text-red-600'}>
      {v >= 0 ? '▲' : '▼'} {Math.abs(v).toFixed(0)}% vs mes anterior
    </span>
  );
}

// Fila del estado de resultados
function Fila({ label, valor, total, nivel = 0, fuerte = false, signo }: { label: ReactNode; valor: number; total?: number; nivel?: 0 | 1; fuerte?: boolean; signo?: '−' }) {
  return (
    <tr className={fuerte ? 'border-t border-slate-200' : ''}>
      <td className={`py-2 ${nivel ? 'pl-6 text-slate-500' : fuerte ? 'font-semibold text-slate-900' : 'font-medium text-slate-700'}`}>{label}</td>
      <td className={`py-2 text-right tabular-nums ${fuerte ? 'font-bold text-slate-900' : nivel ? 'text-slate-500' : 'text-slate-700'}`}>
        {signo && valor > 0 ? `(${soles(valor)})` : soles(valor)}
      </td>
      <td className="w-16 py-2 text-right text-xs tabular-nums text-slate-400">{total ? `${((valor / total) * 100).toFixed(0)}%` : ''}</td>
    </tr>
  );
}

export default function ResultadosManager() {
  const [mes, setMes] = useState(mesActual());
  const [r, setR] = useState<Resultados | null>(null);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    setCargando(true);
    try {
      setR(await api<Resultados>(`/finanzas/resultados?mes=${mes}`));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error al cargar resultados');
    } finally {
      setCargando(false);
    }
  }, [mes]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const esMesEnCurso = mes === mesActual();
  const gastos = Object.entries(r?.gastosPorCategoria ?? {}).sort((a, b) => b[1] - a[1]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Estado de resultados"
        subtitle="Ventas, gastos, planilla y utilidad del mes"
        icon={LineChart}
        actions={
          <>
            <SelectorMes mes={mes} onChange={setMes} />
            <Button variant="secondary" icon={FileText} onClick={() => abrirReporte('resultados', 'pdf', { mes }).catch((e) => toast.error(e.message))}>Ver PDF</Button>
            <Button variant="secondary" icon={FileSpreadsheet} onClick={() => abrirReporte('resultados', 'xlsx', { mes }).catch((e) => toast.error(e.message))}>Excel</Button>
          </>
        }
      />

      {esMesEnCurso && (
        <p className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-600">
          <Info size={16} className="shrink-0 text-brand-600" />
          Mes en curso: las ventas van hasta hoy, pero los gastos fijos y sueldos básicos ya cuentan completos.
        </p>
      )}

      {cargando && !r ? (
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}</div>
      ) : r ? (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Ventas" value={soles(r.ventas)} icon={TrendingUp} tone="brand" hint={<Variacion actual={r.ventas} anterior={r.anterior.ventas} />} />
            <StatCard label="Egresos" value={soles(r.egresos)} icon={TrendingDown} tone="amber" hint={<Variacion actual={r.egresos} anterior={r.anterior.egresos} inverso />} />
            <StatCard
              label="Utilidad neta"
              value={<span className={r.utilidad < 0 ? 'text-red-600' : ''}>{soles(r.utilidad)}</span>}
              icon={Wallet}
              tone={r.utilidad >= 0 ? 'green' : 'red'}
              hint={<Variacion actual={r.utilidad} anterior={r.anterior.utilidad} />}
            />
            <StatCard
              label="Margen neto"
              value={r.margen === null ? '—' : `${r.margen.toFixed(1)}%`}
              icon={Percent}
              tone="violet"
              hint={r.precioPromedio !== null ? `Precio prom. ${soles(r.precioPromedio)} · costo ${soles(r.costoPorBidon ?? 0)} por bidón` : 'Sin ventas en el mes'}
            />
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
            {/* Estado de resultados */}
            <Card title={`Estado de resultados · ${nombreMes(mes)}`} className="xl:col-span-2">
              <table className="w-full text-sm">
                <tbody>
                  <Fila label="Ventas" valor={r.ventas} total={r.ventas} />
                  <Fila nivel={1} label={`Recargas de agua (${r.bidones} bidones)`} valor={r.ventaRecargas} />
                  <Fila nivel={1} label="Venta de envases" valor={r.ventaEnvases} />

                  <tr><td colSpan={3} className="pt-4" /></tr>
                  <Fila label="Gastos operativos" valor={r.totalGastos} total={r.ventas} signo="−" />
                  {gastos.length === 0 ? (
                    <tr><td colSpan={3} className="py-1 pl-6 text-xs text-slate-400">Sin gastos registrados</td></tr>
                  ) : (
                    gastos.map(([c, v]) => <Fila key={c} nivel={1} label={CATEGORIAS[c]?.label ?? c} valor={v} />)
                  )}

                  <tr><td colSpan={3} className="pt-4" /></tr>
                  <Fila
                    label={
                      <span className="flex items-center gap-1.5">
                        Planilla
                        {r.planilla.estimado && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-700">Estimada</span>}
                      </span>
                    }
                    valor={r.planilla.total}
                    total={r.ventas}
                    signo="−"
                  />
                  <Fila nivel={1} label="Ya pagado" valor={r.planilla.pagado} />

                  <tr><td colSpan={3} className="pt-3" /></tr>
                  <Fila fuerte label="Utilidad neta" valor={r.utilidad} total={r.ventas} />
                </tbody>
              </table>
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500 print:hidden">
                <span>{r.pedidos} pedidos completados</span>
                <span>Cobrado en Caja: {soles(r.cobrado)}</span>
              </div>
              <div className="mt-3 flex gap-2 print:hidden">
                <Link to="/gastos" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">Ver gastos <ArrowRight size={12} /></Link>
                <span className="text-slate-300">·</span>
                <Link to="/planilla" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">Ver planilla <ArrowRight size={12} /></Link>
              </div>
            </Card>

            {/* Tendencia */}
            <div className="space-y-6 xl:col-span-3">
              <Card title="Últimos 6 meses">
                <GraficoResultados serie={r.serie} seleccionado={mes} />
              </Card>
              <Card title="Por bidón vendido" icon={Droplets}>
                {r.bidones === 0 ? (
                  <p className="py-4 text-center text-sm text-slate-500">Sin bidones vendidos en el mes</p>
                ) : (
                  <div className="grid grid-cols-3 gap-4 text-center">
                    <div>
                      <p className="text-xs text-slate-500">Precio promedio</p>
                      <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{soles(r.precioPromedio ?? 0)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Costo total</p>
                      <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{soles(r.costoPorBidon ?? 0)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Ganancia</p>
                      <p className={`mt-1 text-2xl font-bold tabular-nums ${(r.precioPromedio ?? 0) - (r.costoPorBidon ?? 0) >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                        {soles((r.precioPromedio ?? 0) - (r.costoPorBidon ?? 0))}
                      </p>
                    </div>
                  </div>
                )}
              </Card>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
