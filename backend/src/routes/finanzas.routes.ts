import { Router } from 'express';
import { requireRol } from '../middleware/auth';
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

// Empleados: el jefe puede listarlos (para asignar repartidor o lavador); solo el CEO los edita
export const empleadoRoutes = Router();
empleadoRoutes.get('/', requireRol('CEO', 'JEFE_PLANTA'), listarEmpleados);
empleadoRoutes.post('/', requireRol('CEO'), crearEmpleado);
empleadoRoutes.put('/:id', requireRol('CEO'), actualizarEmpleado);

// Planilla y estado de resultados: solo CEO
export const planillaRoutes = Router();
planillaRoutes.use(requireRol('CEO'));
planillaRoutes.get('/', obtenerPlanilla);
planillaRoutes.post('/pagar', pagarPlanilla);
planillaRoutes.delete('/:id', anularPagoPlanilla);

export const finanzasRoutes = Router();
finanzasRoutes.use(requireRol('CEO'));
finanzasRoutes.get('/resultados', estadoResultados);
