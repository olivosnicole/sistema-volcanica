# Volcánica Yape (app Android)

App que lee las notificaciones de **Yape** del celular donde la empresa recibe los pagos y
los envía automáticamente a **Caja** del sistema (aparecen como "App automática").

- Detecta mensajes como *"JUAN PEREZ te envió un pago por S/ 15"*.
- Si no hay internet, guarda los Yapes y los reintenta cada minuto: no se pierde ninguno.
- No se registra dos veces el mismo Yape.
- Solo lee notificaciones de Yape; ignora las de otras apps.

<img src="capturas/app-principal.png" alt="Pantalla de la app" width="300">

## Instalar en el celular

**Desde internet:** si el sistema está publicado, abre su dirección terminada en `/app` en el celular.

**Opción rápida:** copia `release/VolcanicaYape-1.0.apk` al celular y ábrelo. Android pedirá
permitir "instalar apps desconocidas" para el explorador de archivos.

**Desde Android Studio:** *File → Open*, elige esta carpeta `android/`, espera la sincronización de
Gradle, conecta el celular por USB (con depuración USB activa) y pulsa **Run ▶**.

## Configurar

1. Abre la app y pulsa **Dar acceso**. En la lista, activa **Volcánica Yape**.
2. En **Servidor del sistema** escribe:
   - **Dirección:** la IP de la PC donde corre el backend con el puerto, por ejemplo `192.168.1.50:3000`.
     El celular y la PC deben estar en la **misma red Wi-Fi**. Si el sistema está publicado en
     internet, escribe su dirección (`https://...`).
   - **Clave de la app:** el valor de `YAPE_APP_KEY` en `backend/.env`.
3. Pulsa **Guardar y probar**. Debe decir *"Conectado. Guardado."*
4. Opcional: **Enviar un Yape de prueba** registra S/ 1.00 de "PRUEBA APP VOLCANICA" en Caja.
5. En *Ajustes → Batería* del celular, quita la optimización de batería para esta app.

Para saber la IP de la PC, en PowerShell: `ipconfig` → "Dirección IPv4" del adaptador Wi-Fi.
Si no conecta, revisa que el Firewall de Windows permita el puerto 3000.

## Cómo funciona

| Archivo | Qué hace |
| ------- | -------- |
| `YapeListener.kt` | Servicio que recibe las notificaciones del celular (NotificationListenerService). |
| `YapeParser.kt` | Lee remitente y monto del texto de Yape y arma un número de operación estable. |
| `Almacen.kt` | Guarda configuración e historial; los pendientes quedan hasta que el servidor los recibe. |
| `Enviador.kt` | Envía `POST /api/pagos` con el header `X-API-KEY`; `GET /api/app/ping` para probar. |
| `MainActivity.kt` | Pantalla (Jetpack Compose) con acceso, servidor e historial. |

El servidor responde *"ya fue registrado"* si el Yape ya existe; la app lo marca como
**Ya registrado** y no lo reintenta.

Yape no incluye número de operación en la notificación. La app crea uno (`YAPE-XXXXXXXXXX`)
a partir de la notificación para evitar duplicados.

## Desarrollo

- Kotlin 2.1, Jetpack Compose (BOM 2024.12), Android Gradle Plugin 8.7.3, Gradle 8.11.1.
- minSdk 26 (Android 8.0), targetSdk 35.
- Pruebas del lector de Yape: `./gradlew testDebugUnitTest`
- Generar APK: `./gradlew assembleRelease` → `app/build/outputs/apk/release/`

El APK está firmado con la clave de depuración, suficiente para instalarlo directamente.
Para publicarlo en Play Store hay que crear una clave de firma propia.

Si Yape cambia el texto de sus notificaciones, agrega el nuevo formato en `YapeParser.kt`
con su prueba en `YapeParserTest.kt`.
