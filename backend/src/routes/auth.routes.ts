import { Router } from 'express';
import { login, yo, cambiarPassword } from '../controllers/auth.controller';
import { listarUsuarios, crearUsuario, actualizarUsuario } from '../controllers/usuario.controller';
import { listarAuditoria } from '../controllers/auditoria.controller';
import { requireAuth, requireRol } from '../middleware/auth';

export const authRoutes = Router();
authRoutes.post('/login', login);
authRoutes.get('/me', requireAuth, yo);
authRoutes.put('/password', requireAuth, cambiarPassword);

export const usuarioRoutes = Router();
usuarioRoutes.get('/', listarUsuarios);
usuarioRoutes.post('/', crearUsuario);
usuarioRoutes.put('/:id', actualizarUsuario);

export const auditoriaRoutes = Router();
auditoriaRoutes.get('/', listarAuditoria);

export { requireRol };
