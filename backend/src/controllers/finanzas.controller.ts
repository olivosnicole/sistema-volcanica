import { Request, Response } from 'express';
import { PrismaClient, Prisma, Empleado } from '@prisma/client';

const prisma = new PrismaClient();

export const CATEGORIAS_GASTO = [
  'INSUMOS',
  'SERVICIOS',
  'COMBUSTIBLE',
  'MANTENIMIENTO',
  'ALQUILER',
  'ENVASES',
  'IMPUESTOS',
  'OTROS',
] as const;
const CARGOS = ['OPERARIO', 'REPARTIDOR', 'JEFE_PLANTA'] as const;

const n = (v: unknown) => Number(v ?? 0);
const r2 = (v: number) => Math.round(v * 100) / 100;

// ---------- Utilidades de periodo (mes "YYYY-MM") ----------

const mesActual = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export function rangoMes(mes: unknown) {
  const m = typeof mes === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(mes) ? mes : mesActual();
  const [y, mm] = m.split('-').map(Number);
  return { mes: m, desde: new Date(y, mm - 1, 1), hasta: new Date(y, mm, 1) };
}

export const mesAnterior = (mes: string, k = 1) => {
  const [y, m] = mes.split('-').map(Number);
  const d = new Date(y, m - 1 - k, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

// Día local -> medianoche UTC, que es como Prisma guarda las columnas DATE (asistencia)
const diaUTC = (d: Date) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));

// "2026-12-05" -> Date local
function parseFecha(v: unknown): Date | null {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split('-').map(Number);
  return new Date(y, m - 1, d, 12); // mediodía para evitar saltos de zona horaria
}

const error400 = (res: Response, msg: string) => res.status(400).json({ error: msg });

// =====================================================================
// GASTOS
// =====================================================================

// GET /api/gastos?mes=YYYY-MM
export const listarGastos = async (req: Request, res: Response) => {
  const { mes, desde, hasta } = rangoMes(req.query.mes);
  const gastos = await prisma.gasto.findMany({
    where: { fecha: { gte: desde, lt: hasta } },
    orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
    include: { usuario: { select: { nombre: true } }, empleado: { select: { id: true, nombre: true } } },
  });
  // Gasolina de cada repartidor en el mes
  const gasolina = new Map<number | null, { empleadoId: number | null; nombre: string; monto: number; registros: number }>();
  for (const g of gastos.filter((x) => x.categoria === 'COMBUSTIBLE')) {
    const x = gasolina.get(g.empleadoId) ?? { empleadoId: g.empleadoId, nombre: g.empleado?.nombre ?? 'Sin repartidor', monto: 0, registros: 0 };
    x.monto = r2(x.monto + n(g.monto));
    x.registros += 1;
    gasolina.set(g.empleadoId, x);
  }
  const porCategoria: Record<string, number> = {};
  for (const g of gastos) porCategoria[g.categoria] = r2((porCategoria[g.categoria] ?? 0) + n(g.monto));

  const anterior = rangoMes(mesAnterior(mes));
  const totalAnterior = await prisma.gasto.aggregate({ where: { fecha: { gte: anterior.desde, lt: anterior.hasta } }, _sum: { monto: true } });
  const fijosAnterior = await prisma.gasto.count({ where: { recurrente: true, fecha: { gte: anterior.desde, lt: anterior.hasta } } });

  res.json({
    mes,
    gastos,
    total: r2(gastos.reduce((s, g) => s + n(g.monto), 0)),
    totalFijos: r2(gastos.filter((g) => g.recurrente).reduce((s, g) => s + n(g.monto), 0)),
    totalAnterior: r2(n(totalAnterior._sum.monto)),
    fijosMesAnterior: fijosAnterior,
    porCategoria,
    gasolina: [...gasolina.values()].sort((a, b) => b.monto - a.monto),
  });
};

async function validarGasto(body: Record<string, unknown>, empleadoActual?: number | null) {
  const fecha = parseFecha(body.fecha);
  const monto = Number(body.monto);
  const categoria = String(body.categoria ?? '');
  const descripcion = String(body.descripcion ?? '').trim();
  if (!fecha) return { error: 'Fecha inválida' };
  if (!CATEGORIAS_GASTO.includes(categoria as (typeof CATEGORIAS_GASTO)[number])) return { error: 'Categoría inválida' };
  if (!descripcion) return { error: 'Describe el gasto' };
  if (!(monto > 0) || monto > 1_000_000) return { error: 'El monto debe ser mayor a 0' };
  // La gasolina siempre se carga a un repartidor, para saber cuánto gasta cada uno
  let empleadoId: number | null = null;
  if (categoria === 'COMBUSTIBLE') {
    empleadoId = Number(body.empleadoId) || null;
    if (!empleadoId) return { error: 'Elige qué repartidor usó la gasolina' };
    const emp = await prisma.empleado.findUnique({ where: { id: empleadoId } });
    const valido = emp && ((emp.cargo === 'REPARTIDOR' && emp.activo) || emp.id === empleadoActual);
    if (!valido) return { error: 'El repartidor seleccionado no existe o está inactivo' };
  }
  return {
    data: {
      fecha,
      empleadoId,
      categoria,
      descripcion,
      monto: r2(monto),
      metodoPago: String(body.metodoPago || 'Efectivo'),
      comprobante: body.comprobante ? String(body.comprobante).trim() : null,
      recurrente: Boolean(body.recurrente),
    },
  };
}

// POST /api/gastos
export const crearGasto = async (req: Request, res: Response) => {
  const v = await validarGasto(req.body ?? {});
  if (v.error || !v.data) return error400(res, v.error!);
  const g = await prisma.gasto.create({ data: { ...v.data, usuarioId: req.usuario && req.usuario.id > 0 ? req.usuario.id : null } });
  res.status(201).json(g);
};

// PUT /api/gastos/:id
export const actualizarGasto = async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const actual = await prisma.gasto.findUnique({ where: { id } });
  if (!actual) return res.status(404).json({ error: 'Gasto no encontrado' });
  const v = await validarGasto(req.body ?? {}, actual.empleadoId);
  if (v.error || !v.data) return error400(res, v.error!);
  res.json(await prisma.gasto.update({ where: { id }, data: v.data }));
};

// DELETE /api/gastos/:id
export const eliminarGasto = async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  if (!(await prisma.gasto.findUnique({ where: { id } }))) return res.status(404).json({ error: 'Gasto no encontrado' });
  await prisma.gasto.delete({ where: { id } });
  res.json({ message: 'Gasto eliminado' });
};

// POST /api/gastos/copiar-fijos { mes }  -> copia los gastos fijos del mes anterior que aún no existan
export const copiarFijos = async (req: Request, res: Response) => {
  const { mes, desde, hasta } = rangoMes(req.body?.mes);
  const ant = rangoMes(mesAnterior(mes));
  const fijos = await prisma.gasto.findMany({ where: { recurrente: true, fecha: { gte: ant.desde, lt: ant.hasta } } });
  const existentes = await prisma.gasto.findMany({ where: { recurrente: true, fecha: { gte: desde, lt: hasta } }, select: { descripcion: true, categoria: true } });
  const ya = new Set(existentes.map((e) => `${e.categoria}|${e.descripcion.toLowerCase()}`));

  const nuevos = fijos.filter((f) => !ya.has(`${f.categoria}|${f.descripcion.toLowerCase()}`));
  const ultimoDia = new Date(desde.getFullYear(), desde.getMonth() + 1, 0).getDate();
  for (const f of nuevos) {
    const dia = Math.min(f.fecha.getDate(), ultimoDia);
    await prisma.gasto.create({
      data: {
        fecha: new Date(desde.getFullYear(), desde.getMonth(), dia, 12),
        categoria: f.categoria,
        descripcion: f.descripcion,
        monto: f.monto,
        metodoPago: f.metodoPago,
        recurrente: true,
        empleadoId: f.empleadoId,
        usuarioId: req.usuario && req.usuario.id > 0 ? req.usuario.id : null,
      },
    });
  }
  res.json({ copiados: nuevos.length });
};

// =====================================================================
// EMPLEADOS
// =====================================================================

// GET /api/empleados  (?activos=1 para listas de selección)
export const listarEmpleados = async (req: Request, res: Response) => {
  const empleados = await prisma.empleado.findMany({
    where: req.query.activos ? { activo: true } : undefined,
    include: { usuario: { select: { id: true, nombre: true, email: true } } },
    orderBy: [{ activo: 'desc' }, { cargo: 'asc' }, { nombre: 'asc' }],
  });
  res.json(empleados);
};

const PAGO_DIARIO = 40; // S/ por día trabajado de operarios y repartidores

// El jefe de planta registra operarios y repartidores, pero no cambia pagos, jefes ni accesos.
function validarEmpleado(body: Record<string, unknown>, esCeo: boolean, actual: Empleado | null) {
  const nombre = String(body.nombre ?? '').trim();
  const cargo = String(body.cargo ?? '');
  if (!nombre) return { error: 'El nombre es obligatorio' };
  if (!CARGOS.includes(cargo as (typeof CARGOS)[number])) return { error: 'Cargo inválido' };
  if (!esCeo && (cargo === 'JEFE_PLANTA' || actual?.cargo === 'JEFE_PLANTA')) return { error: 'Solo el CEO puede registrar o editar a un Jefe de Planta' };
  // Operarios y repartidores cobran solo por día; el jefe, básico mensual y comisión de planta
  const montos: ('pagoDiario' | 'sueldoBase' | 'tarifaPlanta')[] = cargo === 'JEFE_PLANTA' ? ['sueldoBase', 'tarifaPlanta'] : ['pagoDiario'];
  const data: Record<string, unknown> = {
    nombre, cargo, dni: body.dni ? String(body.dni).trim() : null,
    pagoDiario: 0, sueldoBase: 0, tarifaLavado: 0, tarifaEntrega: 0, tarifaPlanta: 0,
  };
  for (const k of montos) {
    const previo = Number(actual?.[k] ?? 0) || (k === 'pagoDiario' ? PAGO_DIARIO : 0);
    const v = esCeo ? Number(body[k] ?? previo) : previo;
    if (!(v >= 0) || v > 100000) return { error: 'Los montos y tarifas deben ser números positivos' };
    data[k] = r2(v);
  }
  if (body.activo !== undefined) data.activo = Boolean(body.activo);
  data.usuarioId = !esCeo ? (actual?.usuarioId ?? null) : body.usuarioId ? Number(body.usuarioId) : null;
  return { data };
}

async function usuarioLibre(usuarioId: unknown, empleadoId?: number) {
  if (!usuarioId) return true;
  const otro = await prisma.empleado.findUnique({ where: { usuarioId: Number(usuarioId) } });
  return !otro || otro.id === empleadoId;
}

// POST /api/empleados
export const crearEmpleado = async (req: Request, res: Response) => {
  const v = validarEmpleado(req.body ?? {}, req.usuario?.rol === 'CEO', null);
  if (v.error || !v.data) return error400(res, v.error!);
  if (!(await usuarioLibre(v.data.usuarioId))) return error400(res, 'Ese usuario ya está vinculado a otro empleado');
  res.status(201).json(await prisma.empleado.create({ data: v.data as Prisma.EmpleadoUncheckedCreateInput }));
};

// PUT /api/empleados/:id
export const actualizarEmpleado = async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const actual = await prisma.empleado.findUnique({ where: { id } });
  if (!actual) return res.status(404).json({ error: 'Empleado no encontrado' });
  const v = validarEmpleado(req.body ?? {}, req.usuario?.rol === 'CEO', actual);
  if (v.error || !v.data) return error400(res, v.error!);
  if (!(await usuarioLibre(v.data.usuarioId, id))) return error400(res, 'Ese usuario ya está vinculado a otro empleado');
  res.json(await prisma.empleado.update({ where: { id }, data: v.data as Prisma.EmpleadoUncheckedUpdateInput }));
};

// =====================================================================
// PLANILLA: días trabajados (operarios y repartidores) o básico + comisión (jefe de planta)
// =====================================================================

type LineaPlanilla = {
  empleadoId: number;
  nombre: string;
  cargo: string;
  dias: number;
  montoDias: number;
  lavados: number;
  entregas: number;
  lavadosPlanta: number;
  tarifas: { pagoDiario: number; sueldoBase: number; tarifaLavado: number; tarifaEntrega: number; tarifaPlanta: number };
  montoBase: number;
  montoProduccion: number;
  bonos: number;
  descuentos: number;
  total: number;
  pagado: boolean;
  pagadoEn: Date | null;
  nota: string | null;
};

// Calcula la planilla del mes. Si un empleado ya fue pagado, se devuelven los números guardados.
export async function calcularPlanilla(mes: string) {
  const { desde, hasta } = rangoMes(mes);
  const [empleados, pagos, lavadosPorEmp, lavadosPlanta, entregasPorEmp, diasPorEmp] = await Promise.all([
    prisma.empleado.findMany({ orderBy: [{ cargo: 'asc' }, { nombre: 'asc' }] }),
    prisma.pagoPlanilla.findMany({ where: { periodo: mes } }),
    prisma.movimientoInventario.groupBy({
      by: ['empleadoId'],
      where: { tipo: 'LAVADO', fecha: { gte: desde, lt: hasta }, empleadoId: { not: null } },
      _sum: { cantidad: true },
    }),
    prisma.movimientoInventario.aggregate({ where: { tipo: 'LAVADO', fecha: { gte: desde, lt: hasta } }, _sum: { cantidad: true } }),
    prisma.pedido.groupBy({
      by: ['repartidorId'],
      where: { estado: 'COMPLETADO', fechaCompletado: { gte: desde, lt: hasta }, repartidorId: { not: null } },
      _sum: { cantidadEntregada: true },
    }),
    prisma.asistencia.groupBy({
      by: ['empleadoId'],
      where: { trabajo: true, fecha: { gte: diaUTC(desde), lt: diaUTC(hasta) } },
      _count: true,
    }),
  ]);

  const lav = new Map(lavadosPorEmp.map((x) => [x.empleadoId, x._sum.cantidad ?? 0]));
  const ent = new Map(entregasPorEmp.map((x) => [x.repartidorId, x._sum.cantidadEntregada ?? 0]));
  const diasDe = new Map(diasPorEmp.map((x) => [x.empleadoId, x._count]));
  const pagoDe = new Map(pagos.map((p) => [p.empleadoId, p]));
  const totalLavadoPlanta = lavadosPlanta._sum.cantidad ?? 0;

  const lineas: LineaPlanilla[] = [];
  for (const e of empleados) {
    const tarifas = {
      pagoDiario: n(e.pagoDiario),
      sueldoBase: n(e.sueldoBase),
      tarifaLavado: n(e.tarifaLavado),
      tarifaEntrega: n(e.tarifaEntrega),
      tarifaPlanta: n(e.tarifaPlanta),
    };
    const p = pagoDe.get(e.id);
    if (p) {
      lineas.push({
        empleadoId: e.id, nombre: e.nombre, cargo: e.cargo, tarifas,
        dias: p.dias, montoDias: n(p.montoDias),
        lavados: p.lavados, entregas: p.entregas, lavadosPlanta: p.lavadosPlanta,
        montoBase: n(p.montoBase), montoProduccion: n(p.montoProduccion), bonos: n(p.bonos), descuentos: n(p.descuentos),
        total: n(p.total), pagado: true, pagadoEn: p.pagadoEn, nota: p.nota,
      });
      continue;
    }
    if (!e.activo) continue; // inactivos sin pago en el mes no aparecen
    if (e.creadoEn >= hasta) continue; // aún no trabajaba en ese mes
    const lavados = lav.get(e.id) ?? 0;
    const entregas = ent.get(e.id) ?? 0;
    const dias = diasDe.get(e.id) ?? 0;
    const montoDias = r2(dias * tarifas.pagoDiario);
    const lp = tarifas.tarifaPlanta > 0 ? totalLavadoPlanta : 0;
    const montoProduccion = r2(lavados * tarifas.tarifaLavado + entregas * tarifas.tarifaEntrega + lp * tarifas.tarifaPlanta);
    lineas.push({
      empleadoId: e.id, nombre: e.nombre, cargo: e.cargo, tarifas,
      dias, montoDias, lavados, entregas, lavadosPlanta: lp,
      montoBase: tarifas.sueldoBase, montoProduccion, bonos: 0, descuentos: 0,
      total: r2(montoDias + tarifas.sueldoBase + montoProduccion), pagado: false, pagadoEn: null, nota: null,
    });
  }

  return {
    mes,
    lineas,
    total: r2(lineas.reduce((s, l) => s + l.total, 0)),
    totalPagado: r2(lineas.filter((l) => l.pagado).reduce((s, l) => s + l.total, 0)),
    produccion: { lavadosPlanta: totalLavadoPlanta },
  };
}

// GET /api/planilla?mes=YYYY-MM
export const obtenerPlanilla = async (req: Request, res: Response) => {
  res.json(await calcularPlanilla(rangoMes(req.query.mes).mes));
};

// POST /api/planilla/pagar { mes, empleadoId, bonos, descuentos, nota }
// Congela los números del empleado en ese mes y lo marca como pagado.
export const pagarPlanilla = async (req: Request, res: Response) => {
  const { mes } = rangoMes(req.body?.mes);
  const empleadoId = Number(req.body?.empleadoId);
  const bonos = Number(req.body?.bonos ?? 0);
  const descuentos = Number(req.body?.descuentos ?? 0);
  if (!(bonos >= 0) || !(descuentos >= 0)) return error400(res, 'Bonos y descuentos deben ser montos positivos');

  const planilla = await calcularPlanilla(mes);
  const linea = planilla.lineas.find((l) => l.empleadoId === empleadoId);
  if (!linea) return res.status(404).json({ error: 'Empleado no encontrado en la planilla del mes' });
  if (linea.pagado) return error400(res, `${linea.nombre} ya fue pagado en este mes`);

  const total = r2(linea.montoDias + linea.montoBase + linea.montoProduccion + bonos - descuentos);
  if (total < 0) return error400(res, 'Los descuentos no pueden superar el total a pagar');

  const pago = await prisma.pagoPlanilla.create({
    data: {
      empleadoId, periodo: mes, dias: linea.dias, montoDias: linea.montoDias,
      lavados: linea.lavados, entregas: linea.entregas, lavadosPlanta: linea.lavadosPlanta,
      montoBase: linea.montoBase, montoProduccion: linea.montoProduccion,
      bonos: r2(bonos), descuentos: r2(descuentos), total,
      nota: req.body?.nota ? String(req.body.nota).trim() : null,
    },
  });
  res.status(201).json(pago);
};

// DELETE /api/planilla/:id  -> anula un pago registrado por error (vuelve a calcularse)
export const anularPagoPlanilla = async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const p = await prisma.pagoPlanilla.findFirst({ where: { empleadoId: id, periodo: rangoMes(req.query.mes).mes } });
  if (!p) return res.status(404).json({ error: 'No hay pago registrado para ese empleado en el mes' });
  await prisma.pagoPlanilla.delete({ where: { id: p.id } });
  res.json({ message: 'Pago anulado' });
};

// =====================================================================
// ESTADO DE RESULTADOS
// =====================================================================

export async function resumenMes(mes: string) {
  const { desde, hasta } = rangoMes(mes);
  const [pedidos, gastos, planilla, cobrado] = await Promise.all([
    prisma.pedido.findMany({
      where: { estado: 'COMPLETADO', fechaCompletado: { gte: desde, lt: hasta } },
      select: { montoTotal: true, cantidadEntregada: true, envasesNuevosVendidos: true, precioUnitarioEnvase: true },
    }),
    prisma.gasto.groupBy({ by: ['categoria'], where: { fecha: { gte: desde, lt: hasta } }, _sum: { monto: true } }),
    calcularPlanilla(mes),
    prisma.registroPago.aggregate({ where: { fechaHora: { gte: desde, lt: hasta } }, _sum: { monto: true } }),
  ]);

  const ventas = r2(pedidos.reduce((s, p) => s + n(p.montoTotal), 0));
  const ventaEnvases = r2(pedidos.reduce((s, p) => s + p.envasesNuevosVendidos * n(p.precioUnitarioEnvase), 0));
  const bidones = pedidos.reduce((s, p) => s + (p.cantidadEntregada ?? 0), 0);
  const gastosPorCategoria = Object.fromEntries(gastos.map((g) => [g.categoria, r2(n(g._sum.monto))]));
  const totalGastos = r2(gastos.reduce((s, g) => s + n(g._sum.monto), 0));
  const totalPlanilla = planilla.total;
  const egresos = r2(totalGastos + totalPlanilla);
  const utilidad = r2(ventas - egresos);

  return {
    mes,
    ventas,
    ventaRecargas: r2(ventas - ventaEnvases),
    ventaEnvases,
    cobrado: r2(n(cobrado._sum.monto)),
    pedidos: pedidos.length,
    bidones,
    gastosPorCategoria,
    totalGastos,
    planilla: { total: totalPlanilla, pagado: planilla.totalPagado, estimado: planilla.lineas.some((l) => !l.pagado) },
    egresos,
    utilidad,
    margen: ventas > 0 ? r2((utilidad / ventas) * 100) : null,
    precioPromedio: bidones > 0 ? r2(ventas / bidones) : null,
    costoPorBidon: bidones > 0 ? r2(egresos / bidones) : null,
  };
}

// GET /api/finanzas/resultados?mes=YYYY-MM
export const estadoResultados = async (req: Request, res: Response) => {
  const { mes } = rangoMes(req.query.mes);
  const meses = Array.from({ length: 6 }, (_, i) => mesAnterior(mes, 5 - i));
  const serie = await Promise.all(meses.map(resumenMes));
  const actual = serie[serie.length - 1];
  const anterior = serie[serie.length - 2];
  res.json({
    ...actual,
    anterior: { ventas: anterior.ventas, egresos: anterior.egresos, utilidad: anterior.utilidad },
    serie: serie.map((s) => ({ mes: s.mes, ventas: s.ventas, egresos: s.egresos, utilidad: s.utilidad })),
  });
};
