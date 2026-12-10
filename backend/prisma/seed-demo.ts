// Datos DEMO para presentar el sistema (clientes, pedidos completados de 60 días y pagos Yape).
// Uso:   npx ts-node prisma/seed-demo.ts
// No borra nada. Si ya existen clientes demo, no vuelve a crearlos.
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const CLIENTES = [
  { nombre: 'Rosa Quispe', direccion: 'Av. Balta 1240', telefono: '987654321', tipo: 'Hogar' },
  { nombre: 'Carlos Mendoza', direccion: 'Calle Elías Aguirre 455', telefono: '976543210', tipo: 'Hogar' },
  { nombre: 'Lucía Fernández', direccion: 'Urb. Santa Victoria Mz B Lt 4', telefono: '965432109', tipo: 'Hogar' },
  { nombre: 'Jorge Ramírez', direccion: 'Jr. San José 320', telefono: '954321098', tipo: 'Hogar' },
  { nombre: 'Ana Torres', direccion: 'Calle Los Pinos 88', telefono: '943210987', tipo: 'Hogar' },
  { nombre: 'Pedro Castillo Vera', direccion: 'Av. Grau 610', telefono: '932109876', tipo: 'Hogar' },
  { nombre: 'Clínica San Juan', direccion: 'Av. Luis Gonzales 1500', telefono: '074234567', tipo: 'Empresa' },
  { nombre: 'Colegio Santa María', direccion: 'Calle Real 230', telefono: '074345678', tipo: 'Empresa' },
  { nombre: 'Restaurante El Chalán', direccion: 'Av. Salaverry 775', telefono: '074456789', tipo: 'Empresa' },
  { nombre: 'Oficinas TecnoNorte SAC', direccion: 'Av. Bolognesi 980 Of. 302', telefono: '074567890', tipo: 'Empresa' },
];

// Generador pseudoaleatorio determinista: los datos salen iguales cada vez.
let semilla = 42;
const rnd = () => ((semilla = (semilla * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const entre = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));

async function main() {
  const existentes = await prisma.cliente.count({ where: { nombre: { in: CLIENTES.map((c) => c.nombre) } } });
  if (existentes > 0) {
    console.log('Los datos demo ya existen. Nada que hacer.');
    return;
  }

  const clientes = [];
  for (const c of CLIENTES) clientes.push(await prisma.cliente.create({ data: c }));

  const hoy = new Date();
  let pedidos = 0;
  let yapes = 0;

  for (let diasAtras = 59; diasAtras >= 0; diasAtras--) {
    const dia = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - diasAtras);
    const domingo = dia.getDay() === 0;
    // Tendencia creciente + menos venta los domingos
    const cantidadPedidos = domingo ? entre(1, 3) : entre(3, 6) + Math.floor((60 - diasAtras) / 20);

    for (let i = 0; i < cantidadPedidos; i++) {
      const cliente = clientes[entre(0, clientes.length - 1)];
      const empresa = cliente.tipo === 'Empresa';
      const solicitada = empresa ? entre(4, 12) : entre(1, 3);
      const entregada = solicitada;
      const nuevos = rnd() < 0.08 ? 1 : 0;
      const precio = empresa ? 9 : 10;
      const monto = (entregada - nuevos) * precio + nuevos * 30;
      const yape = rnd() < 0.55;
      const fecha = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), entre(8, 18), entre(0, 59));

      // Yape: lo detecta la app. Efectivo: se registra al cerrar el pedido.
      const pago = await prisma.registroPago.create({
        data: yape
          ? {
              monto,
              metodoPago: 'Yape',
              numeroOperacion: `DEMO-${fecha.getTime()}-${i}`,
              remitente: cliente.nombre.toUpperCase(),
              origen: 'APP_ANDROID',
              fechaHora: fecha,
            }
          : { monto, metodoPago: 'Efectivo', remitente: cliente.nombre, origen: 'PEDIDO', fechaHora: fecha },
      });
      const pagoId = pago.id;
      if (yape) yapes++;

      await prisma.pedido.create({
        data: {
          clienteId: cliente.id,
          cantidadSolicitada: solicitada,
          cantidadEntregada: entregada,
          vaciosDevueltos: entregada - nuevos,
          envasesNuevosVendidos: nuevos,
          precioUnitarioRecarga: precio,
          montoTotal: monto,
          estado: 'COMPLETADO',
          metodoPago: yape ? 'Yape' : 'Efectivo',
          pagoId,
          fechaCreacion: fecha,
          fechaCompletado: new Date(fecha.getTime() + entre(30, 180) * 60 * 1000),
        },
      });
      pedidos++;
    }
  }

  // Un par de Yapes recientes sin asociar, para que se vea la alerta de conciliación
  for (const [monto, nombre] of [[20, 'MARIA LOPEZ'], [30, 'JUAN PEREZ']] as const) {
    await prisma.registroPago.create({
      data: { monto, metodoPago: 'Yape', numeroOperacion: `DEMO-LIBRE-${nombre}`, remitente: nombre, origen: 'APP_ANDROID' },
    });
  }

  console.log(`Demo creada: ${clientes.length} clientes, ${pedidos} pedidos completados, ${yapes} pagos Yape.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
