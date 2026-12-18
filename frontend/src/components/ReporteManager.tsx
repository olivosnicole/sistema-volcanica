import { useState } from 'react';
import { FileText, FileSpreadsheet, ShoppingCart, Receipt, TrendingDown, Package, Wallet, LineChart, CalendarRange, Loader2, type LucideIcon } from 'lucide-react';
import toast from 'react-hot-toast';
import { abrirReporte, type TipoReporte, type FormatoReporte } from '../lib/reportes';
import { useAuth, type Rol } from '../lib/auth';
import { mesActual, hoyISO, SelectorMes } from '../lib/formato';
import { PageHeader, Segmented, Input } from './ui';

interface Def {
  tipo: TipoReporte;
  titulo: string;
  desc: string;
  icon: LucideIcon;
  porRango: boolean; // admite rango de fechas libre; si no, solo por mes
  roles: Rol[];
}

const REPORTES: Def[] = [
  { tipo: 'ventas', titulo: 'Ventas', desc: 'Pedidos completados con cliente, bidones, método de pago y repartidor.', icon: ShoppingCart, porRango: true, roles: ['CEO', 'JEFE_PLANTA'] },
  { tipo: 'caja', titulo: 'Caja', desc: 'Todos los ingresos: Yapes de la app, cobros de pedidos y registros manuales.', icon: Receipt, porRango: true, roles: ['CEO', 'JEFE_PLANTA'] },
  { tipo: 'inventario', titulo: 'Kardex de bidones', desc: 'Movimientos de envases con saldos de vacíos y llenos.', icon: Package, porRango: true, roles: ['CEO', 'JEFE_PLANTA'] },
  { tipo: 'gastos', titulo: 'Gastos', desc: 'Egresos del periodo por categoría, con comprobantes.', icon: TrendingDown, porRango: true, roles: ['CEO', 'JEFE_PLANTA'] },
  { tipo: 'planilla', titulo: 'Planilla', desc: 'Pago de cada empleado: días trabajados, básico, bonos y estado.', icon: Wallet, porRango: false, roles: ['CEO'] },
  { tipo: 'resultados', titulo: 'Estado de resultados', desc: 'Ventas, gastos, planilla, utilidad y margen del mes.', icon: LineChart, porRango: false, roles: ['CEO'] },
];

const primeroDelMes = () => `${mesActual()}-01`;

export default function ReporteManager() {
  const { usuario } = useAuth();
  const [modo, setModo] = useState<'mes' | 'rango'>('mes');
  const [mes, setMes] = useState(mesActual());
  const [desde, setDesde] = useState(primeroDelMes());
  const [hasta, setHasta] = useState(hoyISO());
  const [generando, setGenerando] = useState<string | null>(null);

  const disponibles = REPORTES.filter((r) => usuario && r.roles.includes(usuario.rol));

  const generar = async (r: Def, formato: FormatoReporte) => {
    const params: Record<string, string> = modo === 'rango' && r.porRango ? { desde, hasta } : { mes };
    setGenerando(`${r.tipo}.${formato}`);
    try {
      await abrirReporte(r.tipo, formato, params);
      if (formato === 'xlsx') toast.success('Excel descargado');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'No se pudo generar el reporte');
    } finally {
      setGenerando(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Reportes" subtitle="Descarga la información del negocio en PDF o Excel" icon={FileText} />

      <div className="flex flex-col gap-3 rounded-[20px] border border-slate-200/70 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <span className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <CalendarRange size={16} className="text-slate-400" /> Periodo
        </span>
        <Segmented
          value={modo}
          onChange={setModo}
          options={[
            { value: 'mes', label: 'Por mes' },
            { value: 'rango', label: 'Rango de fechas' },
          ]}
        />
        {modo === 'mes' ? (
          <SelectorMes mes={mes} onChange={setMes} />
        ) : (
          <div className="flex items-center gap-1.5">
            <Input type="date" value={desde} max={hasta} onChange={(e) => e.target.value && setDesde(e.target.value)} className="max-w-40" aria-label="Desde" />
            <span className="text-slate-400">–</span>
            <Input type="date" value={hasta} min={desde} max={hoyISO()} onChange={(e) => e.target.value && setHasta(e.target.value)} className="max-w-40" aria-label="Hasta" />
          </div>
        )}
        {modo === 'rango' && <p className="text-xs text-slate-500 sm:ml-auto">Planilla y estado de resultados siempre son por mes ({mes}).</p>}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {disponibles.map((r) => (
          <article key={r.tipo} className="flex flex-col rounded-[20px] border border-slate-200/70 bg-white p-5 shadow-sm transition-shadow hover:shadow-md">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                <r.icon size={20} />
              </div>
              <div className="min-w-0">
                <h3 className="font-semibold text-slate-900">{r.titulo}</h3>
                <p className="mt-0.5 text-sm text-slate-500">{r.desc}</p>
              </div>
            </div>
            <div className="mt-5 flex gap-2 pt-1">
              {(['pdf', 'xlsx'] as FormatoReporte[]).map((f) => {
                const cargando = generando === `${r.tipo}.${f}`;
                const Icon = cargando ? Loader2 : f === 'pdf' ? FileText : FileSpreadsheet;
                return (
                  <button
                    key={f}
                    type="button"
                    disabled={generando !== null}
                    onClick={() => generar(r, f)}
                    className={`inline-flex flex-1 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-50 ${
                      f === 'pdf'
                        ? 'border-red-200 text-red-700 hover:bg-red-50'
                        : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                    }`}
                  >
                    <Icon size={16} className={cargando ? 'animate-spin' : ''} />
                    {f === 'pdf' ? 'Ver PDF' : 'Excel'}
                  </button>
                );
              })}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
