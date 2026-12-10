import { Prisma, PrismaClient } from '@prisma/client';

// Cliente o transacción de Prisma: las funciones sirven dentro y fuera de $transaction.
export type Db = PrismaClient | Prisma.TransactionClient;

export const TIPOS_MOVIMIENTO = [
  'INGRESO_ENVASES',
  'LAVADO',
  'SALIDA_RUTA',
  'ENTREGA',
  'RETORNO_RUTA',
  'MERMA',
  'AJUSTE',
] as const;
export type TipoMovimiento = (typeof TIPOS_MOVIMIENTO)[number];

export interface Stock {
  vacios: number;
  llenos: number;
  enRuta: number;
}

// Error de regla de negocio: el controlador lo devuelve como 400 con su mensaje.
export class ReglaNegocioError extends Error {}

export async function obtenerStock(db: Db): Promise<Stock> {
  const agg = await db.movimientoInventario.aggregate({
    _sum: { deltaVacios: true, deltaLlenos: true, deltaEnRuta: true },
  });
  return {
    vacios: agg._sum.deltaVacios ?? 0,
    llenos: agg._sum.deltaLlenos ?? 0,
    enRuta: agg._sum.deltaEnRuta ?? 0,
  };
}

interface NuevoMovimiento {
  tipo: TipoMovimiento;
  cantidad: number;
  deltaVacios?: number;
  deltaLlenos?: number;
  deltaEnRuta?: number;
  nota?: string | null;
  responsable?: string | null;
  pedidoId?: number | null;
  usuarioId?: number | null;
  empleadoId?: number | null;
}

export function registrarMovimiento(db: Db, m: NuevoMovimiento) {
  return db.movimientoInventario.create({
    data: {
      tipo: m.tipo,
      cantidad: m.cantidad,
      deltaVacios: m.deltaVacios ?? 0,
      deltaLlenos: m.deltaLlenos ?? 0,
      deltaEnRuta: m.deltaEnRuta ?? 0,
      nota: m.nota ?? null,
      responsable: m.responsable ?? null,
      pedidoId: m.pedidoId ?? null,
      usuarioId: m.usuarioId ?? null,
      empleadoId: m.empleadoId ?? null,
    },
  });
}

// ¿Este pedido salió de planta con movimiento registrado? (pedidos antiguos no lo tienen)
export async function tuvoSalidaRuta(db: Db, pedidoId: number): Promise<boolean> {
  const n = await db.movimientoInventario.count({
    where: { pedidoId, tipo: 'SALIDA_RUTA' },
  });
  return n > 0;
}

// ---------- Movimientos ligados al ciclo del pedido ----------

export async function despacharPedido(db: Db, pedidoId: number, cantidad: number) {
  const stock = await obtenerStock(db);
  if (stock.llenos < cantidad) {
    throw new ReglaNegocioError(
      `Stock insuficiente: hay ${stock.llenos} bidones llenos y el pedido necesita ${cantidad}. Registra un lavado o un ajuste en Control de Bidones.`
    );
  }
  await registrarMovimiento(db, {
    tipo: 'SALIDA_RUTA',
    cantidad,
    deltaLlenos: -cantidad,
    deltaEnRuta: cantidad,
    pedidoId,
  });
}

export async function cerrarEntrega(
  db: Db,
  pedido: { id: number; cantidadSolicitada: number },
  entregados: number,
  vaciosDevueltos: number
) {
  const salioDePlanta = await tuvoSalidaRuta(db, pedido.id);

  if (salioDePlanta && entregados > pedido.cantidadSolicitada) {
    throw new ReglaNegocioError(
      `No se pueden entregar ${entregados} bidones: solo salieron ${pedido.cantidadSolicitada} en ruta.`
    );
  }

  // Lo que salió y no se entregó vuelve a planta como lleno.
  const sobrantes = salioDePlanta ? pedido.cantidadSolicitada - entregados : 0;

  await registrarMovimiento(db, {
    tipo: 'ENTREGA',
    cantidad: entregados,
    deltaEnRuta: salioDePlanta ? -pedido.cantidadSolicitada : 0,
    // Pedido antiguo (sin salida registrada): se descuenta directo de los llenos.
    deltaLlenos: salioDePlanta ? sobrantes : -entregados,
    deltaVacios: vaciosDevueltos,
    nota: sobrantes > 0 ? `${sobrantes} bidón(es) regresaron llenos` : null,
    pedidoId: pedido.id,
  });
}

export async function retornarPedidoCancelado(db: Db, pedido: { id: number; cantidadSolicitada: number }) {
  if (!(await tuvoSalidaRuta(db, pedido.id))) return;
  await registrarMovimiento(db, {
    tipo: 'RETORNO_RUTA',
    cantidad: pedido.cantidadSolicitada,
    deltaEnRuta: -pedido.cantidadSolicitada,
    deltaLlenos: pedido.cantidadSolicitada,
    nota: 'Pedido cancelado en ruta',
    pedidoId: pedido.id,
  });
}
