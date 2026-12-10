package pe.volcanica.yape

import android.content.Intent
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.app.NotificationManagerCompat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

// Colores del tema "Agua clara" (los mismos del sistema web)
private val Turquesa = Color(0xFF0E9F9A)
private val TurquesaOscuro = Color(0xFF0A6F6A)
private val FondoAgua = Color(0xFFF4F9F9)
private val TextoPrincipal = Color(0xFF132523)
private val TextoSuave = Color(0xFF627A77)
private val Ambar = Color(0xFFB45309)
private val Rojo = Color(0xFFB91C1C)

private val Tema = lightColorScheme(
    primary = TurquesaOscuro,
    onPrimary = Color.White,
    primaryContainer = Color(0xFFD2F3EF),
    onPrimaryContainer = Color(0xFF0A3F3D),
    background = FondoAgua,
    surface = Color.White,
    onSurface = TextoPrincipal,
    onSurfaceVariant = TextoSuave,
    outline = Color(0xFFBCCFCC),
)

class MainActivity : ComponentActivity() {
    private var refrescar by mutableIntStateOf(0)
    private val alCambiar: () -> Unit = { runOnUiThread { refrescar++ } }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent { MaterialTheme(colorScheme = Tema) { Pantalla(refrescar) } }
    }

    override fun onStart() {
        super.onStart()
        Almacen.cambios += alCambiar
        refrescar++
        Enviador.enviarPendientes(Almacen(this))
    }

    override fun onStop() {
        Almacen.cambios -= alCambiar
        super.onStop()
    }
}

@Composable
private fun Pantalla(refrescar: Int) {
    val ctx = LocalContext.current
    val almacen = remember { Almacen(ctx) }
    val registros = remember(refrescar) { almacen.registros() }
    val accesoDado = remember(refrescar) {
        NotificationManagerCompat.getEnabledListenerPackages(ctx).contains(ctx.packageName)
    }
    var confirmarPrueba by remember { mutableStateOf(false) }

    Scaffold(containerColor = FondoAgua) { padding ->
        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(padding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item { Encabezado(listo = accesoDado && almacen.configurado) }
            item { TarjetaAcceso(accesoDado) { ctx.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) } }
            item { TarjetaServidor(almacen) }
            item {
                OutlinedButton(
                    onClick = { confirmarPrueba = true },
                    enabled = almacen.configurado,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(14.dp),
                ) { Text("Enviar un Yape de prueba") }
            }
            item { Historial(registros, almacen) }
            items(registros, key = { it.numeroOperacion }) { FilaRegistro(it) }
            if (registros.isEmpty()) {
                item {
                    Text(
                        "Aún no se detectan Yapes. Cuando llegue uno, aparecerá aquí y se enviará a Caja.",
                        color = TextoSuave, fontSize = 14.sp, modifier = Modifier.padding(vertical = 8.dp),
                    )
                }
            }
            item {
                Text(
                    "Consejo: en Ajustes > Batería, quita la optimización para esta app, así Android no la detiene.",
                    color = TextoSuave, fontSize = 12.sp, modifier = Modifier.padding(top = 8.dp),
                )
            }
        }
    }

    if (confirmarPrueba) {
        AlertDialog(
            onDismissRequest = { confirmarPrueba = false },
            title = { Text("Yape de prueba") },
            text = { Text("Se registrará en Caja un pago de S/ 1.00 de \"PRUEBA APP VOLCANICA\". Puedes identificarlo y dejarlo sin asociar a ningún pedido.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmarPrueba = false
                    val ahora = System.currentTimeMillis()
                    YapeListener.procesar(almacen, "prueba-$ahora", ahora, YapeDetectado("PRUEBA APP VOLCANICA", 1.0, null))
                }) { Text("Enviar") }
            },
            dismissButton = { TextButton(onClick = { confirmarPrueba = false }) { Text("Cancelar") } },
        )
    }
}

@Composable
private fun Encabezado(listo: Boolean) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(vertical = 8.dp)) {
        Box(
            Modifier.size(44.dp).background(Color(0xFFD2F3EF), RoundedCornerShape(14.dp)),
            contentAlignment = Alignment.Center,
        ) { Text("💧", fontSize = 22.sp) }
        Spacer(Modifier.width(12.dp))
        Column(Modifier.weight(1f)) {
            Text("Volcánica Yape", fontSize = 20.sp, fontWeight = FontWeight.SemiBold, color = TextoPrincipal)
            Text("Envía los Yapes recibidos a Caja", fontSize = 13.sp, color = TextoSuave)
        }
        Etiqueta(if (listo) "Activa" else "Falta configurar", if (listo) Turquesa else Ambar)
    }
}

@Composable
private fun Tarjeta(contenido: @Composable ColumnScope.() -> Unit) {
    Card(
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        elevation = CardDefaults.cardElevation(0.dp),
        modifier = Modifier.fillMaxWidth(),
    ) { Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp), content = contenido) }
}

@Composable
private fun TarjetaAcceso(dado: Boolean, abrirAjustes: () -> Unit) = Tarjeta {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Icon(
            if (dado) Icons.Filled.CheckCircle else Icons.Filled.Warning, null,
            tint = if (dado) Turquesa else Ambar,
        )
        Spacer(Modifier.width(10.dp))
        Column(Modifier.weight(1f)) {
            Text("Acceso a notificaciones", fontWeight = FontWeight.SemiBold, color = TextoPrincipal)
            Text(
                if (dado) "Concedido. La app lee las notificaciones de Yape." else "Necesario para detectar los Yapes que recibes.",
                fontSize = 13.sp, color = TextoSuave,
            )
        }
    }
    if (!dado) {
        Button(onClick = abrirAjustes, shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth()) {
            Icon(Icons.Filled.Settings, null, Modifier.size(18.dp)); Spacer(Modifier.width(8.dp)); Text("Dar acceso")
        }
    }
}

@Composable
private fun TarjetaServidor(almacen: Almacen) = Tarjeta {
    var url by remember { mutableStateOf(almacen.urlServidor) }
    var clave by remember { mutableStateOf(almacen.claveApp) }
    var mensaje by remember { mutableStateOf<Pair<String, Boolean>?>(null) }
    var probando by remember { mutableStateOf(false) }

    Text("Servidor del sistema", fontWeight = FontWeight.SemiBold, color = TextoPrincipal)
    OutlinedTextField(
        value = url, onValueChange = { url = it; mensaje = null },
        label = { Text("Dirección") }, placeholder = { Text("192.168.1.50:3000") },
        singleLine = true, shape = RoundedCornerShape(14.dp), modifier = Modifier.fillMaxWidth(),
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri),
        supportingText = { Text("IP de la PC con el sistema, o su dirección en internet") },
    )
    OutlinedTextField(
        value = clave, onValueChange = { clave = it; mensaje = null },
        label = { Text("Clave de la app") }, singleLine = true, shape = RoundedCornerShape(14.dp),
        visualTransformation = PasswordVisualTransformation(), modifier = Modifier.fillMaxWidth(),
        supportingText = { Text("Valor de YAPE_APP_KEY en backend/.env") },
    )
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Button(
            onClick = {
                almacen.urlServidor = url; almacen.claveApp = clave; url = almacen.urlServidor
                probando = true; mensaje = null
                Enviador.probar(url, clave) { r ->
                    probando = false
                    mensaje = when (r) {
                        Respuesta.Ok -> "Conectado. Guardado." to true
                        is Respuesta.ClaveInvalida -> "El servidor responde, pero la clave no es correcta." to false
                        is Respuesta.SinConexion -> "No se pudo conectar. Revisa la dirección y que estés en la misma red Wi-Fi." to false
                        is Respuesta.Error -> r.mensaje to false
                        Respuesta.Duplicado -> "Respuesta inesperada" to false
                    }
                    if (r == Respuesta.Ok) Enviador.enviarPendientes(almacen)
                    Almacen.cambios.forEach { it() }
                }
            },
            enabled = url.isNotBlank() && clave.isNotBlank() && !probando,
            shape = RoundedCornerShape(14.dp), modifier = Modifier.weight(1f),
        ) { Text(if (probando) "Probando…" else "Guardar y probar") }
    }
    mensaje?.let { (t, ok) -> Text(t, color = if (ok) TurquesaOscuro else Rojo, fontSize = 13.sp) }
}

@Composable
private fun Historial(registros: List<Registro>, almacen: Almacen) {
    val pendientes = registros.count { it.estado == Estado.PENDIENTE || it.estado == Estado.ERROR }
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 8.dp)) {
        Text("Yapes detectados", fontWeight = FontWeight.SemiBold, color = TextoPrincipal, modifier = Modifier.weight(1f))
        if (pendientes > 0) {
            TextButton(onClick = { Enviador.enviarPendientes(almacen) }) {
                Icon(Icons.Filled.Refresh, null, Modifier.size(16.dp)); Spacer(Modifier.width(4.dp))
                Text("Reintentar ($pendientes)")
            }
        }
    }
}

private val formatoHora = SimpleDateFormat("dd/MM HH:mm", Locale("es", "PE"))

@Composable
private fun FilaRegistro(r: Registro) {
    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(containerColor = Color.White),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(Modifier.padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text(r.remitente, fontWeight = FontWeight.Medium, color = TextoPrincipal, maxLines = 1)
                Text(
                    formatoHora.format(Date(r.detectadoEn)) + (r.detalle?.let { " · $it" } ?: ""),
                    fontSize = 12.sp, color = TextoSuave, maxLines = 2,
                )
            }
            Column(horizontalAlignment = Alignment.End) {
                Text("S/ %.2f".format(r.monto), fontWeight = FontWeight.SemiBold, color = TextoPrincipal)
                when (r.estado) {
                    Estado.ENVIADO -> Etiqueta("En Caja", Turquesa)
                    Estado.DUPLICADO -> Etiqueta("Ya registrado", TextoSuave)
                    Estado.PENDIENTE -> Etiqueta("Pendiente", Ambar)
                    Estado.ERROR -> Etiqueta("Error", Rojo)
                }
            }
        }
    }
}

@Composable
private fun Etiqueta(texto: String, color: Color) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.background(color.copy(alpha = 0.12f), RoundedCornerShape(50)).padding(horizontal = 8.dp, vertical = 3.dp),
    ) {
        Box(Modifier.size(6.dp).background(color, CircleShape))
        Spacer(Modifier.width(5.dp))
        Text(texto, color = color, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
    }
}
