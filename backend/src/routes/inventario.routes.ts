import { Router } from 'express';
import { obtenerResumen, listarMovimientos, crearMovimiento } from '../controllers/inventario.controller';

const router = Router();

router.get('/resumen', obtenerResumen);
router.get('/movimientos', listarMovimientos);
router.post('/movimientos', crearMovimiento);

export default router;
