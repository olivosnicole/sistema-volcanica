import { Request, Response } from 'express';
import { prisma } from '../db';


// 1. Jefe de Planta asigna los bidones al repartidor al inicio del día
export const iniciarJornada = async (req: Request, res: Response): Promise<void> => {
  try {
    const { usuarioId, stockInicial } = req.body;

    // Verificar si el repartidor ya tiene una jornada en curso
    const jornadaActiva = await prisma.jornada.findFirst({
      where: { usuarioId: Number(usuarioId), estado: 'EN_CURSO' }
    });

    if (jornadaActiva) {
      res.status(400).json({ error: 'El repartidor ya tiene una ruta en curso.' });
      return;
    }

    const nuevaJornada = await prisma.jornada.create({
      data: { usuarioId: Number(usuarioId), stockInicial: Number(stockInicial) }
    });

    res.status(201).json(nuevaJornada);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al iniciar la jornada' });
  }
};

// 2. Repartidor registra una entrega en un cliente
export const registrarEntrega = async (req: Request, res: Response): Promise<void> => {
  try {
    const { jornadaId, clienteId, cantidadEntregada, envasesRecuperados, metodoPago, montoPagado } = req.body;

    const entrega = await prisma.entrega.create({
      data: {
        jornadaId: Number(jornadaId),
        clienteId: Number(clienteId),
        cantidadEntregada: Number(cantidadEntregada),
        envasesRecuperados: Number(envasesRecuperados),
        metodoPago,
        montoPagado: Number(montoPagado)
      }
    });

    res.status(201).json(entrega);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al registrar la entrega' });
  }
};

// 3. Jefe de Planta visualiza el estado en tiempo real (Bidones restantes y vacíos)
export const obtenerEstadoJornada = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const jornada = await prisma.jornada.findUnique({
      where: { id: Number(id) },
      include: { entregas: true, repartidor: { select: { nombre: true } } }
    });

    if (!jornada) {
      res.status(404).json({ error: 'Jornada no encontrada' });
      return;
    }

    // Lógica de cálculo de inventario en tiempo real
    const totalEntregados = jornada.entregas.reduce((acc, curr) => acc + curr.cantidadEntregada, 0);
    const totalRecuperados = jornada.entregas.reduce((acc, curr) => acc + curr.envasesRecuperados, 0);
    const stockActual = jornada.stockInicial - totalEntregados;

    res.json({
      jornada: {
        id: jornada.id,
        repartidor: jornada.repartidor.nombre,
        estado: jornada.estado,
        stockInicial: jornada.stockInicial,
        gastosRuta: jornada.gastosRuta
      },
      inventario: {
        stockActualLlenos: stockActual,
        bidonesVaciosRecuperados: totalRecuperados,
        bidonesFaltantes: totalEntregados - totalRecuperados // Merma/Deuda del cliente
      },
      historialEntregas: jornada.entregas
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener el estado de la jornada' });
  }
};