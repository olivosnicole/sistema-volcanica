import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export const getClientes = async (req: Request, res: Response): Promise<void> => {
  try {
    const clientes = await prisma.cliente.findMany({
      where: { activo: true },
      include: { ruta: true },
      orderBy: { id: 'desc' } // <-- ORDENAR DEL MÁS RECIENTE AL MÁS ANTIGUO
    });
    res.json(clientes);
  } catch (error) {
    res.status(500).json({ error: 'Error al obtener clientes' });
  }
};

// Ubicación confirmada en el mapa. Si no llega completa y válida, el cliente queda "sin validar".
function leerUbicacion(b: Record<string, unknown>) {
  const lat = Number(b.latitud);
  const lng = Number(b.longitud);
  const ok = b.latitud != null && b.longitud != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
  return ok
    ? { latitud: lat, longitud: lng, direccionMapa: b.direccionMapa ? String(b.direccionMapa).slice(0, 300) : null }
    : { latitud: null, longitud: null, direccionMapa: null };
}

export const createCliente = async (req: Request, res: Response): Promise<void> => {
  try {
    const { nombre, direccion, telefono, tipo, rutaId } = req.body;
    
    if (!nombre || !direccion || !telefono || !tipo) {
       res.status(400).json({ error: 'Todos los campos son obligatorios' });
       return;
    }

    const nuevoCliente = await prisma.cliente.create({
      data: { nombre, direccion, telefono, tipo, rutaId, ...leerUbicacion(req.body) }
    });
    res.status(201).json(nuevoCliente);
  } catch (error) {
    res.status(500).json({ error: 'Error al crear cliente' });
  }
};

export const updateCliente = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const { nombre, direccion, telefono, tipo } = req.body;
    
    const clienteActualizado = await prisma.cliente.update({
      where: { id: Number(id) },
      data: { nombre, direccion, telefono, tipo, ...leerUbicacion(req.body) }
    });
    
    res.json(clienteActualizado);
  } catch (error) {
    console.error("Error al actualizar cliente:", error);
    res.status(500).json({ error: 'Error interno al actualizar el cliente' });
  }
};

export const deleteCliente = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    
    // Baja lógica: se conserva el historial de pedidos y pagos del cliente
    const activos = await prisma.pedido.count({
      where: { clienteId: Number(id), estado: { in: ['PENDIENTE', 'EN_RUTA'] } }
    });
    if (activos > 0) {
      res.status(400).json({ error: 'El cliente tiene pedidos pendientes o en ruta. Complétalos o cancélalos primero.' });
      return;
    }

    await prisma.cliente.update({
      where: { id: Number(id) },
      data: { activo: false }
    });

    res.json({ message: 'Cliente dado de baja correctamente' });
  } catch (error) {
    console.error("Error al eliminar cliente:", error);
    res.status(500).json({ error: 'Error interno al eliminar el cliente' });
  }
};