import { Router, Response } from 'express';
import { Prisma, PrismaClient } from '@prisma/client';
import {
  ReglaNegocioError,
  despacharPedido,
  cerrarEntrega,
  retornarPedidoCancelado,
  registrarMovimiento,
  tuvoSalidaRuta,
} from '../services/inventario.service';

import { requireRol } from '../middleware/auth';
import { crearSolicitud } from '../services/pasarela.service';
import {
  METODO_DEUDA, METODO_LINK, aplicarCobro, bloquearPedido, congelarLink, leerCobro, r2, reactivarLink,
  reemplazarCobro, resumenMetodo, saldoPedido, sumaPagos,
} from '../services/cobro.service';

const prisma = new PrismaClient();
const router = Router();

const falla = (res: Response, e: unknown, mensaje: string) => {
  if (e instanceof ReglaNegocioError) return res.status(400).json({ error: e.message });
  console.error(`${mensaje}:`, e);
  return res.status(500).json({ error: mensaje });
};

const entero = (v: unknown, nombre: string) => {
  const x = Number(v ?? 0);
  if (!Number.isInteger(x) || x < 0) throw new ReglaNegocioError(`"${nombre}" debe ser un número entero, sin negativos`);
  return x;
};

// Misma fórmula que muestra la pantalla: el envase nuevo se cobra a precio de envase y no además como recarga.
function calcularCierre(entregados: number, devueltos: number, nuevos: number, precioRecarga: number, precioEnvase: number) {
  if (nuevos > entregados) throw new ReglaNegocioError('Los envases nuevos vendidos no pueden superar los bidones entregados');
  return {
    total: r2((entregados - nuevos) * precioRecarga + nuevos * precioEnvase),
    envasesDeuda: entregados - nuevos - devueltos, // envases que quedan (o devuelve) el cliente
  };
}

async function buscarRepartidor(db: Prisma.TransactionClient, id: unknown) {
  const emp = await db.empleado.findUnique({ where: { id: Number(id) || 0 } });
  if (!emp || !emp.activo || emp.cargo !== 'REPARTIDOR') throw new ReglaNegocioError('El repartidor seleccionado no existe o está inactivo');
  return emp;
}

// Crear un nuevo pedido
router.post('/', async (req, res) => {
  const { clienteId, cantidadSolicitada, precioUnitarioRecarga, repartidorId } = req.body;
  try {
    const repartidor = repartidorId ? await buscarRepartidor(prisma, repartidorId) : null;
    const nuevoPedido = await prisma.pedido.create({
      data: {
        clienteId: Number(clienteId),
        cantidadSolicitada: Number(cantidadSolicitada),
        precioUnitarioRecarga: Number(precioUnitarioRecarga),
        repartidorId: repartidor?.id ?? null,
        estado: 'PENDIENTE'
      },
      include: { cliente: true }
    });
    res.status(201).json(nuevoPedido);
  } catch (error) {
    falla(res, error, 'Error al crear el pedido');
  }
});

// Obtener todos los pedidos (Para el tablero Kanban)
router.get('/', async (req, res) => {
  try {
    const pedidos = await prisma.pedido.findMany({
      include: {
        cliente: true,
        repartidor: { select: { id: true, nombre: true } },
        solicitudPago: { select: { token: true, estado: true, expiraEn: true, monto: true } },
        pagos: { select: { id: true, monto: true, metodoPago: true, remitente: true, numeroOperacion: true, fechaHora: true, origen: true }, orderBy: { fechaHora: 'asc' } },
        _count: { select: { correcciones: true } },
      },
      orderBy: { fechaCreacion: 'desc' }
    });
    res.json(pedidos.map(({ _count, ...p }) => ({ ...p, saldo: saldoPedido(p), correcciones: _count.correcciones })));
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Error al obtener pedidos' });
  }
});

// ACTUALIZAR PEDIDO (Editar cantidad o precio)
router.put('/:id', async (req, res) => {
  const { id } = req.params;
  const { cantidadSolicitada, precioUnitarioRecarga, repartidorId } = req.body;
  try {
    const actual = await prisma.pedido.findUnique({ where: { id: Number(id) } });
    if (!actual) throw new ReglaNegocioError('Pedido no encontrado');
    if (actual.estado !== 'PENDIENTE') throw new ReglaNegocioError('Solo se puede editar un pedido pendiente');
    if (repartidorId) await buscarRepartidor(prisma, repartidorId);
    const pedidoActualizado = await prisma.pedido.update({
      where: { id: Number(id) },
      data: {
        cantidadSolicitada: Number(cantidadSolicitada),
        precioUnitarioRecarga: Number(precioUnitarioRecarga),
        ...(repartidorId !== undefined ? { repartidorId: repartidorId ? Number(repartidorId) : null } : {}),
      }
    });
    res.json(pedidoActualizado);
  } catch (error) {
    falla(res, error, 'Error al actualizar el pedido');
  }
});

// ASIGNAR O CAMBIAR REPARTIDOR antes de entregar { repartidorId | null }
router.put('/:id/repartidor', async (req, res) => {
  try {
    const pedido = await prisma.pedido.findUnique({ where: { id: Number(req.params.id) } });
    if (!pedido) throw new ReglaNegocioError('Pedido no encontrado');
    if (!['PENDIENTE', 'EN_RUTA'].includes(pedido.estado)) throw new ReglaNegocioError('El pedido ya se cerró; usa "Corregir pedido" para cambiar el repartidor');
    const nuevo = req.body?.repartidorId ? await buscarRepartidor(prisma, req.body.repartidorId) : null;
    if (!nuevo && pedido.estado === 'EN_RUTA') throw new ReglaNegocioError('Un pedido en ruta debe tener repartidor');
    res.json(await prisma.pedido.update({ where: { id: pedido.id }, data: { repartidorId: nuevo?.id ?? null } }));
  } catch (error) {
    falla(res, error, 'Error al asignar el repartidor');
  }
});

// CANCELAR PEDIDO (si estaba en ruta, los bidones regresan a planta como llenos)
router.put('/:id/cancelar', async (req, res) => {
  const { id } = req.params;
  try {
    await prisma.$transaction(async (tx) => {
      const pedido = await bloquearPedido(tx, Number(id));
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
  try {
    await prisma.$transaction(async (tx) => {
      const pedido = await bloquearPedido(tx, Number(req.params.id));
      if (pedido.estado !== 'PENDIENTE') throw new ReglaNegocioError('Solo un pedido pendiente puede salir a ruta');
      // Todo pedido que sale lleva responsable (salvo que aún no haya repartidores registrados)
      const elegido = req.body?.repartidorId || pedido.repartidorId;
      let repartidorId: number | null = null;
      if (elegido) repartidorId = (await buscarRepartidor(tx, elegido)).id;
      else if (await tx.empleado.count({ where: { cargo: 'REPARTIDOR', activo: true } })) {
        throw new ReglaNegocioError('Elige qué repartidor lleva el pedido');
      }
      await despacharPedido(tx, pedido.id, pedido.cantidadSolicitada);
      await tx.pedido.update({ where: { id: pedido.id }, data: { estado: 'EN_RUTA', repartidorId } });
    });
    res.json({ message: 'Pedido en ruta' });
  } catch (error) {
    falla(res, error, 'Error al mover a ruta');
  }
});

// FINALIZAR ENTREGA
// { cantidadEntregada, vaciosDevueltos, envasesNuevosVendidos,
//   yapeIds: number[], efectivo, transferencia,   <- se pueden combinar
//   resto?: 'DEUDA' | 'LINK' }                    <- qué hacer si lo pagado no cubre el total
router.put('/:id/completar', async (req, res) => {
  try {
    const entregados = entero(req.body?.cantidadEntregada, 'Entregados');
    const devueltos = entero(req.body?.vaciosDevueltos, 'Vacíos devueltos');
    const nuevos = entero(req.body?.envasesNuevosVendidos, 'Envases nuevos');
    const cobro = leerCobro(req.body);
    const resto = req.body?.resto;

    const resultado = await prisma.$transaction(async (tx) => {
      const pedido = await bloquearPedido(tx, Number(req.params.id));
      if (pedido.estado === 'COMPLETADO' || pedido.estado === 'CANCELADO') {
        throw new ReglaNegocioError(`El pedido ya está ${pedido.estado.toLowerCase()}`);
      }
      const { total, envasesDeuda } = calcularCierre(entregados, devueltos, nuevos, Number(pedido.precioUnitarioRecarga), Number(pedido.precioUnitarioEnvase));

      // Kardex: sale de "en ruta", sobrantes vuelven a llenos, vacíos devueltos entran a planta
      await cerrarEntrega(tx, pedido, entregados, devueltos);

      const { pagos, saldo } = await aplicarCobro(tx, pedido.id, pedido.cliente.nombre, total, cobro);
      if (saldo > 0 && resto !== 'DEUDA' && resto !== 'LINK') {
        throw new ReglaNegocioError(`Faltan S/ ${saldo.toFixed(2)}. Asocia otro Yape, agrega efectivo o deja el resto como deuda.`);
      }
      if (saldo > 0 && resto === 'LINK') await crearSolicitud(tx, pedido.id, saldo);

      if (envasesDeuda !== 0) {
        await tx.cliente.update({ where: { id: pedido.clienteId }, data: { bidonesPrestados: { increment: envasesDeuda } } });
      }
      return tx.pedido.update({
        where: { id: pedido.id },
        data: {
          estado: 'COMPLETADO',
          cantidadEntregada: entregados,
          vaciosDevueltos: devueltos,
          envasesNuevosVendidos: nuevos,
          montoTotal: total,
          metodoPago: resumenMetodo(pagos, saldo === 0 ? 'Efectivo' : resto === 'LINK' ? METODO_LINK : METODO_DEUDA),
          fechaCompletado: new Date(),
        },
        include: { solicitudPago: true },
      });
    });
    res.json(resultado);
  } catch (error) {
    falla(res, error, 'Error al completar el pedido');
  }
});

// GENERAR / RENOVAR LINK DE PAGO por lo que falta pagar de un pedido completado
router.post('/:id/link-pago', async (req, res) => {
  try {
    const s = await prisma.$transaction(async (tx) => {
      const pedido = await bloquearPedido(tx, Number(req.params.id));
      if (pedido.estado !== 'COMPLETADO') throw new ReglaNegocioError('Solo se genera link para pedidos entregados');
      const saldo = saldoPedido(pedido);
      if (saldo <= 0) throw new ReglaNegocioError('Este pedido ya está cobrado');
      if (pedido.solicitudPago?.estado === 'PAGADO') throw new ReglaNegocioError('Este pedido ya usó su link de pago. Cobra el saldo por otro medio.');
      if (pedido.solicitudPago?.estado === 'PROCESANDO') throw new ReglaNegocioError('El cliente está pagando con tarjeta en este momento.');
      if (pedido.pagos.length === 0) await tx.pedido.update({ where: { id: pedido.id }, data: { metodoPago: METODO_LINK } });
      return crearSolicitud(tx, pedido.id, saldo);
    });
    res.json(s);
  } catch (error) {
    falla(res, error, 'No se pudo generar el link de pago');
  }
});

// COBRAR UNA DEUDA, completa o por partes { yapeIds, efectivo, transferencia }
router.put('/:id/cobrar', async (req, res) => {
  try {
    const cobro = leerCobro(req.body);
    const r = await prisma.$transaction(async (tx) => {
      const pedido = await bloquearPedido(tx, Number(req.params.id));
      if (saldoPedido(pedido) <= 0) throw new ReglaNegocioError('Este pedido no tiene deuda pendiente');
      if (!cobro.yapeIds.length && cobro.efectivo + cobro.transferencia <= 0) throw new ReglaNegocioError('Indica cuánto pagó el cliente');
      const linkActivo = await congelarLink(tx, pedido.id);
      const { pagos, saldo } = await aplicarCobro(tx, pedido.id, pedido.cliente.nombre, Number(pedido.montoTotal ?? 0), cobro);
      await reactivarLink(tx, pedido.id, linkActivo, saldo);
      const p = await tx.pedido.update({ where: { id: pedido.id }, data: { metodoPago: resumenMetodo(pagos, METODO_DEUDA) } });
      return { ...p, saldo };
    });
    res.json(r);
  } catch (error) {
    falla(res, error, 'No se pudo registrar el cobro');
  }
});

// SEGUIMIENTO de un pedido: movimientos de bidones y correcciones
router.get('/:id/seguimiento', async (req, res) => {
  try {
    const pedido = await prisma.pedido.findUnique({
      where: { id: Number(req.params.id) },
      select: {
        correcciones: { orderBy: { fecha: 'desc' } },
        movimientos: { orderBy: { fecha: 'asc' }, select: { id: true, tipo: true, cantidad: true, nota: true, fecha: true } },
      },
    });
    if (!pedido) return res.status(404).json({ error: 'Pedido no encontrado' });
    res.json(pedido);
  } catch (error) {
    falla(res, error, 'No se pudo cargar el seguimiento');
  }
});

// CORREGIR UN PEDIDO COMPLETADO (solo CEO y Jefe de Planta)
// Recibe los valores correctos y ajusta stock, envases prestados, total, pagos y Caja por la diferencia.
// { cantidadEntregada, vaciosDevueltos, envasesNuevosVendidos, precioUnitarioRecarga, repartidorId,
//   yapeIds, efectivo, transferencia, motivo }
router.put('/:id/corregir', requireRol('CEO', 'JEFE_PLANTA'), async (req, res) => {
  try {
    const entregados = entero(req.body?.cantidadEntregada, 'Entregados');
    const devueltos = entero(req.body?.vaciosDevueltos, 'Vacíos devueltos');
    const nuevos = entero(req.body?.envasesNuevosVendidos, 'Envases nuevos');
    const precio = r2(Number(req.body?.precioUnitarioRecarga));
    const motivo = String(req.body?.motivo ?? '').trim();
    const cobro = leerCobro(req.body);
    if (!(precio >= 0)) throw new ReglaNegocioError('El precio no es válido');
    if (!motivo) throw new ReglaNegocioError('Escribe el motivo de la corrección');

    const r = await prisma.$transaction(async (tx) => {
      const pedido = await bloquearPedido(tx, Number(req.params.id));
      if (pedido.estado !== 'COMPLETADO') throw new ReglaNegocioError('Solo se corrigen pedidos completados');
      const antes = {
        entregados: pedido.cantidadEntregada ?? 0,
        devueltos: pedido.vaciosDevueltos ?? 0,
        nuevos: pedido.envasesNuevosVendidos,
        precio: Number(pedido.precioUnitarioRecarga),
        total: Number(pedido.montoTotal ?? 0),
      };
      if (entregados > antes.entregados && (await tuvoSalidaRuta(tx, pedido.id)) && entregados > pedido.cantidadSolicitada) {
        throw new ReglaNegocioError(`No se pueden entregar ${entregados} bidones: solo salieron ${pedido.cantidadSolicitada} en ruta.`);
      }
      const { total, envasesDeuda } = calcularCierre(entregados, devueltos, nuevos, precio, Number(pedido.precioUnitarioEnvase));

      // Repartidor: se permite conservar uno inactivo, pero no asignar uno nuevo que lo esté
      let repartidorId = pedido.repartidorId;
      if (req.body?.repartidorId !== undefined && (Number(req.body.repartidorId) || null) !== pedido.repartidorId) {
        repartidorId = req.body.repartidorId ? (await buscarRepartidor(tx, req.body.repartidorId)).id : null;
      }

      // Kardex y envases prestados: solo la diferencia
      const dEntregados = entregados - antes.entregados;
      const dDevueltos = devueltos - antes.devueltos;
      if (dEntregados !== 0 || dDevueltos !== 0) {
        await registrarMovimiento(tx, {
          tipo: 'AJUSTE',
          cantidad: Math.max(Math.abs(dEntregados), Math.abs(dDevueltos)),
          deltaLlenos: -dEntregados,
          deltaVacios: dDevueltos,
          nota: `Corrección del pedido: ${motivo}`,
          responsable: req.usuario?.nombre ?? null,
          usuarioId: req.usuario?.id ?? null,
          pedidoId: pedido.id,
        });
      }
      const dEnvases = envasesDeuda - (antes.entregados - antes.nuevos - antes.devueltos);
      if (dEnvases !== 0) await tx.cliente.update({ where: { id: pedido.clienteId }, data: { bidonesPrestados: { increment: dEnvases } } });

      const linkActivo = await congelarLink(tx, pedido.id);
      const { pagos, saldo } = await reemplazarCobro(tx, pedido.id, pedido.cliente.nombre, total, cobro);
      await reactivarLink(tx, pedido.id, linkActivo, saldo);

      // Resumen legible de lo que cambió
      const cambios: string[] = [];
      const dif = (nombre: string, a: string | number, b: string | number) => a !== b && cambios.push(`${nombre}: ${a} → ${b}`);
      const s = (v: number) => `S/ ${v.toFixed(2)}`;
      dif('Entregados', antes.entregados, entregados);
      dif('Vacíos devueltos', antes.devueltos, devueltos);
      dif('Envases nuevos', antes.nuevos, nuevos);
      dif('Precio', s(antes.precio), s(precio));
      dif('Total', s(antes.total), s(total));
      const desglose = (ps: { monto: unknown; metodoPago: string }[]) => {
        const m = new Map<string, number>();
        for (const p of ps) m.set(p.metodoPago, r2((m.get(p.metodoPago) ?? 0) + Number(p.monto)));
        return [...m].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k} ${s(v)}`).join(' + ') || 'sin pagos';
      };
      const idsYape = (ps: { id: number; metodoPago: string }[]) => ps.filter((p) => p.metodoPago.includes('Yape')).map((p) => p.id).sort((a, b) => a - b).join();
      dif('Pagos', desglose(pedido.pagos), desglose(pagos));
      if (desglose(pedido.pagos) === desglose(pagos) && idsYape(pedido.pagos) !== idsYape(pagos)) cambios.push('Se cambió el Yape asociado');
      if (repartidorId !== pedido.repartidorId) {
        const nombres = await tx.empleado.findMany({ where: { id: { in: [repartidorId, pedido.repartidorId].filter((x): x is number => !!x) } } });
        const de = (id: number | null) => nombres.find((n) => n.id === id)?.nombre ?? 'sin asignar';
        dif('Repartidor', de(pedido.repartidorId), de(repartidorId));
      }
      if (cambios.length === 0) throw new ReglaNegocioError('No cambiaste ningún dato');

      await tx.correccionPedido.create({
        data: { pedidoId: pedido.id, usuarioNombre: req.usuario?.nombre ?? 'Sistema', motivo, cambios: cambios.join('; ') },
      });
      const actualizado = await tx.pedido.update({
        where: { id: pedido.id },
        data: {
          cantidadEntregada: entregados,
          vaciosDevueltos: devueltos,
          envasesNuevosVendidos: nuevos,
          precioUnitarioRecarga: precio,
          montoTotal: total,
          repartidorId,
          metodoPago: resumenMetodo(pagos, total === 0 ? 'Efectivo' : linkActivo ? METODO_LINK : METODO_DEUDA),
        },
      });
      return { ...actualizado, saldo, pagado: sumaPagos(pagos), cambios };
    });
    res.json(r);
  } catch (error) {
    falla(res, error, 'No se pudo corregir el pedido');
  }
});

export default router;
