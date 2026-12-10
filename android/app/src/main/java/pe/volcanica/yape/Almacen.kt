package pe.volcanica.yape

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

enum class Estado { PENDIENTE, ENVIADO, DUPLICADO, ERROR }

/** Un Yape detectado y su estado de envío al sistema. */
data class Registro(
    val numeroOperacion: String,
    val remitente: String,
    val monto: Double,
    val detectadoEn: Long,
    val estado: Estado,
    val intentos: Int = 0,
    val detalle: String? = null,
) {
    fun aJson() = JSONObject()
        .put("numeroOperacion", numeroOperacion)
        .put("remitente", remitente)
        .put("monto", monto)
        .put("detectadoEn", detectadoEn)
        .put("estado", estado.name)
        .put("intentos", intentos)
        .put("detalle", detalle)

    companion object {
        fun deJson(o: JSONObject) = Registro(
            numeroOperacion = o.getString("numeroOperacion"),
            remitente = o.getString("remitente"),
            monto = o.getDouble("monto"),
            detectadoEn = o.getLong("detectadoEn"),
            estado = runCatching { Estado.valueOf(o.getString("estado")) }.getOrDefault(Estado.PENDIENTE),
            intentos = o.optInt("intentos"),
            detalle = o.optString("detalle").takeIf { it.isNotEmpty() && it != "null" },
        )
    }
}

/**
 * Guarda en el celular la configuración y el historial de Yapes.
 * Los pendientes se quedan aquí hasta que el servidor los reciba (no se pierden si no hay internet).
 */
class Almacen(context: Context) {
    private val prefs = context.applicationContext.getSharedPreferences("volcanica_yape", Context.MODE_PRIVATE)

    var urlServidor: String
        get() = prefs.getString("url", "") ?: ""
        set(v) = prefs.edit().putString("url", normalizarUrl(v)).apply()

    var claveApp: String
        get() = prefs.getString("clave", "") ?: ""
        set(v) = prefs.edit().putString("clave", v.trim()).apply()

    val configurado get() = urlServidor.isNotBlank() && claveApp.isNotBlank()

    fun registros(): List<Registro> = synchronized(lock) {
        val arr = JSONArray(prefs.getString("registros", "[]"))
        (0 until arr.length()).map { Registro.deJson(arr.getJSONObject(it)) }
    }

    fun pendientes() = registros().filter { it.estado == Estado.PENDIENTE || it.estado == Estado.ERROR }

    /** Agrega un Yape nuevo. Devuelve false si ya estaba (misma notificación). */
    fun agregar(r: Registro): Boolean = synchronized(lock) {
        val lista = registros()
        if (lista.any { it.numeroOperacion == r.numeroOperacion }) return false
        guardar(listOf(r) + lista)
        true
    }

    fun actualizar(numeroOperacion: String, cambio: (Registro) -> Registro) = synchronized(lock) {
        guardar(registros().map { if (it.numeroOperacion == numeroOperacion) cambio(it) else it })
    }

    fun borrarHistorialEnviado() = synchronized(lock) {
        guardar(registros().filter { it.estado == Estado.PENDIENTE || it.estado == Estado.ERROR })
    }

    // Se conservan los últimos 200 (los pendientes nunca se descartan)
    private fun guardar(lista: List<Registro>) {
        val pend = lista.filter { it.estado == Estado.PENDIENTE || it.estado == Estado.ERROR }
        val resto = lista.filterNot { it in pend }.take((MAX - pend.size).coerceAtLeast(0))
        val final = (pend + resto).sortedByDescending { it.detectadoEn }
        prefs.edit().putString("registros", JSONArray(final.map { it.aJson() }).toString()).apply()
        cambios.forEach { it() }
    }

    companion object {
        private const val MAX = 200
        private val lock = Any()

        /** La pantalla se suscribe aquí para refrescarse cuando cambia el historial. */
        val cambios = mutableSetOf<() -> Unit>()

        /** Acepta "192.168.1.50:3000" o "https://mi-dominio.com" y devuelve ".../api" sin barra final. */
        fun normalizarUrl(v: String): String {
            var u = v.trim().trimEnd('/')
            if (u.isEmpty()) return u
            if (!u.startsWith("http://") && !u.startsWith("https://")) u = "http://$u"
            if (!u.endsWith("/api")) u = "$u/api"
            return u
        }
    }
}
