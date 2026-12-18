// Rutas PÚBLICAS de la pasarela (sin sesión): el cliente abre /pagar/:token y paga su pedido.
// Solo exponen lo mínimo del pedido y nunca reciben ni guardan números de tarjeta reales
// (con Culqi la tarjeta se tokeniza en el navegador; en modo DEMO solo se aceptan tarjetas de prueba).
import { Router, Request } from 'express';
import { PrismaClient } from '@prisma/client';
import { resumenMetodo } from '../services/cobro.service';
import { cobrar, llavePublica, PagoRechazado, TARJETAS_DEMO } from '../services/pasarela.service';

const prisma = new PrismaClient();
const router = Router();

// Límite simple de intentos de pago por IP: 10 cada 10 minutos
const intentosIp = new Map<string, { n: number; desde: number }>();
function demasiadosIntentos(req: Request) {
  const ip = req.ip ?? 'desconocida';
  const ahora = Date.now();
  const e = intentosIp.get(ip);
  if (!e || ahora - e.desde > 10 * 60 * 1000) {
    intentosIp.set(ip, { n: 1, desde: ahora });
    return false;
  }
  e.n++;
  return e.n > 10;
}

const buscar = (token: string) =>
  prisma.solicitudPago.findUnique({
    where: { token },
    include: { pedido: { include: { cliente: { select: { nombre: true } } } } },
  });

// GET /api/pago-publico/:token
router.get('/:token', async (req, res) => {
  const s = await buscar(req.params.token);
  if (!s || s.estado === 'ANULADO') return res.status(404).json({ error: 'Este link de pago no existe o fue anulado.' });
  const p = s.pedido;
  res.json({
    estado: s.estado === 'PENDIENTE' && s.expiraEn < new Date() ? 'VENCIDO' : s.estado,
    monto: Number(s.monto),
    abonado: s.estado === 'PAGADO' ? 0 : Math.max(0, Number(p.montoTotal ?? 0) - Number(s.monto)), // parte ya pagada por otro medio
    pedido: {
      id: p.id,
      cliente: p.cliente.nombre,
      fecha: p.fechaCompletado ?? p.fechaCreacion,
      bidones: p.cantidadEntregada ?? p.cantidadSolicitada,
      envasesNuevos: p.envasesNuevosVendidos,
      precioRecarga: Number(p.precioUnitarioRecarga),
      precioEnvase: Number(p.precioUnitarioEnvase),
    },
    proveedor: s.proveedor,
    llavePublica: s.proveedor === 'CULQI' ? llavePublica() : null,
    pagadoEn: s.pagadoEn,
    operacion: s.estado === 'PAGADO' ? s.cargoId : null,
    expiraEn: s.expiraEn,
    tarjetasDemo: s.proveedor === 'DEMO' ? TARJETAS_DEMO : undefined,
  });
});

// POST /api/pago-publico/:token/pagar  { email, tokenCulqi? , tarjetaDemo? }
router.post('/:token/pagar', async (req, res) => {
  if (demasiadosIntentos(req)) return res.status(429).json({ error: 'Demasiados intentos. Espera unos minutos.' });
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Ingresa un correo válido para tu comprobante.' });

  const s = await buscar(req.params.token);
  if (!s || s.estado === 'ANULADO') return res.status(404).json({ error: 'Este link de pago no existe o fue anulado.' });
  if (s.estado === 'PAGADO') return res.status(400).json({ error: 'Este pedido ya fue pagado.' });
  if (s.expiraEn < new Date()) return res.status(400).json({ error: 'Este link venció. Pide uno nuevo a Volcánica.' });

  // Bloqueo: solo una petición puede pasar de PENDIENTE a PROCESANDO (evita cobrar dos veces)
  const tomado = await prisma.solicitudPago.updateMany({
    where: { id: s.id, estado: 'PENDIENTE' },
    data: { estado: 'PROCESANDO', intentos: { increment: 1 } },
  });
  if (tomado.count === 0) return res.status(409).json({ error: 'El pago ya se está procesando. Recarga la página en unos segundos.' });

  // El monto se lee después del bloqueo: pudo bajar si el cliente abonó una parte por otro medio
  const monto = Number((await prisma.solicitudPago.findUniqueOrThrow({ where: { id: s.id } })).monto);
  let cargoId: string;
  try {
    cargoId = await cobrar(s.proveedor as 'CULQI' | 'DEMO', {
      monto,
      email,
      descripcion: `Volcánica - Pedido #${s.pedidoId}`,
      pedidoId: s.pedidoId,
      tokenCulqi: req.body?.tokenCulqi,
      tarjetaDemo: req.body?.tarjetaDemo,
    });
  } catch (e) {
    const msg = e instanceof PagoRechazado ? e.message : 'No se pudo conectar con la pasarela. Inténtalo de nuevo.';
    if (!(e instanceof PagoRechazado)) console.error(e);
    await prisma.solicitudPago.update({ where: { id: s.id }, data: { estado: 'PENDIENTE', ultimoError: msg } });
    return res.status(402).json({ error: msg });
  }

  // Cargo aprobado: registrar en Caja y enlazar al pedido
  try {
    await prisma.$transaction(async (tx) => {
      const pago = await tx.registroPago.create({
        data: {
          monto,
          metodoPago: 'Tarjeta',
          numeroOperacion: cargoId,
          remitente: s.pedido.cliente.nombre,
          origen: 'PASARELA',
          pedidoId: s.pedidoId,
        },
      });
      await tx.solicitudPago.update({
        where: { id: s.id },
        data: { estado: 'PAGADO', cargoId, email, pagadoEn: new Date(), pagoId: pago.id, ultimoError: null },
      });
      const pagos = await tx.registroPago.findMany({ where: { pedidoId: s.pedidoId } });
      await tx.pedido.update({ where: { id: s.pedidoId }, data: { metodoPago: resumenMetodo(pagos, 'Tarjeta') } });
      await tx.auditoria.create({
        data: {
          usuarioNombre: 'Pasarela de pago',
          rol: 'PASARELA',
          accion: `Cobró S/ ${monto.toFixed(2)} con tarjeta del pedido #${s.pedidoId} (${cargoId})`,
          metodo: 'POST',
          ruta: '/api/pago-publico',
          ip: req.ip ?? null,
        },
      });
    });
  } catch (e) {
    // El cargo SÍ se hizo: se deja constancia para conciliarlo a mano
    console.error(`¡ATENCIÓN! Cargo ${cargoId} aprobado pero no se pudo registrar el pedido #${s.pedidoId}:`, e);
    await prisma.solicitudPago.update({
      where: { id: s.id },
      data: { estado: 'PAGADO', cargoId, email, pagadoEn: new Date(), ultimoError: 'Cargo aprobado; revisar registro en Caja' },
    });
  }

  res.json({ ok: true, operacion: cargoId });
});

export default router;
