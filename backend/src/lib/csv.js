'use strict';

/** One CSV cell. Text starting with =, +, - or @ is prefixed so spreadsheets never run it as a formula. */
function cell(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(v);
  let s = v instanceof Date ? v.toISOString().slice(0, 10) : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// The BOM makes Excel read accents correctly.
const toCsv = (headers, rows) => `\uFEFF${[headers, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;

module.exports = { toCsv };
