import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import { registrarPago, obtenerPagosRecientes } from '../controllers/pago.controller';

const router = Router();
const prisma = new PrismaClient()

router.get('/yape-pendientes', async (req, res) => {
  try {
    const pagos = await prisma.registroPago.findMany({
      where: {
        metodoPago: { contains: 'Yape' },
        pedidoId: null // Solo trae los que están "libres"
      },
      orderBy: { fechaHora: 'desc' },
      take: 50 // Los más recientes
    });
    res.json(pagos);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener pagos de Yape' });
  }
});

router.post('/', registrarPago);
router.get('/', obtenerPagosRecientes);

export default router;