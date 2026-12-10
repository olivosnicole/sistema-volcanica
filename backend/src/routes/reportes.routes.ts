import { Router } from 'express';
import { REPORTES, leerPeriodo, type TipoReporte } from '../reportes/datos';
import { generarPdf, generarExcel } from '../reportes/render';

// GET /api/reportes/:tipo.:formato?mes=YYYY-MM  o  ?desde=YYYY-MM-DD&hasta=YYYY-MM-DD
//   tipo: ventas | caja | gastos | inventario | planilla | resultados
//   formato: pdf (se abre en el navegador) | xlsx (se descarga)
const router = Router();

router.get('/:tipo.:formato', async (req, res) => {
  const tipo = req.params.tipo as TipoReporte;
  const formato = req.params.formato;
  const def = REPORTES[tipo];
  if (!def) return res.status(404).json({ error: 'Reporte no encontrado' });
  if (formato !== 'pdf' && formato !== 'xlsx') return res.status(400).json({ error: 'Formato inválido (pdf o xlsx)' });
  const rol = req.usuario?.rol;
  if (!rol || !(def.roles as readonly string[]).includes(rol)) return res.status(403).json({ error: 'No tienes permiso para este reporte' });

  try {
    const periodo = leerPeriodo(req.query as Record<string, unknown>);
    const reporte = await def.fn(periodo);
    const usuario = req.usuario!.nombre;
    if (formato === 'pdf') {
      const buf = await generarPdf(reporte, usuario);
      res.setHeader('Content-Type', 'application/pdf');
      // inline: el navegador lo muestra en vez de descargarlo
      res.setHeader('Content-Disposition', `inline; filename="${reporte.archivo}.pdf"`);
      return res.send(buf);
    }
    const buf = await generarExcel(reporte, usuario);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${reporte.archivo}.xlsx"`);
    res.send(buf);
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('El periodo')) return res.status(400).json({ error: e.message });
    console.error(e);
    res.status(500).json({ error: 'No se pudo generar el reporte' });
  }
});

export default router;
