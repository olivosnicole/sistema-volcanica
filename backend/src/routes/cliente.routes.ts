import { Router } from 'express';
import { getClientes, createCliente, updateCliente, deleteCliente } from '../controllers/cliente.controller';
import { prisma } from '../db';

const router = Router();

router.get('/buscar', async (req, res) => {
  const { q } = req.query;
  
  if (!q || typeof q !== 'string') {
    return res.status(400).json({ error: 'Término de búsqueda requerido' });
  }

  try {
    const clientes = await prisma.cliente.findMany({
      where: {
        OR: [
          { nombre: { contains: q, mode: 'insensitive' } },
          { telefono: { contains: q } }
        ],
        activo: true
      },
      orderBy: { id: 'desc' }, 
      take: 5 
    });
    res.json(clientes);
  } catch (error) {
    console.error("Error buscando clientes:", error);
    res.status(500).json({ error: 'Error al buscar clientes' });
  }
});

router.get('/', getClientes);
router.post('/', createCliente);
router.delete('/:id', deleteCliente);
router.put('/:id', updateCliente);

export default router;