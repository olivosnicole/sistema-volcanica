// PASARELA DE PAGO
// Proveedor real: Culqi (Perú). Se activa al definir CULQI_PUBLIC_KEY y CULQI_SECRET_KEY en .env
// (usa las llaves de prueba pk_test_/sk_test_ del panel de Culqi para no mover dinero real).
// Sin llaves funciona en modo DEMO: solo acepta tarjetas de prueba y no cobra nada.
import crypto from 'crypto';
import { Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

export type Proveedor = 'CULQI' | 'DEMO';
const DIAS_VIGENCIA = 7;

export const proveedorActivo = (): Proveedor =>
  process.env.CULQI_PUBLIC_KEY && process.env.CULQI_SECRET_KEY ? 'CULQI' : 'DEMO';

export const llavePublica = () => (proveedorActivo() === 'CULQI' ? process.env.CULQI_PUBLIC_KEY! : null);

// Tarjetas aceptadas en modo DEMO (nunca se guardan ni se envían a terceros)
export const TARJETAS_DEMO = {
  aprobada: '4111111111111111',
  rechazada: '4000000000000002',
};

export class PagoRechazado extends Error {}

// Crea (o renueva si venció o fue anulado) el link de pago de un pedido
export async function crearSolicitud(db: Db, pedidoId: number, monto: number) {
  const token = crypto.randomBytes(18).toString('base64url');
  const expiraEn = new Date(Date.now() + DIAS_VIGENCIA * 864e5);
  const existente = await db.solicitudPago.findUnique({ where: { pedidoId } });
  if (existente) {
    if (existente.estado === 'PAGADO') return existente;
    return db.solicitudPago.update({
      where: { id: existente.id },
      data: { token, expiraEn, monto, estado: 'PENDIENTE', proveedor: proveedorActivo(), ultimoError: null },
    });
  }
  return db.solicitudPago.create({ data: { token, pedidoId, monto, expiraEn, proveedor: proveedorActivo() } });
}

interface DatosCobro {
  monto: number;
  email: string;
  descripcion: string;
  pedidoId: number;
  tokenCulqi?: string; // token de tarjeta generado por Culqi Checkout en el navegador
  tarjetaDemo?: string; // solo modo DEMO
}

// Ejecuta el cargo. Devuelve el id del cargo o lanza PagoRechazado con un mensaje para el cliente.
export async function cobrar(proveedor: Proveedor, d: DatosCobro): Promise<string> {
  if (proveedor === 'DEMO') {
    const num = (d.tarjetaDemo ?? '').replace(/\D/g, '');
    if (num === TARJETAS_DEMO.rechazada) throw new PagoRechazado('Tarjeta rechazada por el banco (fondos insuficientes).');
    if (num !== TARJETAS_DEMO.aprobada) {
      throw new PagoRechazado('Modo demostración: usa la tarjeta de prueba 4111 1111 1111 1111.');
    }
    return `DEMO-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  }

  if (!d.tokenCulqi) throw new PagoRechazado('No se recibieron los datos de la tarjeta.');
  const res = await fetch('https://api.culqi.com/v2/charges', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.CULQI_SECRET_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      amount: Math.round(d.monto * 100), // Culqi trabaja en céntimos
      currency_code: 'PEN',
      email: d.email,
      source_id: d.tokenCulqi,
      description: d.descripcion.slice(0, 80),
      metadata: { pedido_id: String(d.pedidoId) },
    }),
  });
  const body = (await res.json().catch(() => ({}))) as { id?: string; object?: string; user_message?: string; merchant_message?: string };
  if (!res.ok || body.object === 'error' || !body.id) {
    console.error('Culqi rechazó el cargo:', res.status, body.merchant_message ?? body);
    throw new PagoRechazado(body.user_message || 'No se pudo procesar el pago con la tarjeta.');
  }
  return body.id;
}
