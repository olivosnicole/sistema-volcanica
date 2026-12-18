import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// 1. Recibir pago (Webhook para la App Android o Ingreso Manual)
export const registrarPago = async (req: Request, res: Response): Promise<void> => {
  try {
    const { monto, metodoPago, numeroOperacion, remitente, origen, entregaId } = req.body;

    // Validación básica: Si es Yape/Plin, idealmente debería tener número de operación
    if (numeroOperacion) {
      const existePago = await prisma.registroPago.findUnique({
        where: { numeroOperacion }
      });

      if (existePago) {
        res.status(400).json({ error: 'Este número de operación ya fue registrado.' });
        return;
      }
    }

    const nuevoPago = await prisma.registroPago.create({
      data: {
        monto: Number(monto),
        metodoPago,
        numeroOperacion: numeroOperacion || null,
        remitente: remitente || null,
        // Solo la app (con su clave) puede marcar un pago como automático
        origen: req.usuario?.rol === 'APP' ? 'APP_ANDROID' : (origen === 'APP_ANDROID' || origen === 'PEDIDO' ? 'PANEL_WEB' : origen || 'PANEL_WEB'),
        entregaId: entregaId ? Number(entregaId) : null
      }
    });

    res.status(201).json(nuevoPago);
  } catch (error) {
    console.error("Error al registrar pago:", error);
    res.status(500).json({ error: 'Error interno al registrar el pago' });
  }
};

// 2. Obtener historial de pagos para el Dashboard (Ordenados por fecha)
export const obtenerPagosRecientes = async (req: Request, res: Response): Promise<void> => {
  try {
    const pagos = await prisma.registroPago.findMany({
      orderBy: { fechaHora: 'desc' },
      take: 1000, // La pantalla de Caja los muestra por páginas
      include: { pedido: { select: { id: true, cliente: { select: { nombre: true } } } } }
    });
    
    res.json(pagos);
  } catch (error) {
    console.error("Error al obtener pagos:", error);
    res.status(500).json({ error: 'Error al cargar el historial de pagos' });
  }
};