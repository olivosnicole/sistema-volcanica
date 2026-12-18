// Dibuja un Reporte (ver datos.ts) como PDF (pdfkit) o Excel (exceljs).
import path from 'path';
import fs from 'fs';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import type { Reporte, Columna, Fila } from './datos';

const AZUL = '#0a6f6a'; // turquesa oscuro (tema Agua clara)
const AZUL_CLARO = '#ecfaf8';
const GRIS = '#627a77';
const GRIS_LINEA = '#d9e6e4';
const TEXTO = '#132523';
const ROJO = '#dc2626';

const LOGO = path.join(__dirname, '..', '..', 'assets', 'Logo_Volcanica_blue.png');

const esNumerica = (c: Columna) => c.tipo === 'numero' || c.tipo === 'soles' || c.tipo === 'porcentaje';

function formatear(v: unknown, c: Columna): string {
  if (v === null || v === undefined || v === '') return '';
  switch (c.tipo) {
    case 'soles': {
      const x = Number(v);
      const t = `S/ ${Math.abs(x).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      return x < 0 ? `(${t})` : t;
    }
    case 'numero': return Number(v).toLocaleString('es-PE');
    case 'porcentaje': return `${Number(v).toFixed(1)}%`;
    case 'fecha': return new Date(v as Date).toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' });
    case 'fechaHora':
      return new Date(v as Date).toLocaleString('es-PE', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    default: return String(v);
  }
}

const generado = (usuario: string) =>
  `Generado el ${new Date().toLocaleString('es-PE', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })} por ${usuario}`;

// =====================================================================
// PDF
// =====================================================================

export function generarPdf(r: Reporte, usuario: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: r.horizontal ? 'landscape' : 'portrait',
      margins: { top: 40, bottom: 50, left: 40, right: 40 },
      bufferPages: true,
      info: { Title: `${r.titulo} - ${r.periodo}`, Author: 'Volcánica', Creator: 'Sistema Volcánica' },
    });
    const partes: Buffer[] = [];
    doc.on('data', (b: Buffer) => partes.push(b));
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.on('error', reject);

    const izq = doc.page.margins.left;
    const ancho = doc.page.width - izq - doc.page.margins.right;
    const limiteY = () => doc.page.height - doc.page.margins.bottom;

    // ---------- Encabezado ----------
    const y0 = doc.page.margins.top;
    if (fs.existsSync(LOGO)) doc.image(LOGO, izq, y0, { height: 42 });
    doc.fillColor(AZUL).font('Helvetica-Bold').fontSize(16).text('Volcánica', izq + 52, y0 + 4);
    doc.fillColor(GRIS).font('Helvetica').fontSize(9).text('Agua de mesa · Sistema de gestión', izq + 52, y0 + 24);
    doc.fillColor(TEXTO).font('Helvetica-Bold').fontSize(15).text(r.titulo, izq, y0 + 2, { width: ancho, align: 'right' });
    doc.fillColor(GRIS).font('Helvetica').fontSize(10).text(r.periodo, izq, y0 + 22, { width: ancho, align: 'right' });
    doc.moveTo(izq, y0 + 52).lineTo(izq + ancho, y0 + 52).lineWidth(2).strokeColor(AZUL).stroke();
    let y = y0 + 64;

    // ---------- Resumen en tarjetas ----------
    if (r.resumen.length) {
      const porFila = r.horizontal ? 4 : 3;
      const gap = 8;
      const w = (ancho - gap * (porFila - 1)) / porFila;
      const h = 40;
      r.resumen.forEach((item, i) => {
        const col = i % porFila;
        const fila = Math.floor(i / porFila);
        const x = izq + col * (w + gap);
        const yy = y + fila * (h + gap);
        doc.roundedRect(x, yy, w, h, 5).fillColor(AZUL_CLARO).fill();
        doc.fillColor(GRIS).font('Helvetica').fontSize(7.5).text(item.label.toUpperCase(), x + 9, yy + 7, { width: w - 18, lineBreak: false, ellipsis: true });
        const negativo = item.valor.includes('-');
        doc.fillColor(negativo ? ROJO : TEXTO).font('Helvetica-Bold').fontSize(12).text(item.valor, x + 9, yy + 20, { width: w - 18, lineBreak: false, ellipsis: true });
      });
      y += Math.ceil(r.resumen.length / porFila) * (h + gap) + 8;
    }

    // ---------- Tabla ----------
    const pesos = r.columnas.reduce((s, c) => s + (c.ancho ?? 10), 0);
    const anchos = r.columnas.map((c) => ((c.ancho ?? 10) / pesos) * ancho);
    const ALTO = 17;
    const PAD = 5;

    const encabezado = () => {
      doc.rect(izq, y, ancho, ALTO + 2).fillColor(AZUL).fill();
      let x = izq;
      r.columnas.forEach((c, i) => {
        doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8)
          .text(c.titulo, x + PAD, y + 6, { width: anchos[i] - PAD * 2, align: esNumerica(c) ? 'right' : 'left', lineBreak: false, ellipsis: true });
        x += anchos[i];
      });
      y += ALTO + 2;
    };

    const dibujarFila = (f: Fila, idx: number) => {
      if (y + ALTO > limiteY()) {
        doc.addPage();
        y = doc.page.margins.top;
        encabezado();
      }
      const estilo = f._estilo;
      if (estilo === 'total') {
        doc.rect(izq, y, ancho, ALTO + 2).fillColor(AZUL_CLARO).fill();
        doc.moveTo(izq, y).lineTo(izq + ancho, y).lineWidth(1).strokeColor(AZUL).stroke();
      } else if (estilo === 'seccion') {
        doc.rect(izq, y, ancho, ALTO).fillColor('#f4f9f9').fill();
      } else if (idx % 2 === 1 && !estilo) {
        doc.rect(izq, y, ancho, ALTO).fillColor('#f4f9f9').fill();
      }
      let x = izq;
      r.columnas.forEach((c, i) => {
        const v = f[c.key];
        const negativo = typeof v === 'number' && v < 0 && c.tipo === 'soles' && estilo === 'total';
        const sangria = i === 0 && estilo === 'detalle' ? 14 : 0;
        doc.fillColor(negativo ? ROJO : estilo === 'detalle' ? GRIS : TEXTO)
          .font(estilo === 'total' || estilo === 'seccion' ? 'Helvetica-Bold' : 'Helvetica')
          .fontSize(8.5)
          .text(formatear(v, c), x + PAD + sangria, y + 5, {
            width: anchos[i] - PAD * 2 - sangria,
            align: esNumerica(c) ? 'right' : 'left',
            height: 12, // una sola línea: lo que no entra se corta con «…»
            ellipsis: true,
          });
        x += anchos[i];
      });
      y += estilo === 'total' ? ALTO + 2 : ALTO;
      if (!estilo) doc.moveTo(izq, y).lineTo(izq + ancho, y).lineWidth(0.5).strokeColor(GRIS_LINEA).stroke();
    };

    encabezado();
    if (r.filas.length === 0) {
      doc.fillColor(GRIS).font('Helvetica-Oblique').fontSize(9).text('Sin registros en el periodo.', izq, y + 8, { width: ancho, align: 'center' });
      y += 28;
    }
    r.filas.forEach(dibujarFila);
    if (r.totales) dibujarFila(r.totales, 0);

    // ---------- Notas ----------
    if (r.notas?.length) {
      y += 12;
      for (const nota of r.notas) {
        const h = doc.font('Helvetica').fontSize(8).heightOfString(`• ${nota}`, { width: ancho });
        if (y + h > limiteY()) {
          doc.addPage();
          y = doc.page.margins.top;
        }
        doc.fillColor(GRIS).text(`• ${nota}`, izq, y, { width: ancho });
        y += h + 3;
      }
    }

    // ---------- Pie de página en todas las hojas ----------
    const rango = doc.bufferedPageRange();
    for (let i = 0; i < rango.count; i++) {
      doc.switchToPage(rango.start + i);
      const yp = doc.page.height - 32;
      const margenInferior = doc.page.margins.bottom;
      doc.page.margins.bottom = 0; // permite escribir en el margen sin crear una hoja nueva
      doc.moveTo(izq, yp - 6).lineTo(izq + ancho, yp - 6).lineWidth(0.5).strokeColor(GRIS_LINEA).stroke();
      doc.fillColor(GRIS).font('Helvetica').fontSize(7.5);
      doc.text(generado(usuario), izq, yp, { width: ancho * 0.7, lineBreak: false });
      doc.text(`Página ${i + 1} de ${rango.count}`, izq, yp, { width: ancho, align: 'right', lineBreak: false });
      doc.page.margins.bottom = margenInferior;
    }

    doc.end();
  });
}

// =====================================================================
// EXCEL
// =====================================================================

// Excel no maneja zonas horarias: se guarda la hora local como si fuera UTC para que se vea igual
const aHoraLocal = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000);

export async function generarExcel(r: Reporte, usuario: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Sistema Volcánica';
  wb.created = new Date();
  const ws = wb.addWorksheet(r.titulo.slice(0, 31), {
    pageSetup: { orientation: r.horizontal ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
    views: [{ showGridLines: false }],
  });
  const nCols = r.columnas.length;
  const ultimaCol = String.fromCharCode(64 + Math.min(nCols, 26));

  // Encabezado
  ws.mergeCells(`A1:${ultimaCol}1`);
  ws.getCell('A1').value = `Volcánica · ${r.titulo}`;
  ws.getCell('A1').font = { bold: true, size: 15, color: { argb: 'FF0A6F6A' } };
  ws.mergeCells(`A2:${ultimaCol}2`);
  ws.getCell('A2').value = r.periodo;
  ws.getCell('A2').font = { size: 11, color: { argb: 'FF627A77' } };
  ws.mergeCells(`A3:${ultimaCol}3`);
  ws.getCell('A3').value = generado(usuario);
  ws.getCell('A3').font = { size: 9, italic: true, color: { argb: 'FF8CA4A1' } };

  // Resumen (etiqueta | valor)
  let fila = 5;
  for (const item of r.resumen) {
    ws.getCell(fila, 1).value = item.label;
    ws.getCell(fila, 1).font = { color: { argb: 'FF627A77' } };
    ws.getCell(fila, 2).value = item.valor;
    ws.getCell(fila, 2).font = { bold: true };
    fila++;
  }
  fila += 1;

  // Tabla
  const inicioTabla = fila;
  r.columnas.forEach((c, i) => {
    const cell = ws.getCell(fila, i + 1);
    cell.value = c.titulo;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A6F6A' } };
    cell.alignment = { horizontal: esNumerica(c) ? 'right' : 'left', vertical: 'middle' };
  });
  ws.getRow(fila).height = 20;
  fila++;

  const formatoNum = (c: Columna) =>
    c.tipo === 'soles' ? '"S/" #,##0.00;[Red]("S/" #,##0.00)' :
    c.tipo === 'numero' ? '#,##0' :
    c.tipo === 'porcentaje' ? '0.0"%"' :
    c.tipo === 'fecha' ? 'dd/mm/yyyy' :
    c.tipo === 'fechaHora' ? 'dd/mm/yyyy hh:mm' : undefined;

  const escribir = (f: Fila, zebra: boolean) => {
    r.columnas.forEach((c, i) => {
      const cell = ws.getCell(fila, i + 1);
      const v = f[c.key];
      // Excel guarda números y fechas reales (se pueden sumar y filtrar)
      cell.value = v === undefined || v === null ? null : c.tipo === 'fecha' || c.tipo === 'fechaHora' ? aHoraLocal(new Date(v as Date)) : (v as ExcelJS.CellValue);
      const fmt = formatoNum(c);
      if (fmt) cell.numFmt = fmt;
      if (esNumerica(c)) cell.alignment = { horizontal: 'right' };
      if (f._estilo === 'total' || f._estilo === 'seccion') cell.font = { bold: true };
      if (f._estilo === 'detalle') {
        cell.font = { color: { argb: 'FF627A77' } };
        if (i === 0) cell.alignment = { indent: 2 };
      }
      if (f._estilo === 'total') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFAF8' } };
        cell.border = { top: { style: 'medium', color: { argb: 'FF0A6F6A' } } };
      } else if (zebra) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F9F9' } };
      }
      if (!f._estilo) cell.border = { bottom: { style: 'thin', color: { argb: 'FFD9E6E4' } } };
    });
    fila++;
  };
  r.filas.forEach((f, i) => escribir(f, i % 2 === 1 && !f._estilo));
  if (r.totales) escribir(r.totales, false);

  // Filtros y encabezado fijo para tablas de detalle
  if (r.filas.length > 1 && !r.filas.some((f) => f._estilo)) {
    ws.autoFilter = { from: { row: inicioTabla, column: 1 }, to: { row: inicioTabla + r.filas.length, column: nCols } };
    ws.views = [{ state: 'frozen', ySplit: inicioTabla, showGridLines: false }];
  }

  // Anchos
  r.columnas.forEach((c, i) => {
    ws.getColumn(i + 1).width = Math.max(c.tipo === 'fechaHora' ? 17 : 10, Math.round((c.ancho ?? 10) * 1.1));
  });
  ws.getColumn(1).width = Math.max(ws.getColumn(1).width ?? 10, 26); // etiquetas del resumen

  if (r.notas?.length) {
    fila++;
    for (const nota of r.notas) {
      ws.mergeCells(fila, 1, fila, nCols);
      ws.getCell(fila, 1).value = `• ${nota}`;
      ws.getCell(fila, 1).font = { size: 9, color: { argb: 'FF627A77' } };
      ws.getCell(fila, 1).alignment = { wrapText: true };
      fila++;
    }
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}
