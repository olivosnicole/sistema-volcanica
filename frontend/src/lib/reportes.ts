import { API_URL, sesion } from './api';

export type TipoReporte = 'ventas' | 'caja' | 'gastos' | 'inventario' | 'planilla' | 'resultados';
export type FormatoReporte = 'pdf' | 'xlsx';

// PDF: se abre en una pestaña nueva (para ver o imprimir). Excel: se descarga.
// El reporte pide el token de sesión, por eso se descarga con fetch y se abre como blob.
export async function abrirReporte(tipo: TipoReporte, formato: FormatoReporte, params: Record<string, string>) {
  // La pestaña se abre ANTES del fetch (dentro del clic) para que el navegador no la bloquee
  const pestana = formato === 'pdf' ? window.open('', '_blank') : null;
  if (pestana) {
    pestana.document.title = 'Generando reporte…';
    pestana.document.body.innerHTML =
      '<p style="font-family:system-ui,sans-serif;color:#475569;padding:2rem">Generando reporte…</p>';
  }
  try {
    const res = await fetch(`${API_URL}/reportes/${tipo}.${formato}?${new URLSearchParams(params)}`, {
      headers: { Authorization: `Bearer ${sesion.token() ?? ''}` },
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body?.error || `Error ${res.status}`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    if (formato === 'pdf') {
      if (pestana) pestana.location.href = url;
      else window.open(url, '_blank'); // si el navegador bloqueó la pestaña previa
    } else {
      const nombre = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? `${tipo}.xlsx`;
      const a = document.createElement('a');
      a.href = url;
      a.download = nombre;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch (e) {
    pestana?.close();
    throw e;
  }
}
