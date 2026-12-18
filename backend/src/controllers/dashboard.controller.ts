import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import { obtenerStock } from '../services/inventario.service';
import { saldoPedido, ventaPorMetodo } from '../services/cobro.service';

const prisma = new PrismaClient();

const DIA_MS = 24 * 60 * 60 * 1000;

const inicioDelDia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const claveDia = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// "2026-12-10" -> Date local a las 00:00 (null si es inválida)
function parseFecha(v: unknown): Date | null {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const [y, m, d] = v.split('-').map(Number);
  const f = new Date(y, m - 1, d);
  return isNaN(f.getTime()) ? null : f;
}

const redondear = (n: number) => Math.round(n * 100) / 100;
const variacion = (actual: number, anterior: number) =>
  anterior === 0 ? null : redondear(((actual - anterior) / anterior) * 100);

type PedidoVenta = {
  montoTotal: unknown;
  cantidadEntregada: number | null;
  envasesNuevosVendidos: number;
  pagos: { monto: unknown; metodoPago: string }[];
  fechaCompletado: Date | null;
  cliente: { id: number; nombre: string; tipo: string };
};

function totales(pedidos: PedidoVenta[]) {
  let ventas = 0;
  let bidones = 0;
  let envases = 0;
  for (const p of pedidos) {
    ventas += Number(p.montoTotal ?? 0);
    bidones += p.cantidadEntregada ?? 0;
    envases += p.envasesNuevosVendidos;
  }
  return {
    ventas: redondear(ventas),
    pedidos: pedidos.length,
    bidones,
    envases,
    ticketPromedio: pedidos.length ? redondear(ventas / pedidos.length) : 0,
  };
}

// GET /api/dashboard?desde=YYYY-MM-DD&hasta=YYYY-MM-DD  (por defecto: últimos 30 días)
export const obtenerDashboard = async (req: Request, res: Response) => {
  try {
    const hoy = inicioDelDia(new Date());
    const hasta = parseFecha(req.query.hasta) ?? hoy;
    const desde = parseFecha(req.query.desde) ?? new Date(hasta.getTime() - 29 * DIA_MS);
    if (desde > hasta) return res.status(400).json({ error: 'La fecha inicial no puede ser mayor que la final' });

    const finExclusivo = new Date(hasta.getFullYear(), hasta.getMonth(), hasta.getDate() + 1);
    const dias = Math.round((finExclusivo.getTime() - desde.getTime()) / DIA_MS);
    if (dias > 366) return res.status(400).json({ error: 'El rango máximo es de 1 año' });

    // Periodo anterior de igual duración, para comparar
    const desdeAnterior = new Date(desde.getFullYear(), desde.getMonth(), desde.getDate() - dias);

    const seleccion = {
      montoTotal: true,
      cantidadEntregada: true,
      envasesNuevosVendidos: true,
      pagos: { select: { monto: true, metodoPago: true }, orderBy: { id: 'asc' } },
      fechaCompletado: true,
      cliente: { select: { id: true, nombre: true, tipo: true } },
    } as const;

    const [ventasPeriodo, ventasAnterior, estados, yapeSinAsociar, stock, demanda, deudores, ingresos, gastos, planillaPagada, entregados] = await Promise.all([
      prisma.pedido.findMany({
        where: { estado: 'COMPLETADO', fechaCompletado: { gte: desde, lt: finExclusivo } },
        select: seleccion,
      }),
      prisma.pedido.findMany({
        where: { estado: 'COMPLETADO', fechaCompletado: { gte: desdeAnterior, lt: desde } },
        select: seleccion,
      }),
      prisma.pedido.groupBy({ by: ['estado'], _count: true, where: { estado: { in: ['PENDIENTE', 'EN_RUTA'] } } }),
      prisma.registroPago.aggregate({
        _count: true,
        _sum: { monto: true },
        where: { metodoPago: { contains: 'Yape' }, pedidoId: null },
      }),
      obtenerStock(prisma),
      prisma.pedido.aggregate({ _sum: { cantidadSolicitada: true }, where: { estado: 'PENDIENTE' } }),
      prisma.cliente.aggregate({
        _count: true,
        _sum: { bidonesPrestados: true },
        where: { activo: true, bidonesPrestados: { gt: 0 } },
      }),
      // Dinero que entró y salió en el periodo. Incluye los Yapes aunque aún no estén asociados a un pedido.
      prisma.registroPago.groupBy({
        by: ['metodoPago'],
        where: { fechaHora: { gte: desde, lt: finExclusivo } },
        _sum: { monto: true },
        _count: true,
      }),
      prisma.gasto.aggregate({ where: { fecha: { gte: desde, lt: finExclusivo } }, _sum: { monto: true }, _count: true }),
      prisma.pagoPlanilla.aggregate({ where: { pagadoEn: { gte: desde, lt: finExclusivo } }, _sum: { total: true } }),
      prisma.pedido.findMany({
        where: { estado: 'COMPLETADO', montoTotal: { gt: 0 } },
        select: { estado: true, montoTotal: true, clienteId: true, pagos: { select: { monto: true } } },
      }),
    ]);

    const actual = totales(ventasPeriodo as PedidoVenta[]);
    const anterior = totales(ventasAnterior as PedidoVenta[]);

    // Ventas de hoy (dentro o fuera del rango elegido)
    const ventasHoy = (ventasPeriodo as PedidoVenta[]).filter(
      (p) => p.fechaCompletado && claveDia(p.fechaCompletado) === claveDia(hoy)
    );
    const totalHoy = hasta >= hoy && desde <= hoy ? totales(ventasHoy) : totales(
      (await prisma.pedido.findMany({
        where: { estado: 'COMPLETADO', fechaCompletado: { gte: hoy, lt: new Date(hoy.getTime() + DIA_MS) } },
        select: seleccion,
      })) as PedidoVenta[]
    );

    // Serie diaria (incluye días sin ventas)
    const serie = new Map<string, { fecha: string; ventas: number; bidones: number }>();
    for (let i = 0; i < dias; i++) {
      const d = new Date(desde.getFullYear(), desde.getMonth(), desde.getDate() + i);
      serie.set(claveDia(d), { fecha: claveDia(d), ventas: 0, bidones: 0 });
    }

    const metodos = new Map<string, { metodo: string; monto: number; pedidos: number }>();
    const clientes = new Map<number, { id: number; nombre: string; tipo: string; monto: number; bidones: number }>();
    const tipos = new Map<string, { tipo: string; monto: number; pedidos: number }>();

    for (const p of ventasPeriodo as PedidoVenta[]) {
      const monto = Number(p.montoTotal ?? 0);
      const bid = p.cantidadEntregada ?? 0;

      if (p.fechaCompletado) {
        const s = serie.get(claveDia(p.fechaCompletado));
        if (s) {
          s.ventas = redondear(s.ventas + monto);
          s.bidones += bid;
        }
      }

      // Un pedido mixto suma a cada método solo la parte que se pagó con él
      for (const [metodo, parte] of ventaPorMetodo(p)) {
        const m = metodos.get(metodo) ?? { metodo, monto: 0, pedidos: 0 };
        m.monto = redondear(m.monto + parte);
        m.pedidos += 1;
        metodos.set(metodo, m);
      }

      const c = clientes.get(p.cliente.id) ?? { ...p.cliente, monto: 0, bidones: 0 };
      c.monto = redondear(c.monto + monto);
      c.bidones += bid;
      clientes.set(p.cliente.id, c);

      const tipo = p.cliente.tipo || 'Sin tipo';
      const t = tipos.get(tipo) ?? { tipo, monto: 0, pedidos: 0 };
      t.monto = redondear(t.monto + monto);
      t.pedidos += 1;
      tipos.set(tipo, t);
    }

    const conteo = (estado: string) => estados.find((e) => e.estado === estado)?._count ?? 0;
    const demandaPendiente = demanda._sum.cantidadSolicitada ?? 0;

    const alertas: { nivel: 'alta' | 'media' | 'info'; mensaje: string; ruta: string }[] = [];
    if (yapeSinAsociar._count > 0) {
      alertas.push({
        nivel: 'media',
        mensaje: `${yapeSinAsociar._count} pago(s) Yape por S/ ${Number(yapeSinAsociar._sum.monto ?? 0).toFixed(2)} sin asociar a un pedido`,
        ruta: '/caja',
      });
    }
    if (demandaPendiente > stock.llenos) {
      alertas.push({
        nivel: 'alta',
        mensaje: `Faltan ${demandaPendiente - stock.llenos} bidones llenos para cubrir los pedidos pendientes`,
        ruta: '/inventario',
      });
    }
    if (stock.vacios > 0 && stock.vacios >= stock.llenos) {
      alertas.push({ nivel: 'media', mensaje: `${stock.vacios} bidones vacíos esperando lavado`, ruta: '/inventario' });
    }
    if (deudores._count > 0) {
      alertas.push({
        nivel: 'info',
        mensaje: `${deudores._count} cliente(s) deben ${deudores._sum.bidonesPrestados ?? 0} envases en total`,
        ruta: '/deudas',
      });
    }
    const conDeuda = entregados.map((p) => ({ clienteId: p.clienteId, saldo: saldoPedido(p) })).filter((p) => p.saldo > 0);
    const deudaTotal = redondear(conDeuda.reduce((s, p) => s + p.saldo, 0));
    if (deudaTotal > 0) {
      alertas.push({
        nivel: 'media',
        mensaje: `${new Set(conDeuda.map((p) => p.clienteId)).size} cliente(s) deben S/ ${deudaTotal.toFixed(2)} de ${conDeuda.length} pedido(s)`,
        ruta: '/deudas',
      });
    }

    const totalIngresos = redondear(ingresos.reduce((s, i) => s + Number(i._sum.monto ?? 0), 0));
    const totalGastos = redondear(Number(gastos._sum.monto ?? 0));
    const totalPlanilla = redondear(Number(planillaPagada._sum.total ?? 0));

    res.json({
      rango: { desde: claveDia(desde), hasta: claveDia(hasta), dias },
      kpis: {
        ...actual,
        variacion: {
          ventas: variacion(actual.ventas, anterior.ventas),
          pedidos: variacion(actual.pedidos, anterior.pedidos),
          bidones: variacion(actual.bidones, anterior.bidones),
          ticketPromedio: variacion(actual.ticketPromedio, anterior.ticketPromedio),
        },
        hoy: { ventas: totalHoy.ventas, pedidos: totalHoy.pedidos, bidones: totalHoy.bidones },
        pendientes: conteo('PENDIENTE'),
        enRuta: conteo('EN_RUTA'),
      },
      flujo: {
        ingresos: totalIngresos,
        porMetodo: ingresos
          .map((i) => ({ metodo: i.metodoPago, monto: redondear(Number(i._sum.monto ?? 0)), pagos: i._count }))
          .sort((a, b) => b.monto - a.monto),
        gastos: totalGastos,
        numGastos: gastos._count,
        planilla: totalPlanilla,
        egresos: redondear(totalGastos + totalPlanilla),
        neto: redondear(totalIngresos - totalGastos - totalPlanilla),
      },
      serie: [...serie.values()],
      metodos: [...metodos.values()].sort((a, b) => b.monto - a.monto),
      topClientes: [...clientes.values()].sort((a, b) => b.monto - a.monto).slice(0, 5),
      porTipo: [...tipos.values()].sort((a, b) => b.monto - a.monto),
      inventario: { ...stock, demandaPendiente },
      alertas,
    });
  } catch (error) {
    console.error('Error en dashboard:', error);
    res.status(500).json({ error: 'Error al generar el dashboard' });
  }
};
