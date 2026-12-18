import { Request, Response } from 'express';
import { PrismaClient, Prisma } from '@prisma/client';

const prisma = new PrismaClient();

// GET /api/auditoria?usuarioId=&desde=YYYY-MM-DD&hasta=YYYY-MM-DD&q=&limite=
export const listarAuditoria = async (req: Request, res: Response) => {
  const where: Prisma.AuditoriaWhereInput = {};
  if (req.query.usuarioId) where.usuarioId = Number(req.query.usuarioId);
  if (typeof req.query.q === 'string' && req.query.q.trim()) {
    where.accion = { contains: req.query.q.trim(), mode: 'insensitive' };
  }
  const fecha: Prisma.DateTimeFilter = {};
  const parse = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00`) : null);
  const desde = parse(req.query.desde);
  const hasta = parse(req.query.hasta);
  if (desde) fecha.gte = desde;
  if (hasta) fecha.lt = new Date(hasta.getTime() + 24 * 60 * 60 * 1000);
  if (desde || hasta) where.fecha = fecha;

  const limite = Math.min(Number(req.query.limite) || 200, 1000);
  const registros = await prisma.auditoria.findMany({ where, orderBy: { fecha: 'desc' }, take: limite });
  res.json(registros);
};
