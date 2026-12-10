package pe.volcanica.yape

import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/** Resultado de hablar con el servidor de Volcánica. */
sealed class Respuesta {
    data object Ok : Respuesta()
    data object Duplicado : Respuesta()
    data class ClaveInvalida(val mensaje: String) : Respuesta()
    data class SinConexion(val mensaje: String) : Respuesta()
    data class Error(val mensaje: String) : Respuesta()
}

/** Envía los Yapes al endpoint POST /api/pagos con la clave X-API-KEY. */
object Enviador {
    private val hilo = Executors.newSingleThreadExecutor()

    /** Envía todos los pendientes en segundo plano, uno por uno. */
    fun enviarPendientes(almacen: Almacen, alTerminar: (() -> Unit)? = null) {
        hilo.execute {
            if (almacen.configurado) {
                for (r in almacen.pendientes().sortedBy { it.detectadoEn }) {
                    val resp = enviar(almacen, r)
                    almacen.actualizar(r.numeroOperacion) {
                        when (resp) {
                            Respuesta.Ok -> it.copy(estado = Estado.ENVIADO, intentos = it.intentos + 1, detalle = null)
                            Respuesta.Duplicado -> it.copy(estado = Estado.DUPLICADO, intentos = it.intentos + 1, detalle = "Ya estaba registrado en el sistema")
                            is Respuesta.SinConexion -> it.copy(estado = Estado.PENDIENTE, intentos = it.intentos + 1, detalle = resp.mensaje)
                            is Respuesta.ClaveInvalida -> it.copy(estado = Estado.ERROR, intentos = it.intentos + 1, detalle = resp.mensaje)
                            is Respuesta.Error -> it.copy(estado = Estado.ERROR, intentos = it.intentos + 1, detalle = resp.mensaje)
                        }
                    }
                    // Sin conexión o clave mala: no tiene sentido seguir con el resto ahora
                    if (resp is Respuesta.SinConexion || resp is Respuesta.ClaveInvalida) break
                }
            }
            alTerminar?.invoke()
        }
    }

    /** Comprueba servidor y clave (GET /api/app/ping). */
    fun probar(url: String, clave: String, alTerminar: (Respuesta) -> Unit) {
        hilo.execute { alTerminar(pedir("GET", "${Almacen.normalizarUrl(url)}/app/ping", clave, null).first) }
    }

    private fun enviar(almacen: Almacen, r: Registro): Respuesta {
        val cuerpo = JSONObject()
            .put("monto", r.monto)
            .put("metodoPago", "Yape")
            .put("numeroOperacion", r.numeroOperacion)
            .put("remitente", r.remitente)
        return pedir("POST", "${almacen.urlServidor}/pagos", almacen.claveApp, cuerpo.toString()).first
    }

    private fun pedir(metodo: String, url: String, clave: String, cuerpo: String?): Pair<Respuesta, String?> {
        val con = try {
            URL(url).openConnection() as HttpURLConnection
        } catch (e: Exception) {
            return Respuesta.Error("Dirección del servidor no válida") to null
        }
        return try {
            con.requestMethod = metodo
            con.connectTimeout = 8000
            con.readTimeout = 10000
            con.setRequestProperty("X-API-KEY", clave)
            con.setRequestProperty("Accept", "application/json")
            if (cuerpo != null) {
                con.doOutput = true
                con.setRequestProperty("Content-Type", "application/json; charset=utf-8")
                con.outputStream.use { it.write(cuerpo.toByteArray()) }
            }
            val codigo = con.responseCode
            val texto = (if (codigo < 400) con.inputStream else con.errorStream)?.bufferedReader()?.use { it.readText() }
            val error = texto?.let { runCatching { JSONObject(it).optString("error") }.getOrNull() }?.takeIf { it.isNotBlank() }
            val resp = when {
                codigo in 200..299 -> Respuesta.Ok
                codigo == 400 && error?.contains("ya fue registrado", ignoreCase = true) == true -> Respuesta.Duplicado
                codigo == 401 || codigo == 403 -> Respuesta.ClaveInvalida(error ?: "Clave de la app inválida")
                codigo >= 500 -> Respuesta.SinConexion("El servidor respondió con error $codigo")
                else -> Respuesta.Error(error ?: "Respuesta inesperada ($codigo)")
            }
            resp to texto
        } catch (e: IOException) {
            Respuesta.SinConexion("Sin conexión con el servidor") to null
        } finally {
            con.disconnect()
        }
    }
}
