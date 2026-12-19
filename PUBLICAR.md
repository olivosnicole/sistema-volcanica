# Publicar en internet (gratis)

- **Neon**: base de datos PostgreSQL.
- **Render**: un solo servicio con el panel web y la API. La configuración está en `render.yaml`.

Sigue el orden: la base se carga **antes** de crear el servicio.

## 1. Cambia las contraseñas iniciales

Las del README son públicas. En el sistema de tu PC, entra con cada cuenta (CEO, jefe y operario) y usa
**Cambiar contraseña**. En internet el sistema rechaza las iniciales.

## 2. Crea la base en Neon

1. Regístrate en <https://neon.com> y crea un proyecto: **Postgres 17**, región **AWS US East 1 (N. Virginia)**.
2. Pulsa **Connect**, desactiva **Connection pooling** y copia la dirección. Se parece a:

   ```
   postgresql://usuario:clave@ep-algo.us-east-1.aws.neon.tech/neondb?sslmode=require
   ```

Esa dirección es secreta: da acceso a todos los datos.

## 3. Copia tus datos a Neon

En `backend/.env` agrega una línea con esa dirección:

```
NUBE_DATABASE_URL="postgresql://..."
```

Luego ejecuta:

```powershell
npm --prefix backend run db:nube
```

El comando solo lee la base de tu PC. Se detiene si hay contraseñas iniciales o si la base de Neon no está
vacía, y al final compara la cantidad de registros. Cuando diga **Listo**, borra la línea `NUBE_DATABASE_URL`.

Necesita las herramientas de PostgreSQL 17 (`pg_dump` y `psql`), que vienen con el instalador.

## 4. Crea el servicio en Render

1. Regístrate en <https://render.com> con GitHub.
2. **New → Blueprint** y elige el repositorio. Render lee `render.yaml`.
3. En `DATABASE_URL` pega la dirección de Neon, con `&connect_timeout=30` al final
   (Neon también se duerme y tarda unos segundos en responder).
4. Confirma y espera a que el estado sea **Live**.

La dirección será parecida a `https://volcanica.onrender.com`. `JWT_SECRET` y `YAPE_APP_KEY` se generan solas.

## 5. Conecta la app Android

Abre `https://tu-direccion.onrender.com/app` en el celular para descargarla (también hay un botón en Caja).
En la app pon la dirección de Render (con `https://`) y la clave `YAPE_APP_KEY`, que está en Render → tu
servicio → **Environment**.

## 6. Dominio propio (opcional)

Compra el dominio donde prefieras. En Render → **Settings → Custom Domains** agrégalo y copia los registros
DNS que te indique en el panel del dominio.

## Después

- **Actualizar el sistema:** cuando los cambios estén en `main`, pulsa **Manual Deploy → Deploy latest commit** en
  Render; las migraciones se aplican solas. Si conectas tu cuenta de GitHub en Render, se publica automáticamente.
- **Datos separados:** desde que publicas, la base de tu PC y la de Neon son distintas. Lo que registres en una
  no aparece en la otra.
- **Plan gratuito:** tras 15 minutos sin uso el servicio se duerme y la primera visita tarda cerca de un minuto.
  Ábrelo antes de una presentación. Un Yape que llegue mientras duerme puede demorar o no registrarse: revisa Caja.
- **Link de pago:** sin llaves de Culqi sigue en modo demostración y no cobra dinero real.

## Si algo falla

| Qué ves | Qué hacer |
| ------- | --------- |
| El servicio no arranca y el registro dice `P1001` | Render no llega a Neon. Revisa `DATABASE_URL` y que tenga `&connect_timeout=30`. |
| `P3005` o errores de tablas que ya existen | La base no se cargó con `npm run db:nube`. Crea una base vacía en Neon y repite el paso 3. |
| "Esa es una contraseña inicial y es pública" | Falta el paso 1. Cámbiala en tu PC y repite el paso 3 con una base vacía. |
| `/api/salud` responde "Sin conexión a la base de datos" | Neon está caído o cambió la contraseña de la base. |
