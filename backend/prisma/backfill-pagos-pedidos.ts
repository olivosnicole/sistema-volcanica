// Crea en Caja el pago de los pedidos COMPLETADOS en efectivo/transferencia que no tienen uno.
// (Antes de este cambio, cerrar un pedido en efectivo no registraba nada en Caja.)
//
//   Ver qué haría (no cambia nada):  npx ts-node prisma/backfill-pagos-pedidos.ts
//   Aplicar los cambios:              npx ts-node prisma/backfill-pagos-pedidos.ts --aplicar
//
// OJO: si ya registraste a mano en Caja esos cobros en efectivo, aplicar esto los duplicaría.
// Revisa la lista primero.
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const aplicar = process.argv.includes('--aplicar');

async function main() {
  const pedidos = await prisma.pedido.findMany({
    where: {
      estado: 'COMPLETADO',
      pagoId: null,
      NOT: { metodoPago: 'Yape' },
      montoTotal: { gt: 0 },
    },
    include: { cliente: { select: { nombre: true } } },
    orderBy: { fechaCompletado: 'asc' },
  });

  const total = pedidos.reduce((s, p) => s + Number(p.montoTotal), 0);
  console.log(`${pedidos.length} pedido(s) sin pago en Caja, total S/ ${total.toFixed(2)}`);
  for (const p of pedidos.slice(0, 15)) {
    console.log(`  #${p.id}  ${p.fechaCompletado?.toLocaleString('es-PE') ?? '-'}  ${p.metodoPago ?? 'Efectivo'}  S/ ${Number(p.montoTotal).toFixed(2)}  ${p.cliente.nombre}`);
  }
  if (pedidos.length > 15) console.log(`  … y ${pedidos.length - 15} más`);

  if (!aplicar) {
    console.log('\nModo prueba: no se cambió nada. Ejecuta con --aplicar para registrarlos.');
    return;
  }

  for (const p of pedidos) {
    await prisma.$transaction(async (tx) => {
      const pago = await tx.registroPago.create({
        data: {
          monto: p.montoTotal!,
          metodoPago: p.metodoPago || 'Efectivo',
          remitente: p.cliente.nombre,
          origen: 'PEDIDO',
          fechaHora: p.fechaCompletado ?? p.fechaCreacion,
        },
      });
      await tx.pedido.update({ where: { id: p.id }, data: { pagoId: pago.id } });
    });
  }
  console.log(`\nListo: ${pedidos.length} pago(s) registrados en Caja.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
