import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { rangoMes } from './finanzas.controller';

const prisma = new PrismaClient();

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// La columna es DATE (sin hora): se guarda y se lee siempre como medianoche UTC
const aFecha = (s: string) => new Date(`${s}T00:00:00.000Z`);
const deFecha = (d: Date) => d.toISOString().slice(0, 10);
const fechaValida = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(aFecha(s).getTime()) && deFecha(aFecha(s)) === s;

// GET /api/asistencia?mes=YYYY-MM
// Historial del mes: días marcados por empleado y, como ayuda, los días en que el sistema le vio actividad.
export const listarAsistencia = async (req: Request, res: Response) => {
  const { mes, desde, hasta } = rangoMes(req.query.mes);
  const [empleados, marcas, entregas, lavados, pagados] = await Promise.all([
    prisma.empleado.findMany({
      select: { id: true, nombre: true, cargo: true, activo: true, pagoDiario: true, creadoEn: true },
      orderBy: [{ cargo: 'asc' }, { nombre: 'asc' }],
    }),
    prisma.asistencia.findMany({ where: { fecha: { gte: aFecha(iso(desde)), lt: aFecha(iso(hasta)) } }, orderBy: { fecha: 'asc' } }),
    prisma.pedido.findMany({
      where: { estado: 'COMPLETADO', fechaCompletado: { gte: desde, lt: hasta }, repartidorId: { not: null } },
      select: { repartidorId: true, fechaCompletado: true },
    }),
    prisma.movimientoInventario.findMany({
      where: { tipo: 'LAVADO', fecha: { gte: desde, lt: hasta }, empleadoId: { not: null } },
      select: { empleadoId: true, fecha: true },
    }),
    prisma.pagoPlanilla.findMany({ where: { periodo: mes }, select: { empleadoId: true } }),
  ]);

  const actividad = new Map<number, Set<string>>();
  const anotar = (id: number, d: Date) => actividad.set(id, (actividad.get(id) ?? new Set<string>()).add(iso(d)));
  for (const e of entregas) anotar(e.repartidorId!, e.fechaCompletado!);
  for (const l of lavados) anotar(l.empleadoId!, l.fecha);

  const conMarca = new Set(marcas.map((m) => m.empleadoId));
  const cerrados = new Set(pagados.map((p) => p.empleadoId));
  res.json({
    mes,
    empleados: empleados
      .filter((e) => (e.activo && e.creadoEn < hasta) || conMarca.has(e.id))
      .map(({ creadoEn: _c, ...e }) => ({
        ...e,
        pagoDiario: Number(e.pagoDiario),
        planillaPagada: cerrados.has(e.id),
        dias: marcas
          .filter((m) => m.empleadoId === e.id)
          .map((m) => ({ fecha: deFecha(m.fecha), trabajo: m.trabajo, nota: m.nota, marcadoPor: m.marcadoPor })),
        actividad: [...(actividad.get(e.id) ?? [])].sort(),
      })),
  });
};

// PUT /api/asistencia { empleadoId, fecha, trabajo: true | false | null, nota? }   (null = quitar la marca)
export const marcarAsistencia = async (req: Request, res: Response) => {
  const empleadoId = Number(req.body?.empleadoId);
  const { fecha, trabajo } = req.body ?? {};
  if (!fechaValida(fecha)) return res.status(400).json({ error: 'Fecha inválida' });
  if (fecha > iso(new Date())) return res.status(400).json({ error: 'No se puede marcar asistencia de un día futuro' });
  if (trabajo !== null && typeof trabajo !== 'boolean') return res.status(400).json({ error: 'Indica si trabajó o no' });
  const emp = await prisma.empleado.findUnique({ where: { id: empleadoId || 0 } });
  if (!emp) return res.status(404).json({ error: 'Trabajador no encontrado' });
  if (await prisma.pagoPlanilla.findFirst({ where: { empleadoId, periodo: fecha.slice(0, 7) } })) {
    return res.status(400).json({ error: `La planilla de ${emp.nombre} de ese mes ya fue pagada. El CEO debe anular el pago para cambiar la asistencia.` });
  }
  if (trabajo === null) {
    await prisma.asistencia.deleteMany({ where: { empleadoId, fecha: aFecha(fecha) } });
    return res.json({ empleadoId, fecha, trabajo: null });
  }
  const datos = { trabajo, nota: req.body?.nota ? String(req.body.nota).trim() : null, marcadoPor: req.usuario?.nombre ?? null, marcadoEn: new Date() };
  await prisma.asistencia.upsert({
    where: { empleadoId_fecha: { empleadoId, fecha: aFecha(fecha) } },
    create: { empleadoId, fecha: aFecha(fecha), ...datos },
    update: datos,
  });
  res.json({ empleadoId, fecha, trabajo });
};
