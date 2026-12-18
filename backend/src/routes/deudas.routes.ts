import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { r2, saldoPedido } from '../services/cobro.service';

const prisma = new PrismaClient();
const router = Router();

// GET /api/deudas -> clientes que deben envases y/o dinero, con sus pedidos por cobrar
router.get('/', async (_req, res) => {
  const [clientes, pedidos, ultimas] = await Promise.all([
    prisma.cliente.findMany({ select: { id: true, nombre: true, direccion: true, telefono: true, tipo: true, activo: true, bidonesPrestados: true } }),
    prisma.pedido.findMany({
      where: { estado: 'COMPLETADO', montoTotal: { gt: 0 } },
      select: { id: true, clienteId: true, estado: true, montoTotal: true, fechaCompletado: true, pagos: { select: { monto: true } } },
      orderBy: { fechaCompletado: 'asc' },
    }),
    prisma.pedido.groupBy({ by: ['clienteId'], where: { estado: 'COMPLETADO' }, _max: { fechaCompletado: true } }),
  ]);
  const ultima = new Map(ultimas.map((u) => [u.clienteId, u._max.fechaCompletado]));
  const porCliente = new Map<number, { id: number; fecha: Date | null; total: number; saldo: number }[]>();
  for (const p of pedidos) {
    const saldo = saldoPedido(p);
    if (saldo <= 0) continue;
    const lista = porCliente.get(p.clienteId) ?? [];
    lista.push({ id: p.id, fecha: p.fechaCompletado, total: Number(p.montoTotal), saldo });
    porCliente.set(p.clienteId, lista);
  }
  const lista = clientes
    .map((c) => {
      const suyos = porCliente.get(c.id) ?? [];
      return {
        ...c,
        bidones: Math.max(0, c.bidonesPrestados),
        dinero: r2(suyos.reduce((s, p) => s + p.saldo, 0)),
        pedidos: suyos,
        ultimaEntrega: ultima.get(c.id) ?? null,
      };
    })
    .filter((c) => c.bidones > 0 || c.dinero > 0)
    .sort((a, b) => b.dinero - a.dinero || b.bidones - a.bidones);
  res.json({
    clientes: lista,
    totales: { bidones: lista.reduce((s, c) => s + c.bidones, 0), dinero: r2(lista.reduce((s, c) => s + c.dinero, 0)) },
  });
});

export default router;
