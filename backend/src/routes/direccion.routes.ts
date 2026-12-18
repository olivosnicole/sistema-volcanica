import { Router } from 'express';
import { buscarDireccion, ServicioMapaError } from '../services/direccion.service';

const router = Router();

// POST /api/direcciones/validar { direccion }  -> { resultados: Lugar[] }
router.post('/validar', async (req, res) => {
  const direccion = String(req.body?.direccion ?? '').trim();
  if (direccion.length < 4 || direccion.length > 200) return res.status(400).json({ error: 'Escribe una dirección más completa' });
  try {
    res.json({ resultados: await buscarDireccion(direccion) });
  } catch (e) {
    if (e instanceof ServicioMapaError) return res.status(503).json({ error: e.message });
    throw e;
  }
});

export default router;
