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

export const createCliente = async (req: Request, res: Response): Promise<void> => {
  try {
    const { nombre, direccion, telefono, tipo, rutaId } = req.body;
    
    if (!nombre || !direccion || !telefono || !tipo) {
       res.status(400).json({ error: 'Todos los campos son obligatorios' });
       return;
    }

    const nuevoCliente = await prisma.cliente.create({
      data: { nombre, direccion, telefono, tipo, rutaId }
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
      data: { nombre, direccion, telefono, tipo }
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