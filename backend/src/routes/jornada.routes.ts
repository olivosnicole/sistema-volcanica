import { Router } from 'express';
import { prisma } from '../db';

const router = Router();

// Obtener el estado de una jornada específica
router.get('/:id/estado', async (req, res) => {
  const { id } = req.params;
  
  try {
    const jornada = await prisma.jornada.findUnique({
      where: { id: Number(id) },
      select: { estado: true, stockInicial: true } 
    });

    if (!jornada) {
      // Si no hay jornada, devolvemos un 200 con un indicador en lugar de 404 
      // para que el frontend no lance error en consola, sino que entienda que no hay turno.
      return res.json({ existe: false });
    }

    res.json({ existe: true, ...jornada });
  } catch (error) {
    console.error("Error al obtener estado de jornada:", error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

// ... (aquí pueden ir tus otras rutas POST, PUT para jornadas) ...

export default router;