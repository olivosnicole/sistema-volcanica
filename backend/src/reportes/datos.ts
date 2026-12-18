// Arma los datos de cada reporte en un formato común, que luego se dibuja en PDF o Excel.
import { PrismaClient } from '@prisma/client';
import { saldoPedido, ventaPorMetodo } from '../services/cobro.service';
import { rangoMes, calcularPlanilla, resumenMes } from '../controllers/finanzas.controller';

const prisma = new PrismaClient();

export type TipoColumna = 'texto' | 'numero' | 'soles' | 'fecha' | 'fechaHora' | 'porcentaje';
export interface Columna {
  key: string;
  titulo: string;
  tipo?: TipoColumna;
  ancho?: number; // peso relativo del ancho (PDF) / caracteres aprox. (Excel)
}
// _estilo: 'seccion' (título de bloque), 'detalle' (sangría), 'total' (negrita con línea)
export type Fila = Record<string, unknown> & { _estilo?: 'seccion' | 'detalle' | 'total' };

export interface Reporte {
  archivo: string; // nombre base del archivo, sin extensión
  titulo: string;
  periodo: string;
  resumen: { label: string; valor: string }[];
  columnas: Columna[];
  filas: Fila[];
  totales?: Fila;
  notas?: string[];
  horizontal?: boolean;
}

export interface Periodo {
  desde: Date;
  hasta: Date; // exclusivo
  mes: string;
  etiqueta: string;
  clave: string; // para el nombre del archivo
}

const n = (v: unknown) => Number(v ?? 0);
const r2 = (v: number) => Math.round(v * 100) / 100;
export const soles = (v: number) => `S/ ${v.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fechaLarga = (d: Date) => d.toLocaleDateString('es-PE', { day: 'numeric', month: 'long', year: 'numeric' });
const nombreMes = (mes: string) => {
  const [y, m] = mes.split('-').map(Number);
  const t = new Date(y, m - 1, 1).toLocaleDateString('es-PE', { month: 'long', year: 'numeric' });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

function parseFecha(v: unknown): Date | null {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split('-').map(Number);
  return new Date(y, m - 1, d);
}

// Periodo: ?desde=&hasta= (rango de días) o ?mes=YYYY-MM (por defecto el mes actual)
export function leerPeriodo(q: Record<string, unknown>): Periodo {
  const d = parseFecha(q.desde);
  const h = parseFecha(q.hasta);
  if (d && h && d <= h) {
    const hasta = new Date(h.getFullYear(), h.getMonth(), h.getDate() + 1);
    if (hasta.getTime() - d.getTime() > 366 * 864e5) throw new Error('El periodo no puede ser mayor a un año');
    return {
      desde: d,
      hasta,
      mes: iso(d).slice(0, 7),
      etiqueta: iso(d) === iso(h) ? fechaLarga(d) : `Del ${fechaLarga(d)} al ${fechaLarga(h)}`,
      clave: `${iso(d)}_${iso(h)}`,
    };
  }
  const { mes, desde, hasta } = rangoMes(q.mes);
  return { desde, hasta, mes, etiqueta: nombreMes(mes), clave: mes };
}

// ---------------------------------------------------------------------------

async function ventas(p: Periodo): Promise<Reporte> {
  const pedidos = await prisma.pedido.findMany({
    where: { estado: 'COMPLETADO', fechaCompletado: { gte: p.desde, lt: p.hasta } },
    include: {
      cliente: { select: { nombre: true, tipo: true } },
      repartidor: { select: { nombre: true } },
      pagos: { select: { monto: true, metodoPago: true }, orderBy: { id: 'asc' } },
    },
    orderBy: { fechaCompletado: 'asc' },
  });
  const filas: Fila[] = pedidos.map((x) => ({
    fecha: x.fechaCompletado,
    pedido: `#${x.id}`,
    cliente: x.cliente.nombre,
    tipo: x.cliente.tipo,
    bidones: x.cantidadEntregada ?? 0,
    envases: x.envasesNuevosVendidos,
    metodo: x.metodoPago ?? '—',
    repartidor: x.repartidor?.nombre ?? '—',
    monto: n(x.montoTotal),
    saldo: saldoPedido(x),
  }));
  const total = r2(filas.reduce((s, f) => s + (f.monto as number), 0));
  const bidones = filas.reduce((s, f) => s + (f.bidones as number), 0);
  const porMetodo: Record<string, number> = {};
  for (const x of pedidos) for (const [m, v] of ventaPorMetodo(x)) porMetodo[m] = r2((porMetodo[m] ?? 0) + v);
  return {
    archivo: `ventas_${p.clave}`,
    titulo: 'Reporte de ventas',
    periodo: p.etiqueta,
    horizontal: true,
    resumen: [
      { label: 'Ventas', valor: soles(total) },
      { label: 'Pedidos', valor: String(filas.length) },
      { label: 'Bidones vendidos', valor: String(bidones) },
      { label: 'Ticket promedio', valor: filas.length ? soles(total / filas.length) : '—' },
      ...Object.entries(porMetodo).map(([m, v]) => ({ label: m, valor: soles(v) })),
    ],
    columnas: [
      { key: 'fecha', titulo: 'Fecha', tipo: 'fechaHora', ancho: 15 },
      { key: 'pedido', titulo: 'Pedido', ancho: 8 },
      { key: 'cliente', titulo: 'Cliente', ancho: 26 },
      { key: 'tipo', titulo: 'Tipo', ancho: 10 },
      { key: 'bidones', titulo: 'Bidones', tipo: 'numero', ancho: 9 },
      { key: 'envases', titulo: 'Envases', tipo: 'numero', ancho: 9 },
      { key: 'metodo', titulo: 'Pago', ancho: 12 },
      { key: 'repartidor', titulo: 'Repartidor', ancho: 17 },
      { key: 'monto', titulo: 'Monto', tipo: 'soles', ancho: 12 },
      { key: 'saldo', titulo: 'Debe', tipo: 'soles', ancho: 11 },
    ],
    filas,
    totales: { cliente: 'Total', bidones, envases: filas.reduce((s, f) => s + (f.envases as number), 0), monto: total, saldo: r2(filas.reduce((s, f) => s + (f.saldo as number), 0)), _estilo: 'total' },
  };
}

async function caja(p: Periodo): Promise<Reporte> {
  const pagos = await prisma.registroPago.findMany({
    where: { fechaHora: { gte: p.desde, lt: p.hasta } },
    include: { pedido: { select: { id: true } } },
    orderBy: { fechaHora: 'asc' },
  });
  const ORIGEN: Record<string, string> = { APP_ANDROID: 'App Yape', PANEL_WEB: 'Manual', PEDIDO: 'Cierre de pedido', PASARELA: 'Pasarela (link)', MANUAL: 'Manual' };
  const filas: Fila[] = pagos.map((x) => ({
    fecha: x.fechaHora,
    remitente: x.remitente ?? '—',
    metodo: x.metodoPago,
    origen: ORIGEN[x.origen] ?? x.origen,
    operacion: x.numeroOperacion ?? '—',
    pedido: x.pedido ? `#${x.pedido.id}` : 'Sin asociar',
    monto: n(x.monto),
  }));
  const total = r2(filas.reduce((s, f) => s + (f.monto as number), 0));
  const yape = r2(filas.filter((f) => String(f.metodo).includes('Yape')).reduce((s, f) => s + (f.monto as number), 0));
  const sinAsociar = pagos.filter((x) => x.metodoPago.includes('Yape') && !x.pedido);
  return {
    archivo: `caja_${p.clave}`,
    titulo: 'Reporte de caja',
    periodo: p.etiqueta,
    horizontal: true,
    resumen: [
      { label: 'Ingresos', valor: soles(total) },
      { label: 'Movimientos', valor: String(filas.length) },
      { label: 'Yape', valor: soles(yape) },
      { label: 'Efectivo y otros', valor: soles(total - yape) },
      { label: 'Yapes sin asociar', valor: `${sinAsociar.length} (${soles(sinAsociar.reduce((s, x) => s + n(x.monto), 0))})` },
    ],
    columnas: [
      { key: 'fecha', titulo: 'Fecha', tipo: 'fechaHora', ancho: 15 },
      { key: 'remitente', titulo: 'Remitente', ancho: 26 },
      { key: 'metodo', titulo: 'Método', ancho: 11 },
      { key: 'origen', titulo: 'Origen', ancho: 15 },
      { key: 'operacion', titulo: 'N° operación', ancho: 20 },
      { key: 'pedido', titulo: 'Pedido', ancho: 11 },
      { key: 'monto', titulo: 'Monto', tipo: 'soles', ancho: 12 },
    ],
    filas,
    totales: { remitente: 'Total', monto: total, _estilo: 'total' },
  };
}

const CAT: Record<string, string> = {
  INSUMOS: 'Insumos', SERVICIOS: 'Servicios', COMBUSTIBLE: 'Combustible', MANTENIMIENTO: 'Mantenimiento',
  ALQUILER: 'Alquiler', ENVASES: 'Compra de envases', IMPUESTOS: 'Impuestos', OTROS: 'Otros',
};

async function gastos(p: Periodo): Promise<Reporte> {
  const lista = await prisma.gasto.findMany({
    where: { fecha: { gte: p.desde, lt: p.hasta } },
    include: { empleado: { select: { nombre: true } } },
    orderBy: [{ fecha: 'asc' }, { id: 'asc' }],
  });
  const filas: Fila[] = lista.map((g) => ({
    fecha: g.fecha,
    categoria: CAT[g.categoria] ?? g.categoria,
    descripcion: g.descripcion + (g.recurrente ? ' (fijo)' : '') + (g.empleado ? ` · ${g.empleado.nombre}` : ''),
    metodo: g.metodoPago,
    comprobante: g.comprobante ?? '—',
    monto: n(g.monto),
  }));
  const total = r2(filas.reduce((s, f) => s + (f.monto as number), 0));
  const porCat: Record<string, number> = {};
  for (const f of filas) porCat[f.categoria as string] = r2((porCat[f.categoria as string] ?? 0) + (f.monto as number));
  const porRepartidor: Record<string, number> = {};
  for (const g of lista) if (g.empleado) porRepartidor[g.empleado.nombre] = r2((porRepartidor[g.empleado.nombre] ?? 0) + n(g.monto));
  return {
    archivo: `gastos_${p.clave}`,
    titulo: 'Reporte de gastos',
    periodo: p.etiqueta,
    resumen: [
      { label: 'Total de gastos', valor: soles(total) },
      { label: 'Registros', valor: String(filas.length) },
      ...Object.entries(porCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => ({ label: c, valor: soles(v) })),
    ],
    columnas: [
      { key: 'fecha', titulo: 'Fecha', tipo: 'fecha', ancho: 11 },
      { key: 'categoria', titulo: 'Categoría', ancho: 16 },
      { key: 'descripcion', titulo: 'Descripción', ancho: 34 },
      { key: 'metodo', titulo: 'Pago', ancho: 12 },
      { key: 'comprobante', titulo: 'Comprobante', ancho: 13 },
      { key: 'monto', titulo: 'Monto', tipo: 'soles', ancho: 12 },
    ],
    filas,
    totales: { descripcion: 'Total', monto: total, _estilo: 'total' },
    notas: Object.entries(porRepartidor).map(([r, v]) => `Gasolina de ${r}: ${soles(v)}`),
  };
}

const CARGO: Record<string, string> = { JEFE_PLANTA: 'Jefe de Planta', OPERARIO: 'Operario', REPARTIDOR: 'Repartidor' };

async function planilla(p: Periodo): Promise<Reporte> {
  const pl = await calcularPlanilla(p.mes);
  const filas: Fila[] = pl.lineas.map((l) => ({
    empleado: l.nombre,
    cargo: CARGO[l.cargo] ?? l.cargo,
    produccion: l.cargo === 'REPARTIDOR' ? `${l.entregas} entregados` : l.cargo === 'JEFE_PLANTA' ? `${l.lavadosPlanta} de planta` : `${l.lavados} lavados`,
    dias: l.cargo === 'JEFE_PLANTA' ? '—' : `${l.dias} × ${soles(l.tarifas.pagoDiario)}`,
    porDias: l.montoDias,
    base: l.montoBase,
    porProduccion: l.montoProduccion,
    ajustes: r2(l.bonos - l.descuentos),
    total: l.total,
    estado: l.pagado ? `Pagado ${l.pagadoEn ? new Date(l.pagadoEn).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: '2-digit' }) : ''}` : 'Pendiente',
  }));
  return {
    archivo: `planilla_${p.mes}`,
    titulo: 'Planilla de pago',
    periodo: nombreMes(p.mes),
    horizontal: true,
    resumen: [
      { label: 'Total planilla', valor: soles(pl.total) },
      { label: 'Pagado', valor: soles(pl.totalPagado) },
      { label: 'Por pagar', valor: soles(pl.total - pl.totalPagado) },
      { label: 'Bidones lavados en planta', valor: String(pl.produccion.lavadosPlanta) },
    ],
    columnas: [
      { key: 'empleado', titulo: 'Empleado', ancho: 22 },
      { key: 'cargo', titulo: 'Cargo', ancho: 14 },
      { key: 'produccion', titulo: 'Producción', ancho: 16 },
      { key: 'dias', titulo: 'Días trabajados', ancho: 15 },
      { key: 'porDias', titulo: 'Por días', tipo: 'soles', ancho: 12 },
      { key: 'base', titulo: 'Básico', tipo: 'soles', ancho: 12 },
      { key: 'porProduccion', titulo: 'Comisión', tipo: 'soles', ancho: 13 },
      { key: 'ajustes', titulo: 'Bonos y desc.', tipo: 'soles', ancho: 13 },
      { key: 'total', titulo: 'Total', tipo: 'soles', ancho: 12 },
      { key: 'estado', titulo: 'Estado', ancho: 17 },
    ],
    filas,
    totales: {
      empleado: 'Total',
      porDias: r2(pl.lineas.reduce((s, l) => s + l.montoDias, 0)),
      base: r2(pl.lineas.reduce((s, l) => s + l.montoBase, 0)),
      porProduccion: r2(pl.lineas.reduce((s, l) => s + l.montoProduccion, 0)),
      ajustes: r2(pl.lineas.reduce((s, l) => s + l.bonos - l.descuentos, 0)),
      total: pl.total,
      _estilo: 'total',
    },
    notas: [
      'Operarios y repartidores cobran por día trabajado, según la asistencia marcada en Personal. La producción es informativa.',
    ],
  };
}

async function resultados(p: Periodo): Promise<Reporte> {
  const r = await resumenMes(p.mes);
  const pct = (v: number) => (r.ventas > 0 ? r2((v / r.ventas) * 100) : null);
  const filas: Fila[] = [
    { concepto: 'Ventas', monto: r.ventas, pct: pct(r.ventas), _estilo: 'seccion' },
    { concepto: `Recargas de agua (${r.bidones} bidones)`, monto: r.ventaRecargas, pct: pct(r.ventaRecargas), _estilo: 'detalle' },
    { concepto: 'Venta de envases', monto: r.ventaEnvases, pct: pct(r.ventaEnvases), _estilo: 'detalle' },
    { concepto: 'Gastos operativos', monto: -r.totalGastos, pct: pct(r.totalGastos), _estilo: 'seccion' },
    ...Object.entries(r.gastosPorCategoria)
      .sort((a, b) => b[1] - a[1])
      .map(([c, v]) => ({ concepto: CAT[c] ?? c, monto: -v, pct: pct(v), _estilo: 'detalle' as const })),
    { concepto: `Planilla${r.planilla.estimado ? ' (estimada)' : ''}`, monto: -r.planilla.total, pct: pct(r.planilla.total), _estilo: 'seccion' },
  ];
  return {
    archivo: `estado_resultados_${p.mes}`,
    titulo: 'Estado de resultados',
    periodo: nombreMes(p.mes),
    resumen: [
      { label: 'Ventas', valor: soles(r.ventas) },
      { label: 'Egresos', valor: soles(r.egresos) },
      { label: 'Utilidad neta', valor: soles(r.utilidad) },
      { label: 'Margen neto', valor: r.margen === null ? '—' : `${r.margen.toFixed(1)}%` },
      { label: 'Precio promedio por bidón', valor: r.precioPromedio === null ? '—' : soles(r.precioPromedio) },
      { label: 'Costo por bidón', valor: r.costoPorBidon === null ? '—' : soles(r.costoPorBidon) },
    ],
    columnas: [
      { key: 'concepto', titulo: 'Concepto', ancho: 50 },
      { key: 'monto', titulo: 'Monto', tipo: 'soles', ancho: 18 },
      { key: 'pct', titulo: '% de ventas', tipo: 'porcentaje', ancho: 12 },
    ],
    filas,
    totales: { concepto: 'Utilidad neta', monto: r.utilidad, pct: r.margen, _estilo: 'total' },
    notas: [
      `${r.pedidos} pedidos completados. Cobrado en caja en el mes: ${soles(r.cobrado)}.`,
      'Ventas según pedidos completados en el mes (montos entregados), no según cobros.',
      ...(r.planilla.estimado ? ['La planilla incluye montos aún no pagados, calculados con la asistencia a la fecha.'] : []),
    ],
  };
}

const TIPO_MOV: Record<string, string> = {
  INGRESO_ENVASES: 'Ingreso de envases', LAVADO: 'Lavado y llenado', SALIDA_RUTA: 'Salida a ruta', ENTREGA: 'Entrega',
  RETORNO_RUTA: 'Retorno de ruta', MERMA: 'Merma', AJUSTE: 'Conteo físico',
};

async function inventario(p: Periodo): Promise<Reporte> {
  const movs = await prisma.movimientoInventario.findMany({
    where: { fecha: { gte: p.desde, lt: p.hasta } },
    include: { empleado: { select: { nombre: true } }, usuario: { select: { nombre: true } } },
    orderBy: { fecha: 'asc' },
  });
  // Saldos al inicio del periodo y al final
  const antes = await prisma.movimientoInventario.aggregate({
    where: { fecha: { lt: p.desde } },
    _sum: { deltaVacios: true, deltaLlenos: true, deltaEnRuta: true },
  });
  let v = antes._sum.deltaVacios ?? 0, l = antes._sum.deltaLlenos ?? 0, e = antes._sum.deltaEnRuta ?? 0;
  const inicio = { v, l, e };
  const filas: Fila[] = movs.map((m) => {
    v += m.deltaVacios; l += m.deltaLlenos; e += m.deltaEnRuta;
    return {
      fecha: m.fecha,
      tipo: TIPO_MOV[m.tipo] ?? m.tipo,
      cantidad: m.cantidad,
      dv: m.deltaVacios, dl: m.deltaLlenos, de: m.deltaEnRuta,
      saldoVacios: v, saldoLlenos: l,
      detalle: [m.pedidoId ? `Pedido #${m.pedidoId}` : '', m.nota ?? '', m.empleado?.nombre ?? m.responsable ?? ''].filter(Boolean).join(' · ') || '—',
    };
  });
  const suma = (t: string) => movs.filter((m) => m.tipo === t).reduce((s, m) => s + m.cantidad, 0);
  return {
    archivo: `kardex_bidones_${p.clave}`,
    titulo: 'Kardex de bidones',
    periodo: p.etiqueta,
    horizontal: true,
    resumen: [
      { label: 'Saldo inicial (vacíos / llenos / en ruta)', valor: `${inicio.v} / ${inicio.l} / ${inicio.e}` },
      { label: 'Saldo final (vacíos / llenos / en ruta)', valor: `${v} / ${l} / ${e}` },
      { label: 'Lavados', valor: String(suma('LAVADO')) },
      { label: 'Entregados', valor: String(suma('ENTREGA')) },
      { label: 'Mermas', valor: String(suma('MERMA')) },
      { label: 'Envases nuevos', valor: String(suma('INGRESO_ENVASES')) },
    ],
    columnas: [
      { key: 'fecha', titulo: 'Fecha', tipo: 'fechaHora', ancho: 15 },
      { key: 'tipo', titulo: 'Movimiento', ancho: 16 },
      { key: 'cantidad', titulo: 'Cant.', tipo: 'numero', ancho: 7 },
      { key: 'dv', titulo: '± Vacíos', tipo: 'numero', ancho: 9 },
      { key: 'dl', titulo: '± Llenos', tipo: 'numero', ancho: 9 },
      { key: 'de', titulo: '± Ruta', tipo: 'numero', ancho: 8 },
      { key: 'saldoVacios', titulo: 'Saldo vacíos', tipo: 'numero', ancho: 10 },
      { key: 'saldoLlenos', titulo: 'Saldo llenos', tipo: 'numero', ancho: 10 },
      { key: 'detalle', titulo: 'Detalle', ancho: 30 },
    ],
    filas,
  };
}

export const REPORTES = {
  ventas: { fn: ventas, roles: ['CEO', 'JEFE_PLANTA'] },
  caja: { fn: caja, roles: ['CEO', 'JEFE_PLANTA'] },
  gastos: { fn: gastos, roles: ['CEO', 'JEFE_PLANTA'] },
  inventario: { fn: inventario, roles: ['CEO', 'JEFE_PLANTA'] },
  planilla: { fn: planilla, roles: ['CEO'] },
  resultados: { fn: resultados, roles: ['CEO'] },
} as const;
export type TipoReporte = keyof typeof REPORTES;
