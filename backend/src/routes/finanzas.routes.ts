import { Router } from 'express';
import { requireRol } from '../middleware/auth';
import { listarAsistencia, marcarAsistencia } from '../controllers/asistencia.controller';
import {
  listarGastos, crearGasto, actualizarGasto, eliminarGasto, copiarFijos,
  listarEmpleados, crearEmpleado, actualizarEmpleado,
  obtenerPlanilla, pagarPlanilla, anularPagoPlanilla,
  estadoResultados,
} from '../controllers/finanzas.controller';

// Todas estas rutas ya pasan por requireAuth + auditar en index.ts

// Gastos: CEO y Jefe de Planta
export const gastoRoutes = Router();
gastoRoutes.use(requireRol('CEO', 'JEFE_PLANTA'));
gastoRoutes.get('/', listarGastos);
gastoRoutes.post('/', crearGasto);
gastoRoutes.post('/copiar-fijos', copiarFijos);
gastoRoutes.put('/:id', actualizarGasto);
gastoRoutes.delete('/:id', eliminarGasto);

// Personal: el jefe registra operarios y repartidores; los pagos, los jefes y los accesos solo los toca el CEO
export const empleadoRoutes = Router();
empleadoRoutes.get('/', requireRol('CEO', 'JEFE_PLANTA'), listarEmpleados);
empleadoRoutes.post('/', requireRol('CEO', 'JEFE_PLANTA'), crearEmpleado);
empleadoRoutes.put('/:id', requireRol('CEO', 'JEFE_PLANTA'), actualizarEmpleado);

// Asistencia diaria (base del pago por día)
export const asistenciaRoutes = Router();
asistenciaRoutes.use(requireRol('CEO', 'JEFE_PLANTA'));
asistenciaRoutes.get('/', listarAsistencia);
asistenciaRoutes.put('/', marcarAsistencia);

// Planilla y estado de resultados: solo CEO
export const planillaRoutes = Router();
planillaRoutes.use(requireRol('CEO'));
planillaRoutes.get('/', obtenerPlanilla);
planillaRoutes.post('/pagar', pagarPlanilla);
planillaRoutes.delete('/:id', anularPagoPlanilla);

export const finanzasRoutes = Router();
finanzasRoutes.use(requireRol('CEO'));
finanzasRoutes.get('/resultados', estadoResultados);
