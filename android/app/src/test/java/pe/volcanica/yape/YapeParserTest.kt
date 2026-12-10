package pe.volcanica.yape

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test

class YapeParserTest {

    @Test
    fun formatoClasicoConCodigo() {
        val y = YapeParser.interpretar("Confirmación de Pago", "JUAN C. PEREZ R. te envió un pago por S/ 15. El cód. de seguridad es: 427")!!
        assertEquals("JUAN C. PEREZ R", y.remitente)
        assertEquals(15.0, y.monto, 0.001)
        assertEquals("427", y.codigoSeguridad)
    }

    @Test
    fun montoConMilesYDecimales() {
        val y = YapeParser.interpretar(null, "Yape! MARIA LOPEZ te envió un pago por S/ 2,500.50")!!
        assertEquals("MARIA LOPEZ", y.remitente)
        assertEquals(2500.50, y.monto, 0.001)
    }

    @Test
    fun montoConComaDecimal() {
        assertEquals(15.5, YapeParser.interpretar(null, "Rosa Quispe te envió un pago por S/ 15,50")!!.monto, 0.001)
    }

    @Test
    fun detalleEnElTitulo() {
        val y = YapeParser.interpretar("Carlos Mendoza te envió un pago por S/ 30", "Toca para ver el detalle")!!
        assertEquals("Carlos Mendoza", y.remitente)
        assertEquals(30.0, y.monto, 0.001)
    }

    @Test
    fun formatoTeYapearon() {
        val y = YapeParser.interpretar("Yape", "Te yapearon S/ 10 - ROSA QUISPE")!!
        assertEquals("ROSA QUISPE", y.remitente)
        assertEquals(10.0, y.monto, 0.001)
    }

    @Test
    fun ignoraNotificacionesQueNoSonPagosRecibidos() {
        assertNull(YapeParser.interpretar("Yape", "Tienes una nueva promoción"))
        assertNull(YapeParser.interpretar("Yape", "Yapeaste S/ 20 a TIENDA X"))
        assertNull(YapeParser.interpretar(null, null))
    }

    @Test
    fun numeroOperacionEstable() {
        val y = YapeDetectado("ANA", 12.0, "123")
        val a = YapeParser.numeroOperacion("clave", 1_700_000_000_000, y)
        assertEquals(a, YapeParser.numeroOperacion("clave", 1_700_000_000_400, y)) // misma notificación
        assertNotEquals(a, YapeParser.numeroOperacion("otra", 1_700_000_000_000, y))
        assertEquals(15, a.length) // "YAPE-" + 10 hex
    }
}
