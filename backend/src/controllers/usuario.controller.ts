import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { PrismaClient, Rol } from '@prisma/client';

const prisma = new PrismaClient();
const ROLES: Rol[] = ['CEO', 'JEFE_PLANTA', 'OPERARIO'];
const emailValido = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

const seleccion = { id: true, nombre: true, email: true, rol: true, activo: true, creadoEn: true, ultimoAcceso: true } as const;

// GET /api/usuarios
export const listarUsuarios = async (_req: Request, res: Response) => {
  const usuarios = await prisma.usuario.findMany({ select: seleccion, orderBy: [{ activo: 'desc' }, { nombre: 'asc' }] });
  res.json(usuarios);
};

// POST /api/usuarios  { nombre, email, password, rol }
export const crearUsuario = async (req: Request, res: Response) => {
  const nombre = String(req.body?.nombre ?? '').trim();
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  const rol = req.body?.rol as Rol;

  if (!nombre) return res.status(400).json({ error: 'El nombre es obligatorio' });
  if (!emailValido(email)) return res.status(400).json({ error: 'Correo inválido' });
  if (password.length < 8) return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres' });
  if (!ROLES.includes(rol)) return res.status(400).json({ error: 'Rol inválido' });
  if (await prisma.usuario.findUnique({ where: { email } })) return res.status(400).json({ error: 'Ya existe un usuario con ese correo' });

  const u = await prisma.usuario.create({
    data: { nombre, email, rol, password: await bcrypt.hash(password, 10) },
    select: seleccion,
  });
  res.status(201).json(u);
};

// PUT /api/usuarios/:id  { nombre?, rol?, activo?, password? }
export const actualizarUsuario = async (req: Request, res: Response) => {
  const id = Number(req.params.id);
  const actual = await prisma.usuario.findUnique({ where: { id } });
  if (!actual) return res.status(404).json({ error: 'Usuario no encontrado' });

  const data: { nombre?: string; rol?: Rol; activo?: boolean; password?: string } = {};
  if (req.body?.nombre !== undefined) {
    const n = String(req.body.nombre).trim();
    if (!n) return res.status(400).json({ error: 'El nombre es obligatorio' });
    data.nombre = n;
  }
  if (req.body?.rol !== undefined) {
    if (!ROLES.includes(req.body.rol)) return res.status(400).json({ error: 'Rol inválido' });
    data.rol = req.body.rol;
  }
  if (req.body?.activo !== undefined) data.activo = Boolean(req.body.activo);
  if (req.body?.password) {
    if (String(req.body.password).length < 8) return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres' });
    data.password = await bcrypt.hash(String(req.body.password), 10);
  }

  // Siempre debe quedar al menos un CEO activo (si no, nadie podría administrar usuarios)
  const dejaDeSerCeoActivo = actual.rol === 'CEO' && actual.activo && (data.rol && data.rol !== 'CEO' || data.activo === false);
  if (dejaDeSerCeoActivo) {
    const ceos = await prisma.usuario.count({ where: { rol: 'CEO', activo: true } });
    if (ceos <= 1) return res.status(400).json({ error: 'Debe quedar al menos un CEO activo' });
  }
  if (id === req.usuario?.id && data.activo === false) {
    return res.status(400).json({ error: 'No puedes desactivar tu propio usuario' });
  }

  const u = await prisma.usuario.update({ where: { id }, data, select: seleccion });
  res.json(u);
};
