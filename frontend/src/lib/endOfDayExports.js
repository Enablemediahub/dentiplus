import { getPaymentProcedureGroups } from './endOfDayReport.js';

function money(value) {
  return `GHS ${Number(value ?? 0).toFixed(2)}`;
}

function methodLabel(value) {
  const labels = {
    cash: 'Cash',
    mobile_money: 'Mobile Money',
    card: 'Card',
    paystack: 'Paystack',
    pos_momo: 'POS MoMo',
    pos_card: 'POS Card',
    check: 'Check',
    cheque: 'Check',
    bank: 'Bank',
    bank_transfer: 'Bank Transfer',
    insurance: 'Insurance',
  };
  return labels[String(value ?? '').toLowerCase()] ?? String(value ?? 'Other');
}

function chargeDetails(item) {
  const procedures = (item.procedures ?? []).map((line) => `${line.name} (${money(line.amount)})`).join('; ');
  if (procedures) return procedures;
  if (item.kind === 'store') return item.items || 'Store sale';
  return item.billType === 'procedure_charge' ? 'Procedure details unavailable' : '';
}

function billTypeLabel(billType) {
  const labels = {
    procedure_charge: 'Procedure bill',
    frontdesk_fees: 'Registration / consultation',
    store_sale: 'Store sale',
  };
  return labels[String(billType ?? '').toLowerCase()] ?? String(billType ?? 'Payment');
}

function reportSections(report) {
  const paymentProcedureGroups = getPaymentProcedureGroups(report);
  const paymentProcedureRows = [[
    'Recorded', 'Receipt / sale', 'Patient / folder', 'Charge type',
    'Procedure(s) / items', 'Bill amount (GHS)', 'Amount received (GHS)', 'Reference',
  ]];

  paymentProcedureGroups.groups.forEach((group) => {
    paymentProcedureRows.push([
      `${methodLabel(group.method)} total — ${group.count} transactions`,
      '', '', '', '', '', Number(group.amount.toFixed(2)), '',
    ]);
    group.transactions.forEach((item) => paymentProcedureRows.push([
      item.time,
      item.receiptNumber || (item.saleId ? `Sale ${item.saleId}` : ''),
      `${item.patientName}${item.folderId ? ` (${item.folderId})` : ''}`,
      billTypeLabel(item.billType),
      chargeDetails(item),
      item.billAmount == null ? '' : Number(item.billAmount),
      Number(item.amount ?? 0),
      item.transactionId,
    ]));
  });

  if (paymentProcedureGroups.proceduresWithoutPayment.length) {
    paymentProcedureRows.push(['Procedure bills without a payment recorded today', '', '', '', '', '', '', '']);
    paymentProcedureGroups.proceduresWithoutPayment.forEach((item) => paymentProcedureRows.push([
      item.time,
      '',
      `${item.patientName}${item.folderId ? ` (${item.folderId})` : ''}`,
      'Procedure bill',
      `${chargeDetails({ ...item, billType: 'procedure_charge' })}${item.dentistName ? ` — ${item.dentistName}` : ''}`,
      Number(item.amount ?? 0),
      0,
      '',
    ]));
  }
  paymentProcedureRows.push([
    'TOTAL COLLECTED',
    '',
    '',
    '',
    '',
    '',
    '',
    Number(report.paymentCollectionTotal ?? report.paymentTotal ?? 0),
    `${report.paymentCollectionCount ?? report.payments.length} transactions`,
  ]);

  return [
    {
      title: 'Report summary',
      rows: [
        ['Date', report.date], ['Receptionist', report.receptionist], ['Branch', report.branch || 'Main clinic'],
        ['Patient payments total', Number(report.paymentTotal ?? 0)],
        ['Total collected including store sales', Number(report.paymentCollectionTotal ?? report.paymentTotal ?? 0)],
        ['Insurance coverage (not cash received)', Number(report.insuranceTotal ?? 0)],
        ['eDental Store sales total', Number(report.storeSalesTotal ?? 0)],
        ['New patients registered', report.registrations.length],
        ['Patients assigned', report.assignments.length],
        ['Procedure bills', (report.procedures ?? []).length],
      ],
    },
    { title: 'Payments and procedures by payment method', rows: paymentProcedureRows },
    {
      title: 'Insurance coverage',
      rows: [
        ['Time', 'Receipt', 'Patient', 'Company', 'Plan', 'Covered amount (GHS)'],
        ...report.insurance.map((item) => [item.time, item.receiptNumber, item.patientName, item.company, item.insuranceType, Number(item.amount ?? 0)]),
      ],
    },
    {
      title: 'Patient registrations',
      rows: [
        ['Time', 'Patient', 'Folder', 'Previous folder', 'Phone', 'Status'],
        ...report.registrations.map((item) => [item.time, item.patientName, item.folderId, item.oldFolderId, item.phone, item.status]),
      ],
    },
    {
      title: 'Patient assignments',
      rows: [
        ['Time', 'Patient', 'Folder', 'Dentist', 'Status'],
        ...report.assignments.map((item) => [item.time, item.patientName, item.folderId, item.dentistName, item.status]),
      ],
    },
  ];
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function xmlEscape(value) {
  return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&apos;');
}

export function downloadEndOfDayExcel(report) {
  const rows = [];
  reportSections(report).forEach((section) => {
    rows.push(`<Row><Cell ss:StyleID="Section"><Data ss:Type="String">${xmlEscape(section.title)}</Data></Cell></Row>`);
    section.rows.forEach((row) => {
      rows.push(`<Row>${row.map((cell) => {
        const numeric = typeof cell === 'number' && Number.isFinite(cell);
        return `<Cell><Data ss:Type="${numeric ? 'Number' : 'String'}">${xmlEscape(cell)}</Data></Cell>`;
      }).join('')}</Row>`);
    });
    rows.push('<Row/>');
  });
  const workbook = `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="Section"><Font ss:Bold="1" ss:Size="13"/><Interior ss:Color="#DCE8F2" ss:Pattern="Solid"/></Style></Styles><Worksheet ss:Name="Daily Report"><Table>${rows.join('')}</Table></Worksheet></Workbook>`;
  const filename = `reception-eod-${report.date}.xls`;
  saveBlob(new Blob([`\uFEFF${workbook}`], { type: 'application/vnd.ms-excel;charset=utf-8' }), filename);
}

function ascii(value) {
  return String(value ?? '').normalize('NFKD').replace(/[^\x20-\x7E]/g, '?');
}

function pdfEscape(value) {
  return ascii(value).replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)');
}

function buildPdfBlob(report) {
  const pageWidth = 842;
  const pageHeight = 595;
  const margin = 30;
  const navy = [0.08, 0.14, 0.23];
  const muted = [0.36, 0.42, 0.49];
  const border = [0.88, 0.91, 0.94];
  const headerFill = [0.95, 0.97, 0.98];
  const cardFill = [0.97, 0.98, 0.99];
  const pages = [];
  let commands = [];
  let y = margin;

  const color = (rgb) => rgb.map((part) => part.toFixed(3)).join(' ');
  const text = (value, x, top, size = 8, fill = navy, bold = false) => {
    const safe = pdfEscape(value);
    commands.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${color(fill)} rg 1 0 0 1 ${x.toFixed(2)} ${(pageHeight - top - size).toFixed(2)} Tm (${safe}) Tj ET`);
  };
  const rect = (x, top, width, height, fill, stroke = null) => {
    const bottom = pageHeight - top - height;
    commands.push(`${color(fill)} rg ${x.toFixed(2)} ${bottom.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re f`);
    if (stroke) commands.push(`${color(stroke)} RG 0.6 w ${x.toFixed(2)} ${bottom.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re S`);
  };
  const line = (x1, top1, x2, top2, stroke = border) => {
    commands.push(`${color(stroke)} RG 0.6 w ${x1.toFixed(2)} ${(pageHeight - top1).toFixed(2)} m ${x2.toFixed(2)} ${(pageHeight - top2).toFixed(2)} l S`);
  };
  const wrap = (value, chars) => {
    const words = String(value ?? '').split(/\s+/);
    const result = [];
    let current = '';
    words.forEach((word) => {
      if (!word) return;
      if (current && `${current} ${word}`.length > chars) {
        result.push(current);
        current = word;
      } else {
        current = current ? `${current} ${word}` : word;
      }
    });
    if (current) result.push(current);
    return result.length ? result : [''];
  };
  const finishPage = () => {
    line(margin, pageHeight - 25, pageWidth - margin, pageHeight - 25);
    text('Generated from Dentiplus records.', margin, pageHeight - 20, 7, muted);
    pages.push(commands.join('\n'));
  };
  const startPage = (showHeading = false) => {
    commands = [];
    y = margin;
    if (showHeading) {
      text('eDental Clinics · Daily reconciliation', margin, y, 8, muted, true);
      y += 13;
      text('Reception end-of-day report', margin, y, 20, navy, true);
      y += 30;
      text(`Recorded activity for ${report.date}`, margin, y, 9, muted);
      y += 20;
      rect(margin, y, pageWidth - margin * 2, 43, headerFill, border);
      const metadata = [
        ['RECEPTIONIST', report.receptionist], ['BRANCH', report.branch || 'Main clinic'], ['REPORT DATE', report.date],
      ];
      const metadataWidth = (pageWidth - margin * 2) / metadata.length;
      metadata.forEach(([label, value], index) => {
        const x = margin + index * metadataWidth + 11;
        text(label, x, y + 8, 6.5, muted, true);
        text(value, x, y + 21, 9, navy, true);
      });
      y += 55;

      const cards = [
        ['Patient payments', money(report.paymentTotal), `${report.payments.length} transactions`],
        ['Insurance coverage', money(report.insuranceTotal), `${report.insurance.length} records · not cash received`],
        ['eDental Store sales', money(report.storeSalesTotal), `${report.storeSales.length} sales`],
        ['New registrations', String(report.registrations.length), 'Patients registered'],
        ['Patients assigned', String(report.assignments.length), 'Assignments recorded'],
        ['Procedures charged', String((report.procedures ?? []).length), 'Procedure bills recorded'],
      ];
      const columns = 3;
      const gap = 8;
      const cardWidth = (pageWidth - margin * 2 - gap * (columns - 1)) / columns;
      const cardHeight = 43;
      cards.forEach(([label, value, caption], index) => {
        const col = index % columns;
        const row = Math.floor(index / columns);
        const x = margin + col * (cardWidth + gap);
        const top = y + row * (cardHeight + gap);
        rect(x, top, cardWidth, cardHeight, cardFill, border);
        text(label, x + 9, top + 6, 6.5, muted, true);
        text(value, x + 9, top + 17, 11, navy, true);
        text(caption, x + 9, top + 31, 6.5, muted);
      });
      y += cardHeight * 2 + gap + 10;
    }
  };

  startPage(true);
  const sections = reportSections(report).slice(1);
  sections.forEach((section) => {
    const headers = section.rows[0] ?? [];
    const dataRows = section.rows.slice(1);
    if (y > pageHeight - 68) {
      finishPage();
      startPage();
    }
    text(section.title, margin, y, 11, navy, true);
    y += 16;

    const colWidth = (pageWidth - margin * 2) / Math.max(headers.length, 1);
    const drawHeader = () => {
      rect(margin, y, pageWidth - margin * 2, 20, headerFill, border);
      headers.forEach((heading, index) => {
        const x = margin + index * colWidth + 5;
        text(heading, x, y + 6, 6.2, muted, true);
      });
      y += 20;
    };
    drawHeader();
    dataRows.forEach((row, rowIndex) => {
      const cells = headers.length ? row.slice(0, headers.length) : row;
      const wrapped = cells.map((cell, index) => {
        const moneyColumn = /amount|total|covered/i.test(String(headers[index] ?? ''));
        const displayValue = typeof cell === 'number' && moneyColumn ? money(cell) : cell;
        return wrap(displayValue, Math.max(8, Math.floor((colWidth - 10) / 4.2))).slice(0, 3);
      });
      const maxLines = Math.max(1, ...wrapped.map((cellLines) => cellLines.length));
      const rowHeight = maxLines * 9 + 8;
      if (y + rowHeight > pageHeight - 43) {
        finishPage();
        startPage();
        text(`${section.title} (continued)`, margin, y, 10, navy, true);
        y += 15;
        drawHeader();
      }
      rect(margin, y, pageWidth - margin * 2, rowHeight, rowIndex % 2 ? [1, 1, 1] : [0.985, 0.99, 0.995]);
      line(margin, y + rowHeight, pageWidth - margin, y + rowHeight);
      wrapped.forEach((cellLines, index) => {
        const x = margin + index * colWidth + 5;
        cellLines.forEach((cellLine, lineIndex) => text(cellLine, x, y + 4 + lineIndex * 9, 6.5, navy));
      });
      y += rowHeight;
    });
    y += 13;
  });
  finishPage();

  const objects = [];
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  objects[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>';
  const pageObjectIds = [];
  pages.forEach((stream, pageIndex) => {
    const pageObjectId = 5 + pageIndex * 2;
    const contentObjectId = pageObjectId + 1;
    pageObjectIds.push(`${pageObjectId} 0 R`);
    objects[pageObjectId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjectId} 0 R >>`;
    const streamLength = new TextEncoder().encode(stream).length;
    objects[contentObjectId] = `<< /Length ${streamLength} >>\nstream\n${stream}\nendstream`;
  });
  objects[2] = `<< /Type /Pages /Kids [${pageObjectIds.join(' ')}] /Count ${pageObjectIds.length} >>`;

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let objectId = 1; objectId < objects.length; objectId++) {
    offsets[objectId] = new TextEncoder().encode(pdf).length;
    pdf += `${objectId} 0 obj\n${objects[objectId]}\nendobj\n`;
  }
  const xrefOffset = new TextEncoder().encode(pdf).length;
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let objectId = 1; objectId < objects.length; objectId++) pdf += `${String(offsets[objectId]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new Blob([pdf], { type: 'application/pdf' });
}

function firstNameFilePart(report) {
  const firstName = String(report.receptionistFirstName || report.receptionist || 'Receptionist').trim().split(/\s+/)[0];
  return firstName.replace(/[^A-Za-z0-9_-]/g, '') || 'Receptionist';
}

export function createEndOfDayPdfFile(report) {
  return new File([buildPdfBlob(report)], `${firstNameFilePart(report)}-${report.date}.pdf`, { type: 'application/pdf' });
}

export function shareEndOfDayPdfViaWhatsApp(report) {
  const file = createEndOfDayPdfFile(report);
  let canShareFile = false;
  try {
    canShareFile = typeof navigator.share === 'function'
      && typeof navigator.canShare === 'function'
      && navigator.canShare({ files: [file] });
  } catch {
    canShareFile = false;
  }
  if (canShareFile) {
    return navigator.share({
      files: [file],
      title: `Reception report ${report.date}`,
      text: `End-of-day report for ${report.receptionist} - ${report.date}`,
    });
  }

  saveBlob(file, file.name);
  window.open('https://web.whatsapp.com/', '_blank', 'noopener,noreferrer');
  return Promise.resolve('fallback');
}
