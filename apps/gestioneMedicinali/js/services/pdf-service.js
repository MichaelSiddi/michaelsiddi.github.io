import '../../assets/vendor/jspdf-4.2.1.umd.min.js';
import font from '../../assets/vendor/dejavu-sans.js';
import { displayDate } from '../utils/dates.js';

import { posology, scheduleOn } from '../domain/schedule-engine.js';

export function activeMedicationPDF(state, date) {
  const rows = [];
  for (const med of state.medications) {
    if (med.status !== 'active') continue;
    const schedule = scheduleOn(
      state.schedules.filter((s) => s.medicationId === med.id),
      date,
    );
    if (schedule) rows.push([med.name, med.strength, posology(schedule, med.unit)]);
  }
  rows.sort((a, b) => a[0].localeCompare(b[0], 'it'));
  const { patientFirstName, patientLastName } = state.settings;
  return medicationPDF([patientFirstName, patientLastName].join(' ').trim(), date, rows);
}

export function medicationPDF(patientName, dateISO, rows) {
  const pdf = new globalThis.jspdf.jsPDF({
    unit: 'mm',
    format: 'a4',
    compress: true,
    putOnlyUsedFonts: true,
  });
  pdf.setProperties({ title: 'Farmaci assunti', creator: 'GestioneMedicinali' });
  pdf.addFileToVFS('DejaVuSans.ttf', font);
  pdf.addFont('DejaVuSans.ttf', 'DejaVu', 'normal');
  pdf.setTextColor(30);
  const x = [16, 86, 122];
  const widths = [66, 32, 72];
  const bottom = 278;
  const lineHeight = 5;
  let y = 22;

  pdf.setFont('helvetica', 'bold').setFontSize(22).text('Farmaci assunti', 16, y);
  y += 11;
  pdf.setFont('DejaVu', 'normal').setFontSize(11);
  for (const line of pdf.splitTextToSize(patientName.trim(), 178)) {
    if (y > bottom) {
      pdf.addPage();
      y = 22;
    }
    pdf.text(line, 16, y);
    y += lineHeight;
  }
  if (y + 22 > bottom) {
    pdf.addPage();
    y = 22;
  }
  pdf.setFontSize(10).text('Aggiornato il ' + displayDate(dateISO), 16, y + 2);
  y += 15;

  function tableHeader() {
    pdf.setFont('helvetica', 'bold').setFontSize(11);
    ['Medicinale', 'Dosaggio', 'Posologia'].forEach((label, i) => pdf.text(label, x[i], y));
    pdf
      .setDrawColor(120)
      .setLineWidth(0.3)
      .line(16, y + 3, 194, y + 3);
    pdf.setFont('DejaVu', 'normal').setFontSize(10);
    y += 10;
  }
  function nextPage() {
    pdf.addPage();
    y = 22;
    tableHeader();
  }

  tableHeader();
  for (const row of rows) {
    const cells = widths.map((width, i) => pdf.splitTextToSize(String(row[i] ?? '').normalize('NFC'), width));
    const lines = Math.max(1, ...cells.map((cell) => cell.length));
    // Keep an ordinary row together; continue oversized rows on as many pages as needed.
    const rowHeight = (lines - 1) * lineHeight;
    if (y + rowHeight > bottom && 32 + rowHeight <= bottom) nextPage();
    for (let i = 0; i < lines; i++) {
      if (y > bottom) nextPage();
      cells.forEach((cell, j) => {
        if (cell[i]) pdf.text(cell[i], x[j], y);
      });
      y += lineHeight;
    }
    pdf
      .setDrawColor(212)
      .setLineWidth(0.16)
      .line(16, y - 2, 194, y - 2);
    y += 4;
  }
  if (!rows.length) pdf.text('Nessun farmaco attivo.', 16, y);
  return pdf.output('blob');
}
