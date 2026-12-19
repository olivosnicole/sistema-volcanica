// Copia la base local a una base vacía en la nube (Neon).
//   1. Pon NUBE_DATABASE_URL en backend/.env
//   2. npm run db:nube
// La base local solo se lee. Si la de la nube ya tiene tablas, no la toca.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

const BACKEND = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(BACKEND, '.env'), quiet: true });

const salir = (m) => {
  console.error(`\n✗ ${m}\n`);
  process.exit(1);
};
// Nunca mostrar la contraseña de una dirección de conexión
const ocultar = (t) => String(t).replace(/:\/\/[^@\s]*@/g, '://***@');

// Los programas de PostgreSQL en Windows no suelen estar en el PATH
function programa(nombre) {
  if (process.platform !== 'win32') return nombre;
  const base = 'C:/Program Files/PostgreSQL';
  const v = existsSync(base) ? readdirSync(base).filter((x) => existsSync(`${base}/${x}/bin/${nombre}.exe`)).sort((a, b) => Number(b) - Number(a))[0] : null;
  return v ? `${base}/${v}/bin/${nombre}.exe` : nombre;
}
// La conexión va por variables de entorno, para que la contraseña no aparezca en la lista de procesos
function entorno(url) {
  const u = new URL(url);
  const ssl = u.searchParams.get('sslmode');
  return {
    ...process.env,
    PGHOST: u.hostname,
    PGPORT: u.port || '5432',
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: u.pathname.slice(1),
    PGCLIENTENCODING: 'UTF8',
    PGCONNECT_TIMEOUT: '30',
    ...(ssl ? { PGSSLMODE: ssl } : {}),
  };
}
function correr(nombre, args, url) {
  const r = spawnSync(programa(nombre), args, { env: entorno(url), encoding: 'utf8' });
  if (r.error) salir(`No se encontró ${nombre}. Instala PostgreSQL 17.`);
  if (r.status !== 0) salir(`${nombre} falló: ${ocultar(r.stderr).trim().split('\n').slice(0, 5).join('\n')}`);
  return r.stdout.trim();
}

const local = process.env.DATABASE_URL;
const nube = process.env.NUBE_DATABASE_URL;
if (!local) salir('Falta DATABASE_URL en backend/.env');
if (!nube) salir('Falta NUBE_DATABASE_URL en backend/.env (la dirección que te da Neon).');
try {
  if (new URL(nube).host + new URL(nube).pathname === new URL(local).host + new URL(local).pathname) salir('NUBE_DATABASE_URL y DATABASE_URL son la misma base.');
} catch {
  salir('NUBE_DATABASE_URL no es una dirección válida. Cópiala completa: postgresql://usuario:clave@servidor/base?sslmode=require');
}

// Las contraseñas iniciales están en el README público: publicarlas sería dejar la puerta abierta
const prisma = new PrismaClient();
const usuarios = await prisma.usuario.findMany({ where: { activo: true }, select: { email: true, password: true } });
await prisma.$disconnect();
const INICIALES = ['Volcanica-CEO-2026', 'Volcanica-Jefe-2026', 'Volcanica-Oper-2026'];
const debiles = usuarios.filter((u) => INICIALES.some((c) => bcrypt.compareSync(c, u.password))).map((u) => u.email);
if (debiles.length) salir(`Estas cuentas aún usan la contraseña inicial, que es pública:\n  - ${debiles.join('\n  - ')}\nEntra con cada una y usa "Cambiar contraseña"; luego repite este comando.`);

const CUENTA = "select count(*) from information_schema.tables where table_schema = 'public'";
console.log('1/3 Revisando la base en la nube…');
if (correr('psql', ['-XAtc', CUENTA], nube) !== '0') salir('La base en la nube ya tiene tablas. Para no borrar nada, usa una base vacía.');

console.log('2/3 Copiando la base local…');
const carpeta = path.join(BACKEND, '..', 'respaldos');
mkdirSync(carpeta, { recursive: true });
const archivo = path.join(carpeta, `nube_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.sql`);
correr('pg_dump', ['--no-owner', '--no-privileges', '--encoding=UTF8', `--file=${archivo}`], local);

console.log('3/3 Cargando en la nube…');
// Todo o nada: si algo falla, la base en la nube queda vacía y se puede repetir
correr('psql', ['-Xq', '-v', 'ON_ERROR_STOP=1', '--single-transaction', '-f', archivo], nube);

const FILAS = `select string_agg(t || '=' || n, ', ' order by t) from (
  select table_name t, (xpath('/row/c/text()', query_to_xml(format('select count(*) c from public.%I', table_name), false, true, '')))[1]::text n
  from information_schema.tables where table_schema = 'public') x`;
const a = correr('psql', ['-XAtc', FILAS], local);
const b = correr('psql', ['-XAtc', FILAS], nube);
if (a !== b) salir(`Las cantidades no coinciden.\nLocal: ${a}\nNube:  ${b}`);
console.log(`\n✓ Listo: las dos bases tienen los mismos registros.\n  ${b}`);
console.log('\nYa puedes borrar NUBE_DATABASE_URL de backend/.env.');
