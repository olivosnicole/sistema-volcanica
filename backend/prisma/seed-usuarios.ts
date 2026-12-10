// Crea los usuarios iniciales SOLO si todavía no hay ninguno.
// Uso:   npx ts-node prisma/seed-usuarios.ts
//
// Contraseñas iniciales de DESARROLLO (cámbialas desde "Mi cuenta" o "Usuarios" al entrar):
//   ceo@volcanica.pe       Volcanica-CEO-2026      (CEO)
//   jefe@volcanica.pe      Volcanica-Jefe-2026     (Jefe de Planta)
//   operario@volcanica.pe  Volcanica-Oper-2026     (Operario)
//
// Puedes definir otras con variables de entorno: SEED_PASS_CEO, SEED_PASS_JEFE, SEED_PASS_OPERARIO
import bcrypt from 'bcryptjs';
import { PrismaClient, Rol } from '@prisma/client';

const prisma = new PrismaClient();

const INICIALES: { nombre: string; email: string; rol: Rol; password: string }[] = [
  { nombre: 'Gerente General', email: 'ceo@volcanica.pe', rol: 'CEO', password: process.env.SEED_PASS_CEO ?? 'Volcanica-CEO-2026' },
  { nombre: 'Jefe de Planta', email: 'jefe@volcanica.pe', rol: 'JEFE_PLANTA', password: process.env.SEED_PASS_JEFE ?? 'Volcanica-Jefe-2026' },
  { nombre: 'Operario de Planta', email: 'operario@volcanica.pe', rol: 'OPERARIO', password: process.env.SEED_PASS_OPERARIO ?? 'Volcanica-Oper-2026' },
];

async function main() {
  if ((await prisma.usuario.count()) > 0) {
    console.log('Ya existen usuarios. No se creó nada.');
    return;
  }
  for (const u of INICIALES) {
    await prisma.usuario.create({ data: { ...u, password: await bcrypt.hash(u.password, 10) } });
    console.log(`Creado ${u.email} (${u.rol})`);
  }
  console.log('\nRecuerda cambiar estas contraseñas al ingresar.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
