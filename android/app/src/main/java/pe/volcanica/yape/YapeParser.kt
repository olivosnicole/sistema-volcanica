package pe.volcanica.yape

import java.security.MessageDigest

/** Pago leído de una notificación de Yape. */
data class YapeDetectado(
    val remitente: String,
    val monto: Double,
    val codigoSeguridad: String?,
)

/**
 * Interpreta el texto de las notificaciones de Yape.
 *
 * Formatos conocidos (Yape cambia el texto a veces, por eso se aceptan variantes):
 *   "JUAN C. PEREZ R. te envió un pago por S/ 15. El cód. de seguridad es: 427"
 *   "Yape! MARIA LOPEZ te envió un pago por S/ 2,500.50"
 *   "Te yapearon S/ 10 - ROSA QUISPE"
 */
object YapeParser {

    /** Paquetes de Yape (BCP). Solo se leen notificaciones de estas apps. */
    val PAQUETES_YAPE = setOf(
        "com.bcp.innovacxion.yapeapp",
        "com.bcp.yape",
    )

    private val MONTO = """S/\.?\s*([\d.,]+\d)"""

    // "<nombre> te envió/yapeó un pago por S/ 15"
    private val formatoEnvio = Regex(
        """^(?:Yape!?\s*)?(.+?)\s+te\s+(?:envi[oó]|yape[oó])\s+(?:un\s+pago\s+(?:por|de)\s+)?$MONTO""",
        RegexOption.IGNORE_CASE,
    )

    // "Te yapearon S/ 10 - <nombre>"  /  "Recibiste S/ 10 de <nombre>"
    private val formatoRecibido = Regex(
        """^(?:te\s+yapearon|recibiste(?:\s+un\s+yape\s+de)?)\s+$MONTO\s*(?:-|de|,)?\s*(.*)$""",
        RegexOption.IGNORE_CASE,
    )

    private val codigo = Regex("""c[oó]d(?:igo)?\.?\s+de\s+seguridad\s+es:?\s*(\d{3,})""", RegexOption.IGNORE_CASE)

    fun interpretar(titulo: String?, texto: String?): YapeDetectado? {
        // Algunas versiones ponen el detalle en el título y otras en el texto.
        val candidatos = listOfNotNull(texto, titulo, listOfNotNull(titulo, texto).joinToString(" "))
            .map { it.replace(' ', ' ').replace(Regex("\\s+"), " ").trim() }
            .filter { it.isNotEmpty() }

        for (t in candidatos) {
            formatoEnvio.find(t)?.let { m ->
                val monto = aMonto(m.groupValues[2]) ?: return@let
                return YapeDetectado(limpiarNombre(m.groupValues[1]), monto, codigo.find(t)?.groupValues?.get(1))
            }
            formatoRecibido.find(t)?.let { m ->
                val monto = aMonto(m.groupValues[1]) ?: return@let
                val nombre = limpiarNombre(m.groupValues[2].substringBefore(".").ifBlank { "Yape" })
                return YapeDetectado(nombre, monto, codigo.find(t)?.groupValues?.get(1))
            }
        }
        return null
    }

    /** "2,500.50" -> 2500.5 ; "15" -> 15.0 ; "15,50" -> 15.5 */
    internal fun aMonto(texto: String): Double? {
        val t = texto.trim().trimEnd('.', ',')
        val normal = when {
            t.contains(',') && t.contains('.') -> t.replace(",", "")
            t.contains(',') && t.substringAfterLast(',').length == 2 -> t.replace(',', '.')
            else -> t.replace(",", "")
        }
        return normal.toDoubleOrNull()?.takeIf { it > 0 }
    }

    private fun limpiarNombre(n: String) =
        n.trim().trim('.', ',', '-', ':').replace(Regex("\\s+"), " ").take(120)

    /**
     * Las notificaciones de Yape no traen número de operación, así que se arma uno estable
     * a partir de la notificación. Si Android la vuelve a mostrar, sale el mismo código y
     * el servidor la rechaza como duplicada (no se cobra dos veces).
     */
    fun numeroOperacion(claveNotificacion: String, cuando: Long, d: YapeDetectado): String {
        val base = "$claveNotificacion|${cuando / 1000}|${d.remitente}|${d.monto}|${d.codigoSeguridad}"
        val hash = MessageDigest.getInstance("SHA-256").digest(base.toByteArray())
            .take(5).joinToString("") { "%02X".format(it) }
        return "YAPE-$hash"
    }
}
