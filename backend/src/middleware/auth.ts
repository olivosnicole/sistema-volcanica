import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { PrismaClient, Rol } from '@prisma/client';

const prisma = new PrismaClient();

export interface UsuarioSesion {
  id: number;
  nombre: string;
  email: string;
  rol: Rol | 'APP';
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      usuario?: UsuarioSesion;
    }
  }
}

const secreto = () => {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('Falta JWT_SECRET en backend/.env');
  return s;
};

export const firmarToken = (u: { id: number; nombre: string; email: string; rol: Rol }) =>
  jwt.sign({ id: u.id, nombre: u.nombre, email: u.email, rol: u.rol }, secreto(), { expiresIn: '12h' });

// Exige sesión válida. Además verifica que el usuario siga activo en la base
// (si el CEO lo desactiva, pierde acceso aunque su token no haya vencido).
export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return res.status(401).json({ error: 'Inicia sesión para continuar' });
  try {
    const datos = jwt.verify(header.slice(7), secreto()) as UsuarioSesion;
    const u = await prisma.usuario.findUnique({ where: { id: datos.id }, select: { activo: true, rol: true, nombre: true, email: true } });
    if (!u || !u.activo) return res.status(401).json({ error: 'Tu usuario está desactivado' });
    req.usuario = { id: datos.id, nombre: u.nombre, email: u.email, rol: u.rol };
    next();
  } catch {
    return res.status(401).json({ error: 'Tu sesión expiró, vuelve a iniciar sesión' });
  }
}

// Exige uno de los roles indicados (usar después de requireAuth)
export const requireRol =
  (...roles: Rol[]) =>
  (req: Request, res: Response, next: NextFunction) => {
    const rol = req.usuario?.rol;
    if (!rol || rol === 'APP' || !roles.includes(rol)) {
      return res.status(403).json({ error: 'No tienes permiso para esta acción' });
    }
    next();
  };

// Para POST /api/pagos: acepta la app Android (header X-API-KEY) o un usuario con rol permitido.
export const appOUsuario =
  (...roles: Rol[]) =>
  (req: Request, res: Response, next: NextFunction) => {
    const clave = req.headers['x-api-key'];
    const esperada = process.env.YAPE_APP_KEY;
    if (clave && esperada && clave === esperada) {
      req.usuario = { id: 0, nombre: 'App Yape', email: '', rol: 'APP' };
      req.body = { ...req.body, origen: 'APP_ANDROID' };
      return next();
    }
    if (clave) return res.status(401).json({ error: 'Clave de la app inválida' });
    requireAuth(req, res, () => requireRol(...roles)(req, res, next));
  };

// ---------- Bitácora ----------

function describir(req: Request): string {
  const m = req.method;
  const p = req.originalUrl.split('?')[0].replace(/^\/api/, '');
  const b = req.body ?? {};
  const id = p.match(/\/(\d+)/)?.[1];

  const reglas: [RegExp, string, () => string][] = [
    [/^\/pedidos$/, 'POST', () => `Registró un pedido de ${b.cantidadSolicitada ?? '?'} bidones`],
    [/^\/pedidos\/\d+$/, 'PUT', () => `Editó el pedido #${id}`],
    [/^\/pedidos\/\d+\/en-ruta$/, 'PUT', () => `Envió el pedido #${id} a ruta`],
    [/^\/pedidos\/\d+\/completar$/, 'PUT', () => `Finalizó la entrega del pedido #${id} (${b.metodoPago ?? 'Efectivo'})`],
    [/^\/pedidos\/\d+\/cancelar$/, 'PUT', () => `Canceló el pedido #${id}`],
    [/^\/pedidos\/\d+\/link-pago$/, 'POST', () => `Generó link de pago del pedido #${id}`],
    [/^\/pedidos\/\d+\/cobrar$/, 'PUT', () => `Registró el cobro del pedido #${id} (${b.metodoPago ?? ''})`],
    [/^\/clientes$/, 'POST', () => `Registró al cliente "${b.nombre ?? ''}"`],
    [/^\/clientes\/\d+$/, 'PUT', () => `Editó al cliente #${id}`],
    [/^\/clientes\/\d+$/, 'DELETE', () => `Dio de baja al cliente #${id}`],
    [/^\/pagos$/, 'POST', () => `Registró un pago ${b.metodoPago ?? ''} de S/ ${Number(b.monto ?? 0).toFixed(2)}`],
    [/^\/inventario\/movimientos$/, 'POST', () => `Registró ${String(b.tipo ?? 'movimiento').toLowerCase().replace('_', ' ')}${b.cantidad ? ` de ${b.cantidad} bidones` : ''}`],
    [/^\/usuarios$/, 'POST', () => `Creó al usuario ${b.email ?? ''} (${b.rol ?? ''})`],
    [/^\/usuarios\/\d+$/, 'PUT', () => `Modificó al usuario #${id}`],
    [/^\/auth\/password$/, 'PUT', () => 'Cambió su contraseña'],
    [/^\/gastos$/, 'POST', () => `Registró el gasto "${b.descripcion ?? ''}" de S/ ${Number(b.monto ?? 0).toFixed(2)}`],
    [/^\/gastos\/copiar-fijos$/, 'POST', () => `Copió los gastos fijos al mes ${b.mes ?? ''}`],
    [/^\/gastos\/\d+$/, 'PUT', () => `Editó el gasto #${id}`],
    [/^\/gastos\/\d+$/, 'DELETE', () => `Eliminó el gasto #${id}`],
    [/^\/empleados$/, 'POST', () => `Registró al empleado "${b.nombre ?? ''}"`],
    [/^\/empleados\/\d+$/, 'PUT', () => `Editó al empleado #${id}`],
    [/^\/planilla\/pagar$/, 'POST', () => `Pagó la planilla ${b.mes ?? ''} del empleado #${b.empleadoId ?? ''}`],
    [/^\/planilla\/\d+$/, 'DELETE', () => `Anuló el pago de planilla del empleado #${id}`],
  ];
  for (const [re, metodo, texto] of reglas) if (metodo === m && re.test(p)) return texto();
  return `${m} ${p}`;
}

// Registra en la bitácora toda acción que modifica datos y termina bien.
export function auditar(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'GET' || req.method === 'OPTIONS') return next();
  const accion = describir(req); // se calcula antes, por si el handler modifica req.body
  res.on('finish', () => {
    if (res.statusCode >= 400 || !req.usuario) return;
    const u = req.usuario;
    prisma.auditoria
      .create({
        data: {
          usuarioId: u.id > 0 ? u.id : null,
          usuarioNombre: u.nombre,
          rol: u.rol,
          accion,
          metodo: req.method,
          ruta: req.originalUrl.split('?')[0],
          ip: req.ip ?? null,
        },
      })
      .catch((e) => console.error('No se pudo registrar en la bitácora:', e));
  });
  next();
}

export async function registrarEvento(u: { id: number; nombre: string; rol: string }, accion: string, req: Request) {
  await prisma.auditoria
    .create({
      data: { usuarioId: u.id, usuarioNombre: u.nombre, rol: u.rol, accion, metodo: req.method, ruta: req.originalUrl, ip: req.ip ?? null },
    })
    .catch(() => {});
}
