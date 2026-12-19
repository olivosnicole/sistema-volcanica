import fs from 'fs';
import path from 'path';
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import clienteRoutes from './routes/cliente.routes';
import jornadaRoutes from './routes/jornada.routes';
import pagoRoutes from './routes/pago.routes';
import pedidoRoutes from './routes/pedido.routes';
import inventarioRoutes from './routes/inventario.routes';
import dashboardRoutes from './routes/dashboard.routes';
import { authRoutes, usuarioRoutes, auditoriaRoutes } from './routes/auth.routes';
import { gastoRoutes, empleadoRoutes, asistenciaRoutes, planillaRoutes, finanzasRoutes } from './routes/finanzas.routes';
import reportesRoutes from './routes/reportes.routes';
import deudasRoutes from './routes/deudas.routes';
import direccionRoutes from './routes/direccion.routes';
import pagoPublicoRoutes from './routes/pagoPublico.routes';
import { prisma } from './db';
import { requireAuth, requireRol, appOUsuario, auditar } from './middleware/auth';

dotenv.config();

const app = express();
const port = process.env.PORT || 3000;

const enProduccion = process.env.NODE_ENV === 'production';

// En la nube las peticiones llegan por un proxy: así req.ip es la del visitante (bitácora y límites de intentos)
if (enProduccion) app.set('trust proxy', true);
// En producción el panel y la API comparten dirección: ninguna otra web necesita acceso.
// CORS_ORIGIN permite indicar otra, si algún día el panel se publica aparte.
app.use(cors({ origin: process.env.CORS_ORIGIN?.split(',').map((o) => o.trim()) ?? !enProduccion }));
app.use(express.json());

// Lo consulta el hosting para saber si el sistema está vivo. Incluye la base de datos.
app.get('/api/salud', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ ok: true });
  } catch {
    res.status(503).json({ ok: false, error: 'Sin conexión a la base de datos' });
  }
});

// ---------- Permisos por rol ----------
// CEO: todo | JEFE_PLANTA: operación diaria | OPERARIO: solo Control de Bidones
const gestion = [requireAuth, requireRol('CEO', 'JEFE_PLANTA'), auditar];
const soloCeo = [requireAuth, requireRol('CEO'), auditar];
const todos = [requireAuth, requireRol('CEO', 'JEFE_PLANTA', 'OPERARIO'), auditar];

app.use('/api/auth', auditar, authRoutes);
// Pasarela: página pública de pago del cliente (sin sesión, acceso por token del link)
app.use('/api/pago-publico', pagoPublicoRoutes);

// La app Android registra Yapes con su clave (X-API-KEY); el resto de /pagos exige sesión
app.use(
  '/api/pagos',
  (req, res, next) =>
    req.method === 'POST' && req.path === '/'
      ? appOUsuario('CEO', 'JEFE_PLANTA')(req, res, () => auditar(req, res, next))
      : requireAuth(req, res, () => requireRol('CEO', 'JEFE_PLANTA')(req, res, () => auditar(req, res, next))),
  pagoRoutes
);
// La app Android usa esto para "Probar conexión": confirma que el servidor responde y la clave es válida
app.get('/api/app/ping', appOUsuario('CEO', 'JEFE_PLANTA'), (_req, res) => {
  res.json({ ok: true, servidor: 'Volcánica', hora: new Date().toISOString() });
});

app.use('/api/clientes', ...gestion, clienteRoutes);
app.use('/api/pedidos', ...gestion, pedidoRoutes);
app.use('/api/deudas', ...gestion, deudasRoutes);
// Solo consulta el mapa, no modifica datos: no va a la bitácora
app.use('/api/direcciones', requireAuth, requireRol('CEO', 'JEFE_PLANTA'), direccionRoutes);
app.use('/api/jornadas', ...gestion, jornadaRoutes);
app.use('/api/dashboard', ...gestion, dashboardRoutes);
app.use('/api/inventario', ...todos, inventarioRoutes); // el controlador limita qué registra el operario
app.use('/api/usuarios', ...soloCeo, usuarioRoutes);
// Finanzas: cada router aplica su propio control de rol
app.use('/api/gastos', requireAuth, auditar, gastoRoutes);
app.use('/api/empleados', requireAuth, auditar, empleadoRoutes);
app.use('/api/asistencia', requireAuth, auditar, asistenciaRoutes);
app.use('/api/planilla', requireAuth, auditar, planillaRoutes);
app.use('/api/finanzas', requireAuth, auditar, finanzasRoutes);
// Reportes PDF/Excel: el router valida el rol según el tipo de reporte
app.use('/api/reportes', requireAuth, reportesRoutes);
app.use('/api/auditoria', ...soloCeo, auditoriaRoutes);

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

// Instalador de la app Android: se abre desde el celular en /app
const APK = path.join(__dirname, '..', '..', 'android', 'release', 'VolcanicaYape-1.0.apk');
app.get('/app', (_req, res) => {
  if (!fs.existsSync(APK)) return res.status(404).send('El instalador no está disponible');
  res.type('application/vnd.android.package-archive').set('Cache-Control', 'no-cache').download(APK, 'VolcanicaYape.apk');
});

// Panel web compilado (frontend/dist): en producción lo entrega este mismo servidor
const PANEL = path.join(__dirname, '..', '..', 'frontend', 'dist');
if (enProduccion && fs.existsSync(path.join(PANEL, 'index.html'))) {
  // Los archivos de /assets cambian de nombre en cada versión: el navegador puede guardarlos
  app.use('/assets', express.static(path.join(PANEL, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
  app.use(express.static(PANEL, { index: false }));
  // Cualquier otra dirección (/pedidos, /pagar/…) la resuelve el panel
  app.get(/.*/, (_req, res) => {
    res.set('Cache-Control', 'no-cache').sendFile(path.join(PANEL, 'index.html'));
  });
}

app.listen(port, () => {
  console.log(`Servidor corriendo en http://localhost:${port}`);
});
