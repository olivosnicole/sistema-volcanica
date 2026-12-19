# Volcánica · Sistema de gestión

Sistema web para una planta de agua de mesa en bidones: pedidos y reparto, clientes,
control de bidones (kardex), caja, gastos, personal y asistencia, planilla por día trabajado, deudas, estado de resultados,
reportes PDF/Excel, usuarios con roles, bitácora y cobro con link de pago.

| Parte      | Tecnología                                         | Carpeta     |
| ---------- | -------------------------------------------------- | ----------- |
| API        | Node.js, Express 5, Prisma 5, PostgreSQL           | `backend/`  |
| Panel web  | React 19, Vite, Tailwind CSS 4                     | `frontend/` |
| App Yape   | Android (Kotlin, Jetpack Compose); envía los Yape recibidos a Caja | `android/`  |

## Requisitos

- **Node.js 20 o superior** (con npm)
- **PostgreSQL 15 o superior**
- Git

## Instalación

### 1. Clonar

```bash
git clone <url-del-repositorio>
cd sistema-volcanica
```

### 2. Crear la base de datos

En PostgreSQL (pgAdmin o `psql`) crea una base vacía:

```sql
CREATE DATABASE volcanica_db;
```

### 3. Backend

```bash
cd backend
npm install
```

Copia `.env.example` como `.env` y completa los valores:

```bash
cp .env.example .env        # en PowerShell: Copy-Item .env.example .env
```

| Variable           | Qué es                                                                  |
| ------------------ | ----------------------------------------------------------------------- |
| `DATABASE_URL`     | Conexión a PostgreSQL. Cambia `TU_PASSWORD` por la clave de `postgres`. |
| `PORT`             | Puerto de la API (por defecto 3000).                                    |
| `JWT_SECRET`       | Texto largo y aleatorio para firmar las sesiones.                       |
| `YAPE_APP_KEY`     | Clave que debe enviar la app Android en el header `X-API-KEY`.          |
| `CULQI_PUBLIC_KEY` / `CULQI_SECRET_KEY` | Opcional. Llaves de prueba de Culqi. Vacías = modo demostración. |

Para generar valores aleatorios:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Crea las tablas y los usuarios iniciales:

```bash
npm run db:migrate     # crea todas las tablas
npm run db:usuarios    # crea CEO, Jefe de Planta y Operario
npm run db:demo        # opcional: clientes, pedidos, pagos, empleados y gastos de ejemplo
```

Inicia la API:

```bash
npm run dev            # http://localhost:3000
```

### 4. Frontend

En otra terminal:

```bash
cd frontend
npm install --legacy-peer-deps
npm run dev            # http://localhost:5173
```

Si la API no está en `http://localhost:3000/api`, crea `frontend/.env` con:

```
VITE_API_URL=http://mi-servidor:3000/api
```

### 5. App Android (opcional)

Instala `android/release/VolcanicaYape-1.0.apk` en el celular que recibe los Yape y
configúrala con la IP de la PC y la clave `YAPE_APP_KEY`. Detalles en [android/README.md](android/README.md).

## Publicar en internet

Guía paso a paso con opciones gratuitas (Neon y Render): [PUBLICAR.md](PUBLICAR.md).

## Usuarios iniciales

Creados por `npm run db:usuarios`. **Cambia las contraseñas al entrar** (menú lateral → Cambiar contraseña).

| Rol            | Correo                  | Contraseña            | Acceso                                               |
| -------------- | ----------------------- | --------------------- | ---------------------------------------------------- |
| CEO            | `ceo@volcanica.pe`      | `Volcanica-CEO-2026`  | Todo, incluye planilla, resultados, usuarios y bitácora |
| Jefe de Planta | `jefe@volcanica.pe`     | `Volcanica-Jefe-2026` | Operación, personal, deudas, bidones, caja, gastos y reportes |
| Operario       | `operario@volcanica.pe` | `Volcanica-Oper-2026` | Registrar lavados y mermas                           |

Se pueden definir otras con las variables `SEED_PASS_CEO`, `SEED_PASS_JEFE` y `SEED_PASS_OPERARIO`
antes de correr el comando.

## Comandos útiles

| Dónde      | Comando               | Para qué                                            |
| ---------- | --------------------- | --------------------------------------------------- |
| `backend`  | `npm run dev`         | API con recarga automática                          |
| `backend`  | `npm run typecheck`   | Revisar tipos de TypeScript                         |
| `backend`  | `npm run db:migrate`  | Aplicar migraciones pendientes                      |
| `backend`  | `npx prisma studio`   | Ver y editar la base de datos en el navegador       |
| `backend`  | `npm run db:nube`     | Copiar la base local a una vacía en la nube          |
| `frontend` | `npm run dev`         | Panel web en modo desarrollo                        |
| `frontend` | `npm run build`       | Versión optimizada en `frontend/dist`               |

## Cambios en la base de datos

Al modificar `backend/prisma/schema.prisma`, crea una migración nueva:

```bash
cd backend
npx prisma migrate dev --name describe-el-cambio
```

Y súbela junto con el cambio del schema. En otra PC basta con `npm run db:migrate`.

## Cobros y deudas

Al finalizar una entrega se pueden combinar **varios Yapes, efectivo y transferencia**. Si falta
dinero, el resto queda como deuda o se cobra con un link de pago. En **Deudas** se ve qué clientes
deben bidones o dinero y se registran pagos parciales.

Un pedido completado se puede corregir (CEO y Jefe de Planta) desde Pedidos → Historial: pide un
motivo, guarda qué cambió y ajusta stock, envases del cliente y Caja.

## Personal y planilla

En **Personal** se registran operarios y repartidores y se marca quién trabajó cada día. La planilla
de ambos es `días trabajados × pago por día` (S/ 40 por defecto); el Jefe de Planta cobra sueldo mensual.
Cuando un mes se paga, su asistencia queda bloqueada.

## Validación de direcciones

El botón **Validar** busca la dirección en OpenStreetMap (Nominatim): es gratis y no necesita llave,
pero pocas calles del Perú tienen número de puerta, así que suele ubicar solo la calle. Validar es opcional.

Configura `GEO_CIUDAD` en `backend/.env` (ej. `"Chiclayo, Lambayeque"`) para que busque en tu ciudad.

## Link de pago (pasarela)

Al finalizar un pedido con **Tarjeta (link)** se genera un enlace `/pagar/<código>` para
enviar al cliente por WhatsApp. Sin llaves de Culqi funciona en **modo demostración**:
solo acepta la tarjeta de prueba `4111 1111 1111 1111` (aprueba) o `4000 0000 0000 0002`
(rechaza) y no cobra dinero real.

El link usa la dirección donde abriste el panel. Si es `localhost`, solo abre en la misma PC;
para que el cliente lo abra en su celular, el sistema debe estar publicado en internet.

## Estructura

```
backend/
  prisma/schema.prisma    modelo de datos
  prisma/migrations/      migraciones SQL
  prisma/seed-*.ts        datos iniciales y de demostración
  src/routes/             endpoints de la API
  src/controllers/        lógica de cada módulo
  src/middleware/auth.ts  sesión, roles y bitácora
  src/reportes/           generación de PDF y Excel
android/
  app/src/main/java/...   lector de notificaciones Yape, envío y pantalla
  release/                APK listo para instalar
frontend/
  src/components/         pantallas
  src/components/ui/      componentes base (botones, tarjetas, modales)
  src/lib/                API, sesión y formatos
  src/index.css           colores del tema "Agua clara"
```
