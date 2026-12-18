// COBROS DE PEDIDOS
// Un pedido puede pagarse con varios Yapes, efectivo, transferencia, tarjeta (link) o una mezcla.
// Deuda del pedido = montoTotal - suma de sus pagos.
import { Prisma } from '@prisma/client';
import { ReglaNegocioError } from './inventario.service';

type Tx = Prisma.TransactionClient;

export const METODO_DEUDA = 'Deuda';
export const METODO_LINK = 'Link de pago';

export const r2 = (v: number) => Math.round(v * 100) / 100;
const num = (v: unknown) => Number(v ?? 0);
const soles = (v: number) => `S/ ${v.toFixed(2)}`;

type PagoMin = { monto: unknown; metodoPago: string };

export const sumaPagos = (pagos: { monto: unknown }[]) => r2(pagos.reduce((s, p) => s + num(p.monto), 0));

// Lo que el cliente todavía debe de un pedido (0 si está pagado o si aún no se entrega)
export const saldoPedido = (p: { estado: string; montoTotal: unknown; pagos: { monto: unknown }[] }) =>
  p.estado === 'COMPLETADO' ? Math.max(0, r2(num(p.montoTotal) - sumaPagos(p.pagos))) : 0;

// Reparte el total del pedido entre sus métodos de pago; lo no pagado va a "Por cobrar".
// Si un Yape supera el total, solo cuenta como venta hasta el total.
export function ventaPorMetodo(p: { montoTotal: unknown; pagos: PagoMin[] }) {
  let resto = num(p.montoTotal);
  const partes = new Map<string, number>();
  for (const x of p.pagos) {
    const v = Math.min(num(x.monto), resto);
    if (v <= 0) continue;
    partes.set(x.metodoPago, r2((partes.get(x.metodoPago) ?? 0) + v));
    resto = r2(resto - v);
  }
  if (resto > 0) partes.set('Por cobrar', resto);
  return partes;
}

// Texto que resume cómo se pagó el pedido
export function resumenMetodo(pagos: PagoMin[], siNoHay: string) {
  const metodos = [...new Set(pagos.map((p) => p.metodoPago))];
  if (metodos.length === 0) return siNoHay;
  return metodos.length === 1 ? metodos[0] : 'Mixto';
}

export interface Cobro {
  yapeIds: number[];
  efectivo: number;
  transferencia: number;
}

export function leerCobro(body: unknown): Cobro {
  const b = (body ?? {}) as Record<string, unknown>;
  const monto = (v: unknown, nombre: string) => {
    const x = Number(v ?? 0);
    if (!Number.isFinite(x) || x < 0) throw new ReglaNegocioError(`El monto en ${nombre} no es válido`);
    return r2(x);
  };
  if (b.yapeIds !== undefined && !Array.isArray(b.yapeIds)) throw new ReglaNegocioError('La lista de Yapes no es válida');
  const ids = ((b.yapeIds as unknown[]) ?? []).map(Number);
  if (ids.some((i) => !Number.isInteger(i) || i <= 0)) throw new ReglaNegocioError('La lista de Yapes no es válida');
  return { yapeIds: [...new Set(ids)], efectivo: monto(b.efectivo, 'efectivo'), transferencia: monto(b.transferencia, 'transferencia') };
}

// Bloquea la fila del pedido hasta terminar la transacción: evita que dos personas lo cobren o corrijan a la vez.
export async function bloquearPedido(tx: Tx, id: number) {
  await tx.$queryRaw`SELECT "id" FROM "Pedido" WHERE "id" = ${id} FOR UPDATE`;
  const pedido = await tx.pedido.findUnique({ where: { id }, include: { cliente: true, pagos: true, solicitudPago: true } });
  if (!pedido) throw new ReglaNegocioError('Pedido no encontrado');
  return pedido;
}

// Asocia Yapes libres al pedido. Solo toma los que nadie más haya usado.
async function asociarYapes(tx: Tx, pedidoId: number, ids: number[]) {
  if (ids.length === 0) return;
  const r = await tx.registroPago.updateMany({
    where: { id: { in: ids }, pedidoId: null, metodoPago: { contains: 'Yape' } },
    data: { pedidoId },
  });
  if (r.count !== ids.length) throw new ReglaNegocioError('Uno de los Yapes elegidos ya fue asociado a otro pedido. Actualiza la lista.');
}

async function registrarManual(tx: Tx, pedidoId: number, remitente: string, metodoPago: string, monto: number, fechaHora?: Date) {
  if (monto <= 0) return;
  await tx.registroPago.create({
    data: { pedidoId, monto, metodoPago, remitente, origen: 'PEDIDO', ...(fechaHora ? { fechaHora } : {}) },
  });
}

// El efectivo y la transferencia los escribe una persona: no pueden pasar de lo que falta pagar.
function validarManual(total: number, otros: number, c: Cobro) {
  const manual = r2(c.efectivo + c.transferencia);
  const falta = Math.max(0, r2(total - otros));
  if (manual > falta) {
    throw new ReglaNegocioError(`El efectivo y la transferencia suman ${soles(manual)}, pero solo falta cobrar ${soles(falta)}. No incluyas el vuelto.`);
  }
}

// Agrega pagos a un pedido y devuelve lo que aún falta pagar.
export async function aplicarCobro(tx: Tx, pedidoId: number, remitente: string, total: number, c: Cobro) {
  await asociarYapes(tx, pedidoId, c.yapeIds);
  validarManual(total, sumaPagos(await tx.registroPago.findMany({ where: { pedidoId } })), c);
  await registrarManual(tx, pedidoId, remitente, 'Efectivo', c.efectivo);
  await registrarManual(tx, pedidoId, remitente, 'Transferencia', c.transferencia);
  const pagos = await tx.registroPago.findMany({ where: { pedidoId }, orderBy: { id: 'asc' } });
  return { pagos, saldo: Math.max(0, r2(total - sumaPagos(pagos))) };
}

const esYape = (p: PagoMin) => p.metodoPago.includes('Yape');

// Deja los pagos del pedido exactamente como indica el cobro (para corregir un error).
// Los Yapes quitados vuelven a quedar libres; el pago con tarjeta no se puede tocar.
export async function reemplazarCobro(tx: Tx, pedidoId: number, remitente: string, total: number, c: Cobro) {
  const actuales = await tx.registroPago.findMany({ where: { pedidoId }, orderBy: { fechaHora: 'asc' } });
  const yapes = actuales.filter(esYape);
  const quitar = yapes.filter((y) => !c.yapeIds.includes(y.id)).map((y) => y.id);
  if (quitar.length) await tx.registroPago.updateMany({ where: { id: { in: quitar } }, data: { pedidoId: null } });
  await asociarYapes(tx, pedidoId, c.yapeIds.filter((id) => !yapes.some((y) => y.id === id)));

  const manuales = (m: string) => actuales.filter((p) => p.metodoPago === m);
  const fijos = (await tx.registroPago.findMany({ where: { pedidoId } })).filter((p) => !['Efectivo', 'Transferencia'].includes(p.metodoPago));
  validarManual(total, sumaPagos(fijos), c);
  for (const [metodo, monto] of [['Efectivo', c.efectivo], ['Transferencia', c.transferencia]] as const) {
    const previos = manuales(metodo);
    if (sumaPagos(previos) === monto) continue;
    // Se rehace el registro con el monto correcto, conservando la fecha del cobro original
    await tx.registroPago.deleteMany({ where: { id: { in: previos.map((p) => p.id) } } });
    await registrarManual(tx, pedidoId, remitente, metodo, monto, previos[0]?.fechaHora);
  }
  const pagos = await tx.registroPago.findMany({ where: { pedidoId }, orderBy: { id: 'asc' } });
  return { pagos, saldo: Math.max(0, r2(total - sumaPagos(pagos))) };
}

// Mantiene el link de pago con el monto que falta, o lo anula si ya no se debe nada.
// Se llama ANTES de mover dinero: si el cliente está pagando en este instante, no se toca nada.
export async function congelarLink(tx: Tx, pedidoId: number) {
  const r = await tx.solicitudPago.updateMany({ where: { pedidoId, estado: 'PENDIENTE' }, data: { estado: 'ANULADO' } });
  const sol = await tx.solicitudPago.findUnique({ where: { pedidoId } });
  if (sol?.estado === 'PROCESANDO') throw new ReglaNegocioError('El cliente está pagando con tarjeta en este momento. Espera unos segundos.');
  return r.count > 0;
}
export async function reactivarLink(tx: Tx, pedidoId: number, estabaActivo: boolean, saldo: number) {
  if (estabaActivo && saldo > 0) await tx.solicitudPago.update({ where: { pedidoId }, data: { estado: 'PENDIENTE', monto: saldo } });
}
