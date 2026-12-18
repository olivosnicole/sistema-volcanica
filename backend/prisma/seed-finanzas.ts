// Datos DEMO de finanzas: 5 empleados, gastos de los últimos 3 meses y asignación de
// repartidores / lavadores a los registros existentes. Solo corre si no hay empleados.
// Uso:   npx ts-node prisma/seed-finanzas.ts
//
// Operarios y repartidores cobran S/ 40 por día trabajado. El sueldo del jefe es de EJEMPLO:
// ajústalo en la pantalla Personal.
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Generador pseudoaleatorio determinista (mismo resultado en cada PC)
let semilla = 20261210;
const rnd = () => ((semilla = (semilla * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const entre = (a: number, b: number) => Math.round(a + rnd() * (b - a));

async function main() {
  if ((await prisma.empleado.count()) > 0) {
    console.log('Ya existen empleados. No se creó nada.');
    return;
  }

  const usuarioJefe = await prisma.usuario.findUnique({ where: { email: 'jefe@volcanica.pe' } });
  const usuarioOper = await prisma.usuario.findUnique({ where: { email: 'operario@volcanica.pe' } });

  const jefe = await prisma.empleado.create({
    data: { nombre: 'Jefe de Planta', cargo: 'JEFE_PLANTA', sueldoBase: 1200, tarifaPlanta: 0.2, usuarioId: usuarioJefe?.id ?? null },
  });
  const op1 = await prisma.empleado.create({
    data: { nombre: 'Operario de Planta', cargo: 'OPERARIO', pagoDiario: 40, usuarioId: usuarioOper?.id ?? null },
  });
  const op2 = await prisma.empleado.create({ data: { nombre: 'Rosa Quispe', cargo: 'OPERARIO', pagoDiario: 40 } });
  const rep1 = await prisma.empleado.create({ data: { nombre: 'Carlos Mamani', cargo: 'REPARTIDOR', pagoDiario: 40 } });
  const rep2 = await prisma.empleado.create({ data: { nombre: 'Luis Huamán', cargo: 'REPARTIDOR', pagoDiario: 40 } });
  // Para la demo, los empleados figuran desde hace 2 meses
  const hoy0 = new Date();
  await prisma.empleado.updateMany({ data: { creadoEn: new Date(hoy0.getFullYear(), hoy0.getMonth() - 2, 1) } });
  console.log(`Empleados creados (jefe #${jefe.id})`);

  // Repartir pedidos ya completados entre los dos repartidores
  const pedidos = await prisma.pedido.findMany({ where: { estado: { in: ['COMPLETADO', 'EN_RUTA'] }, repartidorId: null }, select: { id: true } });
  for (const p of pedidos) {
    await prisma.pedido.update({ where: { id: p.id }, data: { repartidorId: rnd() < 0.55 ? rep1.id : rep2.id } });
  }
  // Repartir lavados existentes entre los operarios
  const lavados = await prisma.movimientoInventario.findMany({ where: { tipo: 'LAVADO', empleadoId: null }, select: { id: true } });
  for (const m of lavados) {
    const e = rnd() < 0.5 ? op1 : op2;
    await prisma.movimientoInventario.update({ where: { id: m.id }, data: { empleadoId: e.id, responsable: e.nombre } });
  }
  console.log(`Asignados ${pedidos.length} pedidos y ${lavados.length} lavados`);

  // Asistencia: los repartidores, todo día con entregas; los operarios, de lunes a sábado
  const dias = new Map<string, { empleadoId: number; fecha: Date }>();
  const anotar = (empleadoId: number, d: Date) => {
    const fecha = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    dias.set(`${empleadoId}|${fecha.toISOString()}`, { empleadoId, fecha });
  };
  const entregados = await prisma.pedido.findMany({ where: { estado: 'COMPLETADO' }, select: { repartidorId: true, fechaCompletado: true } });
  for (const p of entregados) if (p.repartidorId && p.fechaCompletado) anotar(p.repartidorId, p.fechaCompletado);
  for (const d = new Date(hoy0.getFullYear(), hoy0.getMonth() - 2, 1); d <= hoy0; d.setDate(d.getDate() + 1)) {
    if (d.getDay() !== 0) for (const e of [op1, op2]) anotar(e.id, d);
  }
  await prisma.asistencia.createMany({ data: [...dias.values()].map((x) => ({ ...x, trabajo: true, marcadoPor: 'Datos demo' })) });
  console.log(`Asistencias creadas: ${dias.size}`);

  // Gastos de los últimos 3 meses (incluido el actual hasta hoy)
  const hoy = new Date();
  let creados = 0;
  for (let k = 2; k >= 0; k--) {
    const y = hoy.getFullYear();
    const m = hoy.getMonth() - k;
    const ultimo = k === 0 ? hoy.getDate() : new Date(y, m + 1, 0).getDate();
    const dia = (d: number) => new Date(y, m, Math.min(d, ultimo), 12);
    const gastos = [
      { d: 1, categoria: 'ALQUILER', descripcion: 'Alquiler del local de planta', monto: 800, recurrente: true },
      { d: 5, categoria: 'SERVICIOS', descripcion: 'Luz (Electro)', monto: entre(220, 290), recurrente: true },
      { d: 5, categoria: 'SERVICIOS', descripcion: 'Agua potable (EPS)', monto: entre(150, 210), recurrente: true },
      { d: 8, categoria: 'SERVICIOS', descripcion: 'Internet y teléfono', monto: 89, recurrente: true },
      { d: 3, categoria: 'INSUMOS', descripcion: 'Tapas y precintos', monto: entre(120, 180), recurrente: false },
      { d: 12, categoria: 'INSUMOS', descripcion: 'Cloro y detergente para lavado', monto: entre(60, 95), recurrente: false },
      { d: 18, categoria: 'INSUMOS', descripcion: 'Etiquetas', monto: entre(70, 110), recurrente: false },
      { d: 7, categoria: 'COMBUSTIBLE', descripcion: 'Combustible moto de reparto', monto: entre(140, 190), recurrente: false },
      { d: 21, categoria: 'COMBUSTIBLE', descripcion: 'Combustible moto de reparto', monto: entre(140, 190), recurrente: false },
      { d: 15, categoria: 'MANTENIMIENTO', descripcion: 'Cambio de filtros de ósmosis', monto: entre(90, 160), recurrente: false },
    ];
    if (k === 1) gastos.push({ d: 10, categoria: 'ENVASES', descripcion: 'Compra de 20 bidones nuevos', monto: 360, recurrente: false });
    for (const g of gastos) {
      if (g.d > ultimo) continue;
      await prisma.gasto.create({
        data: { fecha: dia(g.d), categoria: g.categoria, descripcion: g.descripcion, monto: g.monto, recurrente: g.recurrente, empleadoId: g.categoria === 'COMBUSTIBLE' ? (g.d < 15 ? rep1.id : rep2.id) : null, metodoPago: g.monto > 300 ? 'Transferencia' : 'Efectivo' },
      });
      creados++;
    }
  }
  console.log(`Gastos creados: ${creados}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
