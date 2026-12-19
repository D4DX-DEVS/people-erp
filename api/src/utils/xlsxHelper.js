/**
 * Generic Excel (.xlsx) builder for the export handler.
 *
 * Takes the same column definitions as csvHelper.convertToCSV, but writes typed
 * cells: numbers and amounts stay numeric and dates are real Excel dates, so
 * the sheet can be sorted, filtered and summed.
 */

const ExcelJS = require('exceljs');
const { getNestedValue } = require('./csvHelper');

// Excel dates carry no time zone: store the India wall-clock time.
const IST_OFFSET_MS = 330 * 60 * 1000;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_CELL_LENGTH = 32000; // Excel's cell limit is 32,767 characters

const NUM_FMT = {
  date: 'dd-mm-yyyy',
  datetime: 'dd-mm-yyyy hh:mm AM/PM',
  currency: '#,##0.00'
};

function toExcelDate(value) {
  // A form answer like '2026-03-14' is a calendar date, not an instant.
  if (typeof value === 'string' && DATE_ONLY.test(value)) {
    const [y, m, d] = value.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
  }
  const date = new Date(value);
  return isNaN(date.getTime()) ? null : new Date(date.getTime() + IST_OFFSET_MS);
}

// Numbers are often stored as strings ("25,000"); keep the text when it is not one.
function toNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = String(value).replace(/,/g, '').trim();
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

function cellValue(value, type) {
  if (value === null || value === undefined || value === '') return null;
  switch (type) {
    case 'date':
    case 'datetime':
      return toExcelDate(value) ?? String(value);
    case 'number': {
      const n = toNumber(value);
      // 12+ digit numbers are IDs (Aadhaar, account no.): Excel would show 1.23E+11
      return n !== null && Math.abs(n) < 1e11 ? n : String(value);
    }
    case 'currency':
      return toNumber(value) ?? String(value);
    case 'boolean':
      return value ? 'Yes' : 'No';
    default:
      if (Array.isArray(value)) return value.join(', ');
      if (value instanceof Date) return toExcelDate(value);
      if (typeof value === 'number') return value;
      if (typeof value === 'object') return JSON.stringify(value).slice(0, MAX_CELL_LENGTH);
      return String(value).slice(0, MAX_CELL_LENGTH);
  }
}

/**
 * @param {Array<Object>} data - rows (typically from .lean())
 * @param {Array<Object>} columns - { header, accessor, type?, transform? }
 * @param {string} [sheetName]
 * @returns {Promise<Buffer>}
 */
async function convertToXlsx(data, columns, sheetName = 'Export') {
  const wb = new ExcelJS.Workbook();
  wb.created = new Date();
  // Sheet names: max 31 characters, no []:*?/\
  const ws = wb.addWorksheet(sheetName.replace(/[[\]:*?/\\]/g, ' ').slice(0, 31) || 'Export', {
    views: [{ state: 'frozen', ySplit: 1 }]
  });

  ws.columns = columns.map((col, i) => ({
    header: col.header,
    key: `c${i}`,
    ...(NUM_FMT[col.type] && { style: { numFmt: NUM_FMT[col.type] } })
  }));

  const widths = columns.map(col => String(col.header).length);
  for (const row of data) {
    ws.addRow(columns.map((col, i) => {
      let value = getNestedValue(row, col.accessor);
      if (typeof col.transform === 'function') value = col.transform(value, row);
      const cell = cellValue(value, col.type);
      const length = cell instanceof Date ? 12 : String(cell ?? '').length;
      if (length > widths[i]) widths[i] = length;
      return cell;
    }));
  }
  ws.columns.forEach((column, i) => { column.width = Math.min(60, Math.max(12, widths[i] + 2)); });

  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
  header.alignment = { vertical: 'middle', wrapText: true };
  header.height = 30;
  if (columns.length > 0) {
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}

module.exports = { convertToXlsx };
