package pe.volcanica.yape

import android.app.Notification
import android.os.Handler
import android.os.Looper
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import android.util.Log

/**
 * Escucha las notificaciones del celular. Cuando llega una de Yape con un pago recibido,
 * la guarda y la envía al sistema. Si no hay internet, reintenta cada minuto.
 */
class YapeListener : NotificationListenerService() {

    private val handler = Handler(Looper.getMainLooper())
    private lateinit var almacen: Almacen

    private val reintento = object : Runnable {
        override fun run() {
            if (almacen.pendientes().isNotEmpty()) Enviador.enviarPendientes(almacen)
            handler.postDelayed(this, REINTENTO_MS)
        }
    }

    override fun onCreate() {
        super.onCreate()
        almacen = Almacen(this)
    }

    override fun onListenerConnected() {
        conectado = true
        Almacen.cambios.forEach { it() }
        handler.removeCallbacks(reintento)
        handler.post(reintento)
    }

    override fun onListenerDisconnected() {
        conectado = false
        Almacen.cambios.forEach { it() }
        handler.removeCallbacks(reintento)
    }

    override fun onNotificationPosted(sbn: StatusBarNotification) {
        if (sbn.packageName !in YapeParser.PAQUETES_YAPE) return
        val n = sbn.notification
        if (n.flags and Notification.FLAG_GROUP_SUMMARY != 0) return

        val extras = n.extras
        val titulo = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString()
        val texto = (extras.getCharSequence(Notification.EXTRA_BIG_TEXT) ?: extras.getCharSequence(Notification.EXTRA_TEXT))?.toString()

        val yape = YapeParser.interpretar(titulo, texto)
        if (yape == null) {
            Log.d(TAG, "Notificación de Yape sin pago reconocible: $titulo | $texto")
            return
        }
        procesar(almacen, sbn.key, sbn.postTime, yape)
    }

    companion object {
        private const val TAG = "VolcanicaYape"
        private const val REINTENTO_MS = 60_000L

        /** true mientras Android tiene conectado el lector de notificaciones */
        @Volatile var conectado = false

        /** Guarda el Yape y lo envía. Se usa también para el "Yape de prueba" de la pantalla. */
        fun procesar(almacen: Almacen, clave: String, cuando: Long, yape: YapeDetectado) {
            val registro = Registro(
                numeroOperacion = YapeParser.numeroOperacion(clave, cuando, yape),
                remitente = yape.remitente,
                monto = yape.monto,
                detectadoEn = cuando,
                estado = Estado.PENDIENTE,
            )
            if (almacen.agregar(registro)) Enviador.enviarPendientes(almacen)
        }
    }
}
