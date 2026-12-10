import { Router } from 'express';
import { PrismaClient } from '@prisma/client';
import {
  ReglaNegocioError,
  despacharPedido,
  cerrarEntrega,
  retornarPedidoCancelado,
} from '../services/inventario.service';

const router = Router();
const prisma = new PrismaClient();

// Crear un nuevo pedido
router.post('/', async (req, res) => {
  const { clienteId, cantidadSolicitada, precioUnitarioRecarga } = req.body;
  try {
    const nuevoPedido = await prisma.pedido.create({
      data: {
        clienteId: Number(clienteId),
        cantidadSolicitada: Number(cantidadSolicitada),
        precioUnitarioRecarga: Number(precioUnitarioRecarga),
        estado: 'PENDIENTE'
      },
      include: { cliente: true }
    });
    res.status(201).json(nuevoPedido);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al crear el pedido' });
  }
});

// Obtener todos los pedidos (Para el tablero Kanban)
router.get('/', async (req, res) => {
  try {
    const pedidos = await prisma.pedido.findMany({
      include: { cliente: true, repartidor: { select: { id: true, nombre: true } } },
      orderBy: { fechaCreacion: 'desc' }
    });
    res.json(pedidos);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener pedidos' });
  }
});

// ACTUALIZAR PEDIDO (Editar cantidad o precio)
router.put('/:id', async (req, res) => {
  const { id } = req.params;
  const { cantidadSolicitada, precioUnitarioRecarga } = req.body;
  try {
    const pedidoActualizado = await prisma.pedido.update({
      where: { id: Number(id) },
      data: {
        cantidadSolicitada: Number(cantidadSolicitada),
        precioUnitarioRecarga: Number(precioUnitarioRecarga)
      }
    });
    res.json(pedidoActualizado);
  } catch (error) {
    res.status(500).json({ error: 'Error al actualizar el pedido' });
  }
});

// CANCELAR PEDIDO (si estaba en ruta, los bidones regresan a planta como llenos)
router.put('/:id/cancelar', async (req, res) => {
  const { id } = req.params;
  try {
    await prisma.$transaction(async (tx) => {
      const pedido = await tx.pedido.findUnique({ where: { id: Number(id) } });
      if (!pedido) throw new ReglaNegocioError('Pedido no encontrado');
      if (pedido.estado === 'COMPLETADO' || pedido.estado === 'CANCELADO') {
        throw new ReglaNegocioError(`No se puede cancelar un pedido ${pedido.estado.toLowerCase()}`);
      }
      if (pedido.estado === 'EN_RUTA') await retornarPedidoCancelado(tx, pedido);
      await tx.pedido.update({ where: { id: pedido.id }, data: { estado: 'CANCELADO' } });
    });
    res.json({ message: 'Pedido cancelado' });
  } catch (error) {
    if (error instanceof ReglaNegocioError) return res.status(400).json({ error: error.message });
    res.status(500).json({ error: 'Error al cancelar el pedido' });
  }
});

// MOVER A RUTA: descuenta los bidones llenos de planta y los pasa a "en ruta"
router.put('/:id/en-ruta', async (req, res) => {
  const { id } = req.params;
  try {
    await prisma.$transaction(async (tx) => {
      const pedido = await tx.pedido.findUnique({ where: { id: Number(id) } });
      if (!pedido) throw new ReglaNegocioError('Pedido no encontrado');
      if (pedido.estado !== 'PENDIENTE') throw new ReglaNegocioError('Solo un pedido pendiente puede salir a ruta');
      // Repartidor opcional: se usa para pagarle por bidón entregado
      let repartidorId: number | null = null;
      if (req.body?.repartidorId) {
        const emp = await tx.empleado.findUnique({ where: { id: Number(req.body.repartidorId) } });
        if (!emp || !emp.activo) throw new ReglaNegocioError('El repartidor seleccionado no existe o está inactivo');
        repartidorId = emp.id;
      }
      await despacharPedido(tx, pedido.id, pedido.cantidadSolicitada);
      await tx.pedido.update({ where: { id: pedido.id }, data: { estado: 'EN_RUTA', repartidorId } });
    });
    res.json({ message: 'Pedido en ruta' });
  } catch (error) {
    if (error instanceof ReglaNegocioError) return res.status(400).json({ error: error.message });
    console.error(error);
    res.status(500).json({ error: 'Error al mover a ruta' });
  }
});

router.put('/:id/completar', async (req, res) => {
  const { id } = req.params;
  const { cantidadEntregada, vaciosDevueltos, envasesNuevosVendidos, metodoPago, pagoId } = req.body;

  try {
    const pedidoActual = await prisma.pedido.findUnique({ where: { id: Number(id) } });
    if (!pedidoActual) return res.status(404).json({ error: 'Pedido no encontrado' });
    if (pedidoActual.estado === 'COMPLETADO' || pedidoActual.estado === 'CANCELADO') {
      return res.status(400).json({ error: `El pedido ya está ${pedidoActual.estado.toLowerCase()}` });
    }

    // PROTECCIÓN MATEMÁTICA: Forzamos a Number y evitamos NaN (Not a Number)
    const cantEntregada = Number(cantidadEntregada) || 0;
    const vacDevueltos = Number(vaciosDevueltos) || 0;
    const envNuevos = Number(envasesNuevosVendidos) || 0;

    if (cantEntregada < 0 || vacDevueltos < 0 || envNuevos < 0) {
      return res.status(400).json({ error: 'Las cantidades no pueden ser negativas' });
    }
    if (envNuevos > cantEntregada) {
      return res.status(400).json({ error: 'Los envases nuevos vendidos no pueden superar los bidones entregados' });
    }

    // Extraemos los precios manejando los objetos Decimal de Prisma de forma segura
    const precioRecarga = pedidoActual.precioUnitarioRecarga ? Number(pedidoActual.precioUnitarioRecarga) : 10;
    const precioEnvase = pedidoActual.precioUnitarioEnvase ? Number(pedidoActual.precioUnitarioEnvase) : 30;

    // Cálculos de cierre (misma fórmula que muestra la pantalla "Finalizar entrega"):
    // el envase nuevo se cobra a precio de envase y no se cobra además como recarga.
    const recargasCobradas = cantEntregada - envNuevos;
    const montoTotal = (recargasCobradas * precioRecarga) + (envNuevos * precioEnvase);
    const envasesDejados = cantEntregada - envNuevos;
    const deudaGenerada = envasesDejados - vacDevueltos;
    const metodo: string = metodoPago || 'Efectivo';

    const resultado = await prisma.$transaction(async (tx) => {
      // Kardex: sale de "en ruta", sobrantes vuelven a llenos, vacíos devueltos entran a planta
      await cerrarEntrega(tx, pedidoActual, cantEntregada, vacDevueltos);

      // Pago: Yape se concilia con el detectado por la app; efectivo/transferencia se registra en Caja
      let pagoFinalId: number | null = null;
      if (metodo === 'Yape') {
        if (!pagoId) throw new ReglaNegocioError('Selecciona el Yape recibido para este pedido');
        const pago = await tx.registroPago.findUnique({ where: { id: Number(pagoId) }, include: { pedido: true } });
        if (!pago || !pago.metodoPago.includes('Yape')) throw new ReglaNegocioError('El pago Yape seleccionado no existe');
        if (pago.pedido) throw new ReglaNegocioError(`Ese Yape ya está asociado al pedido #${pago.pedido.id}`);
        pagoFinalId = pago.id;
      } else if (montoTotal > 0) {
        const cliente = await tx.cliente.findUnique({ where: { id: pedidoActual.clienteId } });
        const pago = await tx.registroPago.create({
          data: {
            monto: montoTotal,
            metodoPago: metodo,
            remitente: cliente?.nombre ?? null,
            origen: 'PEDIDO',
          },
        });
        pagoFinalId = pago.id;
      }

      // A. Actualizar el pedido
      const pedidoCompletado = await tx.pedido.update({
        where: { id: Number(id) },
        data: {
          estado: 'COMPLETADO',
          cantidadEntregada: cantEntregada,
          vaciosDevueltos: vacDevueltos,
          envasesNuevosVendidos: envNuevos,
          montoTotal: montoTotal,
          metodoPago: metodo,
          fechaCompletado: new Date(),
          ...(pagoFinalId ? { pagoId: pagoFinalId } : {})
        }
      });

        if (deudaGenerada !== 0) {
            await tx.cliente.update({
            where: { id: pedidoActual.clienteId },
            data: { bidonesPrestados: { increment: deudaGenerada } }
            });
        }
        return pedidoCompletado;
        });

        res.json(resultado);
        
    } catch (error: any) {
        if (error instanceof ReglaNegocioError) return res.status(400).json({ error: error.message });
        console.error("====== ERROR AL COMPLETAR PEDIDO ======");
        console.error(error);
        res.status(500).json({ 
        error: 'Error al completar el pedido', 
        detalle: error.message 
        });
    }

});  

export default router;