import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { prisma } from '../db';
import { firmarToken, registrarEvento } from '../middleware/auth';


// Bloqueo simple contra fuerza bruta: 5 intentos fallidos por email => 10 minutos de espera
const intentos = new Map<string, { fallos: number; hasta: number }>();
const MAX_FALLOS = 5;
const BLOQUEO_MS = 10 * 60 * 1000;

// Contraseñas iniciales del README: son públicas, así que en internet no se aceptan
const INICIALES = new Set(['Volcanica-CEO-2026', 'Volcanica-Jefe-2026', 'Volcanica-Oper-2026']);

const publico = (u: { id: number; nombre: string; email: string; rol: string }) => ({
  id: u.id,
  nombre: u.nombre,
  email: u.email,
  rol: u.rol,
});

// POST /api/auth/login
export const login = async (req: Request, res: Response) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  if (!email || !password) return res.status(400).json({ error: 'Ingresa tu correo y contraseña' });

  if (process.env.NODE_ENV === 'production' && INICIALES.has(password)) {
    return res.status(403).json({ error: 'Esa es una contraseña inicial y es pública. Cámbiala antes de publicar el sistema.' });
  }

  const estado = intentos.get(email);
  if (estado && estado.hasta > Date.now()) {
    const min = Math.ceil((estado.hasta - Date.now()) / 60000);
    return res.status(429).json({ error: `Demasiados intentos. Espera ${min} min e inténtalo otra vez.` });
  }

  const u = await prisma.usuario.findUnique({ where: { email } });
  const ok = u && u.activo && (await bcrypt.compare(password, u.password));

  if (!ok) {
    // Si hubo un bloqueo que ya venció, se empieza de cero
    const previos = estado && estado.hasta === 0 ? estado.fallos : 0;
    const fallos = previos + 1;
    intentos.set(email, { fallos, hasta: fallos >= MAX_FALLOS ? Date.now() + BLOQUEO_MS : 0 });
    // Mismo mensaje para usuario inexistente o clave errada: no revela qué correos existen
    return res.status(401).json({ error: 'Correo o contraseña incorrectos' });
  }

  intentos.delete(email);
  await prisma.usuario.update({ where: { id: u.id }, data: { ultimoAcceso: new Date() } });
  await registrarEvento(u, 'Inició sesión', req);
  res.json({ token: firmarToken(u), usuario: publico(u) });
};

// GET /api/auth/me
export const yo = async (req: Request, res: Response) => {
  res.json(req.usuario);
};

// PUT /api/auth/password  { actual, nueva }
export const cambiarPassword = async (req: Request, res: Response) => {
  const { actual, nueva } = req.body ?? {};
  if (typeof nueva !== 'string' || nueva.length < 8) {
    return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 8 caracteres' });
  }
  const u = await prisma.usuario.findUnique({ where: { id: req.usuario!.id } });
  if (!u || !(await bcrypt.compare(String(actual ?? ''), u.password))) {
    return res.status(400).json({ error: 'La contraseña actual no es correcta' });
  }
  await prisma.usuario.update({ where: { id: u.id }, data: { password: await bcrypt.hash(nueva, 10) } });
  res.json({ message: 'Contraseña actualizada' });
};
