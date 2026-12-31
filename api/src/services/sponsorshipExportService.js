const path = require('path');
const ExcelJS = require('exceljs');
const PDFDocument = require('pdfkit');
// Loaded for its side effect: it patches fontkit's null-anchor crash on
// Malayalam text (see applicationPdfService), which this PDF needs too.
require('./applicationPdfService');

/**
 * Excel and PDF exports of "Sponsor a Case" sponsorships (the admin list,
 * with its status filter and search applied by the caller).
 */

const STATUS_LABELS = { new: 'New', contacted: 'Contacted', paid: 'Payment received', cancelled: 'Cancelled' };
const TZ = 'Asia/Kolkata';
const IST_OFFSET_MS = 330 * 60 * 1000;

const FONTS_DIR = path.join(__dirname, '../assets/fonts');
const MAL_REGULAR = path.join(FONTS_DIR, 'NotoSansMalayalam-Regular.ttf');
const MAL_BOLD = path.join(FONTS_DIR, 'NotoSansMalayalam-Bold.ttf');

const dateTime = (d) => new Date(d).toLocaleString('en-IN', {
  timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
});
const dateOnly = (d) => new Date(d).toLocaleDateString('en-IN', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric' });
const timeOnly = (d) => new Date(d).toLocaleTimeString('en-IN', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const inr = (n) => {
  const v = Number(n || 0);
  const decimals = Number.isInteger(v) ? 0 : 2;
  return `₹${v.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: 2 })}`;
};

/** Totals for the summary lines: everything listed, and without cancelled ones. */
function totals(items) {
  const all = items.reduce((s, i) => s + (i.amount || 0), 0);
  const active = items.filter((i) => i.status !== 'cancelled');
  return {
    count: items.length,
    amount: Math.round(all * 100) / 100,
    activeCount: active.length,
    activeAmount: Math.round(active.reduce((s, i) => s + (i.amount || 0), 0) * 100) / 100,
    hasCancelled: active.length !== items.length,
  };
}

/** Case-detail labels in the order they first appear, one Excel column each. */
function caseLabels(items) {
  const labels = [];
  items.forEach((i) => (i.caseDetails || []).forEach((d) => {
    if (d.label && !labels.includes(d.label)) labels.push(d.label);
  }));
  return labels;
}

/**
 * @param {Array} items  sponsorships (lean, handledBy populated)
 * @param {{orgName: string, filterLabel: string, search: string}} meta
 * @returns {Promise<Buffer>}
 */
async function buildWorkbook(items, meta) {
  const wb = new ExcelJS.Workbook();
  wb.creator = meta.orgName || 'ERP';
  wb.created = new Date();
  const ws = wb.addWorksheet('Sponsorships', { views: [{ state: 'frozen', ySplit: 1 }] });

  const labels = caseLabels(items);
  ws.columns = [
    { header: 'Sponsor No.', key: 'sponsorNumber', width: 12 },
    { header: 'Submitted (IST)', key: 'createdAt', width: 19, style: { numFmt: 'dd-mmm-yyyy hh:mm' } },
    { header: 'Name', key: 'name', width: 24 },
    { header: 'Mobile', key: 'mobile', width: 16 },
    { header: 'Email', key: 'email', width: 28 },
    { header: 'Country', key: 'country', width: 16 },
    { header: 'City', key: 'city', width: 16 },
    { header: 'Amount (₹)', key: 'amount', width: 15, style: { numFmt: '#,##0.00' } },
    { header: 'Status', key: 'status', width: 17 },
    { header: 'Online payment', key: 'onlinePayment', width: 26 },
    { header: 'Offline payment', key: 'offlinePayment', width: 32 },
    ...labels.map((label, i) => ({ header: `Case: ${label}`, key: `case_${i}`, width: Math.min(60, Math.max(14, label.length + 8)) })),
    { header: 'Last updated by', key: 'handledBy', width: 20 },
    { header: 'Last updated (IST)', key: 'updatedAt', width: 19, style: { numFmt: 'dd-mmm-yyyy hh:mm' } },
  ];

  items.forEach((s) => {
    const row = {
      sponsorNumber: s.sponsorNumber,
      // Excel dates carry no zone: store the IST wall-clock time.
      createdAt: new Date(new Date(s.createdAt).getTime() + IST_OFFSET_MS),
      name: s.name,
      mobile: s.mobile,
      email: s.email,
      country: s.country,
      city: s.city,
      amount: s.amount,
      status: STATUS_LABELS[s.status] || s.status,
      onlinePayment: s.payment?.txnid ? `Easebuzz ${s.payment.txnid}` : '',
      offlinePayment: s.source === 'offline'
        ? [s.receivedOn ? `Received ${dateOnly(s.receivedOn)}` : 'Received offline', s.note].filter(Boolean).join(' · ')
        : '',
      handledBy: s.handledBy?.name || '',
      updatedAt: new Date(new Date(s.updatedAt).getTime() + IST_OFFSET_MS),
    };
    (s.caseDetails || []).forEach((d) => {
      const i = labels.indexOf(d.label);
      if (i >= 0) row[`case_${i}`] = d.value;
    });
    ws.addRow(row);
  });

  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
  header.alignment = { vertical: 'middle', wrapText: true };
  header.height = 30;
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columns.length } };
  // Long case text wraps inside its column.
  labels.forEach((_, i) => { ws.getColumn(`case_${i}`).alignment = { wrapText: true, vertical: 'top' }; });

  const t = totals(items);
  ws.addRow([]);
  const totalRow = ws.addRow({ name: `Total (${t.count})`, amount: t.amount });
  totalRow.font = { bold: true };
  if (t.hasCancelled) {
    const activeRow = ws.addRow({ name: `Excluding cancelled (${t.activeCount})`, amount: t.activeAmount });
    activeRow.font = { bold: true };
  }
  ws.addRow([]);
  ws.addRow({ name: `${meta.filterLabel}${meta.search ? ` · search "${meta.search}"` : ''} · exported ${dateTime(new Date())}` })
    .font = { italic: true, color: { argb: 'FF64748B' } };

  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ── PDF ────────────────────────────────────────────────────────────────────

// Noto Sans Malayalam has Malayalam, digits and ₹ but no Latin letters;
// Helvetica has Latin but no ₹. Each run of text gets the font that has it.
const isNoto = (ch) => {
  const c = ch.codePointAt(0);
  return (c >= 0x0D00 && c <= 0x0D7F) || c === 0x20B9 || c === 0x200C || c === 0x200D;
};

function runs(text) {
  const out = [];
  for (const ch of String(text)) {
    const noto = isNoto(ch);
    const last = out[out.length - 1];
    if (last && last.noto === noto) last.text += ch;
    else out.push({ text: ch, noto });
  }
  return out;
}

function fontFor(run, bold) {
  if (run.noto) return bold ? 'MalBold' : 'Mal';
  return bold ? 'Helvetica-Bold' : 'Helvetica';
}

function runWidth(doc, run, size, bold) {
  doc.font(fontFor(run, bold)).fontSize(size);
  return doc.widthOfString(run.text);
}

const wordWidth = (doc, word, size, bold) => runs(word).reduce((w, r) => w + runWidth(doc, r, size, bold), 0);

/** Break one paragraph into lines that fit `width`; a word too long for a line is split by characters. */
function wrap(doc, text, width, size, bold) {
  const lines = [];
  String(text || '').split('\n').forEach((para) => {
    const words = para.split(/ +/).filter(Boolean);
    let line = '';
    const space = wordWidth(doc, ' ', size, bold);
    let lineW = 0;
    const push = () => { lines.push(line); line = ''; lineW = 0; };
    words.forEach((word) => {
      let w = wordWidth(doc, word, size, bold);
      if (w > width) {
        // Rare (URLs, emails): split the word itself.
        if (line) push();
        let part = '';
        for (const ch of word) {
          if (part && wordWidth(doc, part + ch, size, bold) > width) { lines.push(part); part = ''; }
          part += ch;
        }
        line = part;
        lineW = wordWidth(doc, part, size, bold);
        return;
      }
      if (line && lineW + space + w > width) push();
      if (line) { line += ` ${word}`; lineW += space + w; } else { line = word; lineW = w; }
    });
    if (line || words.length === 0) push();
  });
  return lines;
}

const lineHeight = (size) => size * 1.5;

/** A cell is a list of paragraphs: { text, bold?, size?, color? }. */
function layoutCell(doc, paras, width) {
  return paras.filter((p) => p.text !== undefined && p.text !== null && String(p.text) !== '').map((p) => {
    const size = p.size || 8;
    return { ...p, size, lines: wrap(doc, p.text, width, size, !!p.bold) };
  });
}

const cellHeight = (laid) => laid.reduce((h, p) => h + p.lines.length * lineHeight(p.size), 0);

function drawLine(doc, line, x, y, size, bold, color, width, align) {
  const parts = runs(line);
  const total = parts.reduce((w, r) => w + runWidth(doc, r, size, bold), 0);
  let cx = align === 'right' ? x + width - total : x;
  // Same baseline for both fonts: shift each run by its font's ascender.
  const baseline = y + size * 1.1;
  parts.forEach((r) => {
    doc.font(fontFor(r, bold)).fontSize(size).fillColor(color || '#0f172a');
    const ascent = (doc._font.ascender / 1000) * size;
    doc.text(r.text, cx, baseline - ascent, { lineBreak: false });
    cx += doc.widthOfString(r.text);
  });
}

function drawCell(doc, laid, x, y, width, align) {
  let cy = y;
  laid.forEach((p) => {
    p.lines.forEach((line) => {
      drawLine(doc, line, x, cy, p.size, !!p.bold, p.color, width, align);
      cy += lineHeight(p.size);
    });
  });
}

/**
 * @param {Array} items  sponsorships (lean)
 * @param {{orgName: string, filterLabel: string, search: string}} meta
 * @returns {Promise<Buffer>}
 */
function buildPdf(items, meta) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36, bufferPages: true });
    doc.registerFont('Mal', MAL_REGULAR);
    doc.registerFont('MalBold', MAL_BOLD);
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const L = 36;
    const R = doc.page.width - 36;
    const BOTTOM = doc.page.height - 44;
    const PAD = 5;
    const cols = [
      { key: 'no', title: 'No.', width: 38 },
      { key: 'date', title: 'Submitted', width: 74 },
      { key: 'sponsor', title: 'Sponsor', width: 128 },
      { key: 'contact', title: 'Contact', width: 148 },
      { key: 'amount', title: 'Amount', width: 78, align: 'right' },
      { key: 'case', title: 'Case', width: 236 },
      { key: 'status', title: 'Status', width: 68 },
    ];
    const tableW = cols.reduce((s, c) => s + c.width, 0);
    const t = totals(items);

    // ── Heading ──
    let y = 36;
    drawCell(doc, layoutCell(doc, [{ text: meta.orgName, bold: true, size: 15 }], R - L), L, y, R - L);
    y += 24;
    drawCell(doc, layoutCell(doc, [{ text: `Sponsor a Case — ${meta.filterLabel}`, bold: true, size: 11, color: '#0f766e' }], R - L), L, y, R - L);
    y += 18;
    const summary = [
      `${t.count} sponsorship${t.count === 1 ? '' : 's'} · Total ${inr(t.amount)}`,
      t.hasCancelled ? `Excluding cancelled: ${t.activeCount} · ${inr(t.activeAmount)}` : '',
      meta.search ? `Search: "${meta.search}"` : '',
      `Generated ${dateTime(new Date())}`,
    ].filter(Boolean).join('   ·   ');
    const sumLaid = layoutCell(doc, [{ text: summary, size: 8.5, color: '#475569' }], R - L);
    drawCell(doc, sumLaid, L, y, R - L);
    y += cellHeight(sumLaid) + 10;

    const drawHeader = () => {
      doc.rect(L, y, tableW, 20).fill('#0f766e');
      let x = L;
      cols.forEach((c) => {
        drawLine(doc, c.title, x + PAD, y + 4, 8.5, true, '#ffffff', c.width - PAD * 2, c.align);
        x += c.width;
      });
      y += 20;
    };

    if (items.length === 0) {
      drawCell(doc, layoutCell(doc, [{ text: 'No sponsorships in this list.', size: 10, color: '#64748b' }], R - L), L, y + 10, R - L);
    } else {
      drawHeader();
      items.forEach((s, i) => {
        const caseText = (s.caseDetails || []).map((d) => `${d.label}: ${d.value}`).join('  ·  ');
        const content = {
          no: [{ text: String(s.sponsorNumber), bold: true, size: 9 }],
          date: [{ text: dateOnly(s.createdAt) }, { text: timeOnly(s.createdAt), color: '#475569' }],
          sponsor: [{ text: s.name, bold: true, size: 8.5 }, { text: [s.city, s.country].filter(Boolean).join(', '), color: '#475569' }],
          contact: [{ text: s.mobile }, ...(s.email ? [{ text: s.email, color: '#475569' }] : [])],
          amount: [{ text: inr(s.amount), bold: true, size: 8.5 }],
          case: [{ text: caseText || '—' }],
          status: [
            { text: STATUS_LABELS[s.status] || s.status, bold: s.status !== 'cancelled', color: s.status === 'cancelled' ? '#94a3b8' : '#0f172a' },
            ...(s.payment?.txnid ? [{ text: 'Paid online', color: '#0f766e' }] : []),
            ...(s.source === 'offline' ? [{ text: 'Paid offline', color: '#0f766e' }] : []),
          ],
        };
        const laid = {};
        let h = 0;
        cols.forEach((c) => {
          laid[c.key] = layoutCell(doc, content[c.key], c.width - PAD * 2);
          h = Math.max(h, cellHeight(laid[c.key]));
        });
        h += PAD * 2;
        if (y + h > BOTTOM) {
          doc.addPage();
          y = 36;
          drawHeader();
        }
        if (i % 2 === 1) doc.rect(L, y, tableW, h).fill('#f8fafc');
        let x = L;
        cols.forEach((c) => {
          drawCell(doc, laid[c.key], x + PAD, y + PAD, c.width - PAD * 2, c.align);
          x += c.width;
        });
        doc.moveTo(L, y + h).lineTo(L + tableW, y + h).lineWidth(0.5).strokeColor('#e2e8f0').stroke();
        y += h;
      });
    }

    // Page numbers
    const range = doc.bufferedPageRange();
    for (let p = range.start; p < range.start + range.count; p++) {
      doc.switchToPage(p);
      drawLine(doc, `Page ${p + 1} of ${range.count}`, L, doc.page.height - 30, 7.5, false, '#94a3b8', R - L, 'right');
    }
    doc.end();
  });
}

module.exports = { buildWorkbook, buildPdf, STATUS_LABELS };
