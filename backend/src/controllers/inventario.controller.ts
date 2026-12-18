import { Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import {
  obtenerStock,
  registrarMovimiento,
  ReglaNegocioError,
  TIPOS_MOVIMIENTO,
} from '../services/inventario.service';

const prisma = new PrismaClient();

const inicioDelDia = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const claveDia = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const enteroPositivo = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};
const enteroNoNegativo = (v: unknown) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : null;
};

// GET /api/inventario/resumen
export const obtenerResumen = async (_req: Request, res: Response) => {
  try {
    const hoy = inicioDelDia();
    const hace7 = new Date(hoy);
    hace7.setDate(hace7.getDate() - 6);

    const [stock, prestados, pendientes, movs7, pedidos7, deudores] = await Promise.all([
      obtenerStock(prisma),
      prisma.cliente.aggregate({ _sum: { bidonesPrestados: true }, where: { activo: true } }),
      prisma.pedido.aggregate({ _sum: { cantidadSolicitada: true }, where: { estado: 'PENDIENTE' } }),
      prisma.movimientoInventario.findMany({
        where: { fecha: { gte: hace7 }, tipo: { in: ['LAVADO', 'MERMA', 'SALIDA_RUTA'] } },
        select: { tipo: true, cantidad: true, fecha: true },
      }),
      prisma.pedido.findMany({
        where: { estado: 'COMPLETADO', fechaCompletado: { gte: hace7 } },
        select: {
          fechaCompletado: true,
          cantidadEntregada: true,
          vaciosDevueltos: true,
          envasesNuevosVendidos: true,
        },
      }),
      prisma.cliente.findMany({
        where: { activo: true, bidonesPrestados: { gt: 0 } },
        orderBy: { bidonesPrestados: 'desc' },
        take: 5,
        select: { id: true, nombre: true, bidonesPrestados: true },
      }),
    ]);

    // Serie de los últimos 7 días (incluye días sin movimiento con 0)
    const serie = new Map<string, { fecha: string; lavados: number; vendidos: number }>();
    for (let i = 0; i < 7; i++) {
      const d = new Date(hace7);
      d.setDate(d.getDate() + i);
      serie.set(claveDia(d), { fecha: claveDia(d), lavados: 0, vendidos: 0 });
    }

    const hoyKey = claveDia(hoy);
    const delDia = { lavados: 0, despachados: 0, mermas: 0, vendidos: 0, envasesNuevos: 0, vaciosRecibidos: 0 };

    for (const m of movs7) {
      const key = claveDia(m.fecha);
      if (m.tipo === 'LAVADO') {
        const s = serie.get(key);
        if (s) s.lavados += m.cantidad;
      }
      if (key === hoyKey) {
        if (m.tipo === 'LAVADO') delDia.lavados += m.cantidad;
        if (m.tipo === 'SALIDA_RUTA') delDia.despachados += m.cantidad;
        if (m.tipo === 'MERMA') delDia.mermas += m.cantidad;
      }
    }
    for (const p of pedidos7) {
      if (!p.fechaCompletado) continue;
      const key = claveDia(p.fechaCompletado);
      const s = serie.get(key);
      if (s) s.vendidos += p.cantidadEntregada ?? 0;
      if (key === hoyKey) {
        delDia.vendidos += p.cantidadEntregada ?? 0;
        delDia.envasesNuevos += p.envasesNuevosVendidos;
        delDia.vaciosRecibidos += p.vaciosDevueltos ?? 0;
      }
    }

    const enClientes = prestados._sum.bidonesPrestados ?? 0;
    const demandaPendiente = pendientes._sum.cantidadSolicitada ?? 0;

    const alertas: { nivel: 'alta' | 'media'; mensaje: string }[] = [];
    if (demandaPendiente > stock.llenos) {
      alertas.push({
        nivel: 'alta',
        mensaje: `Faltan ${demandaPendiente - stock.llenos} bidones llenos para cubrir los pedidos pendientes (${demandaPendiente}).`,
      });
    }
    if (stock.vacios > 0 && stock.vacios >= stock.llenos) {
      alertas.push({ nivel: 'media', mensaje: `Hay ${stock.vacios} bidones vacíos esperando lavado.` });
    }
    if (stock.vacios < 0 || stock.llenos < 0 || stock.enRuta < 0) {
      alertas.push({
        nivel: 'alta',
        mensaje: 'El stock tiene valores negativos. Realiza un conteo físico (Ajuste) para corregirlo.',
      });
    }

    res.json({
      stock: { ...stock, enClientes, total: stock.vacios + stock.llenos + stock.enRuta + enClientes },
      hoy: delDia,
      demandaPendiente,
      serie: [...serie.values()],
      deudores,
      alertas,
    });
  } catch (error) {
    console.error('Error en resumen de inventario:', error);
    res.status(500).json({ error: 'Error al obtener el resumen de inventario' });
  }
};

// GET /api/inventario/movimientos?tipo=LAVADO&limite=50
export const listarMovimientos = async (req: Request, res: Response) => {
  try {
    const tipo = typeof req.query.tipo === 'string' ? req.query.tipo : undefined;
    const limite = Math.min(enteroPositivo(req.query.limite) ?? 50, 1000);
    const movimientos = await prisma.movimientoInventario.findMany({
      where: tipo ? { tipo } : undefined,
      orderBy: { fecha: 'desc' },
      take: limite,
      include: { pedido: { select: { id: true, cliente: { select: { nombre: true } } } } },
    });
    res.json(movimientos);
  } catch (error) {
    console.error('Error al listar movimientos:', error);
    res.status(500).json({ error: 'Error al listar movimientos' });
  }
};

// POST /api/inventario/movimientos  (movimientos manuales de planta)
// body: { tipo, cantidad?, destino?, estado?, vacios?, llenos?, nota?, responsable? }
export const crearMovimiento = async (req: Request, res: Response) => {
  const { tipo, nota, responsable } = req.body ?? {};

  if (!TIPOS_MOVIMIENTO.includes(tipo)) {
    return res.status(400).json({ error: 'Tipo de movimiento inválido' });
  }
  if (['SALIDA_RUTA', 'ENTREGA', 'RETORNO_RUTA'].includes(tipo)) {
    return res.status(400).json({ error: 'Este movimiento se genera automáticamente desde Gestión de Pedidos' });
  }
  // El operario solo registra producción y mermas; ingresos y conteos los hace el jefe o el CEO
  if (req.usuario?.rol === 'OPERARIO' && !['LAVADO', 'MERMA'].includes(tipo)) {
    return res.status(403).json({ error: 'Tu rol solo puede registrar lavados y mermas' });
  }

  try {
    const mov = await prisma.$transaction(async (tx) => {
      const stock = await obtenerStock(tx);
      // Empleado que hizo el trabajo: el indicado, o el vinculado al usuario que registra.
      // El operario solo puede registrar a su propio nombre.
      let empleado = null as null | { id: number; nombre: string };
      const propio = req.usuario && req.usuario.id > 0
        ? await tx.empleado.findUnique({ where: { usuarioId: req.usuario.id }, select: { id: true, nombre: true } })
        : null;
      if (req.usuario?.rol === 'OPERARIO') {
        empleado = propio;
      } else if (req.body.empleadoId) {
        const e = await tx.empleado.findUnique({ where: { id: Number(req.body.empleadoId) } });
        if (!e || !e.activo) throw new ReglaNegocioError('El empleado seleccionado no existe o está inactivo');
        empleado = { id: e.id, nombre: e.nombre };
      } else {
        empleado = propio;
      }
      const base = {
        nota: nota || null,
        // Si no se indica, el responsable es el empleado o quien registra
        responsable: empleado?.nombre || responsable || req.usuario?.nombre || null,
        usuarioId: req.usuario && req.usuario.id > 0 ? req.usuario.id : null,
        empleadoId: empleado?.id ?? null,
      };

      if (tipo === 'AJUSTE') {
        // Conteo físico: el usuario indica cuántos hay realmente y se registra la diferencia.
        const vacios = enteroNoNegativo(req.body.vacios);
        const llenos = enteroNoNegativo(req.body.llenos);
        if (vacios === null || llenos === null) {
          throw new ReglaNegocioError('Indica el conteo real de vacíos y llenos (números enteros ≥ 0)');
        }
        const dv = vacios - stock.vacios;
        const dl = llenos - stock.llenos;
        if (dv === 0 && dl === 0) throw new ReglaNegocioError('El conteo coincide con el sistema; no hay nada que ajustar');
        return registrarMovimiento(tx, {
          ...base,
          tipo,
          cantidad: Math.abs(dv) + Math.abs(dl),
          deltaVacios: dv,
          deltaLlenos: dl,
          nota: nota || `Conteo físico: ${vacios} vacíos, ${llenos} llenos`,
        });
      }

      const cantidad = enteroPositivo(req.body.cantidad);
      if (!cantidad) throw new ReglaNegocioError('La cantidad debe ser un número entero mayor a 0');

      if (tipo === 'INGRESO_ENVASES') {
        const destino = req.body.destino === 'LLENOS' ? 'LLENOS' : 'VACIOS';
        return registrarMovimiento(tx, {
          ...base,
          tipo,
          cantidad,
          deltaVacios: destino === 'VACIOS' ? cantidad : 0,
          deltaLlenos: destino === 'LLENOS' ? cantidad : 0,
        });
      }

      if (tipo === 'LAVADO') {
        if (cantidad > stock.vacios) {
          throw new ReglaNegocioError(`Solo hay ${stock.vacios} bidones vacíos para lavar`);
        }
        return registrarMovimiento(tx, { ...base, tipo, cantidad, deltaVacios: -cantidad, deltaLlenos: cantidad });
      }

      // MERMA: bidón roto o descartado
      const estado = req.body.estado === 'LLENOS' ? 'LLENOS' : 'VACIOS';
      const disponible = estado === 'LLENOS' ? stock.llenos : stock.vacios;
      if (cantidad > disponible) {
        throw new ReglaNegocioError(`Solo hay ${disponible} bidones ${estado === 'LLENOS' ? 'llenos' : 'vacíos'}`);
      }
      if (!nota) throw new ReglaNegocioError('Indica el motivo de la merma');
      return registrarMovimiento(tx, {
        ...base,
        tipo,
        cantidad,
        deltaVacios: estado === 'VACIOS' ? -cantidad : 0,
        deltaLlenos: estado === 'LLENOS' ? -cantidad : 0,
      });
    });

    res.status(201).json(mov);
  } catch (error) {
    if (error instanceof ReglaNegocioError) return res.status(400).json({ error: error.message });
    console.error('Error al registrar movimiento:', error);
    res.status(500).json({ error: 'Error al registrar el movimiento' });
  }
};
