'use strict';
const PDFDocument = require('pdfkit');
const { formatCents, lineCents } = require('../../lib/money');
const { longDate } = require('../../lib/dates');

const INK = '#17211c';
const SOFT = '#5c6b64';
const GREEN = '#0b7a50';
const RULE = '#dfe5e2';

// The built-in PDF fonts only cover Western European letters. Names in Polish,
// Greek, Cyrillic, Vietnamese and so on switch to an embedded font.
const WIDE = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf');
const WIDE_BOLD = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf');
const fontFor = (s, bold) => {
  // eslint-disable-next-line no-control-regex
  if (/[^\u0000-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac]/.test(String(s ?? ''))) return bold ? WIDE_BOLD : WIDE;
  return bold ? 'Helvetica-Bold' : 'Helvetica';
};

/** Render an invoice to a letter-size PDF buffer. */
function invoicePdf(inv) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'LETTER', margin: 54, info: { Title: `Invoice ${inv.number || 'draft'}`, Author: inv.from.name || '' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const L = 54;
    const R = doc.page.width - 54;
    const W = R - L;
    const bottom = doc.page.height - 60;
    const text = (s, x, y, o = {}) => {
      const { size = 10, bold, color = INK, ...rest } = o;
      doc.font(fontFor(s, bold)).fontSize(size).fillColor(color).text(String(s ?? ''), x, y, rest);
      return doc.y;
    };
    const rule = (y, color = RULE) => doc.moveTo(L, y).lineTo(R, y).lineWidth(1).strokeColor(color).stroke();

    // Sender and invoice number
    let y = text(inv.from.name, L, 54, { size: 18, bold: true, width: 300 });
    y = text([inv.from.address, inv.from.phone, inv.from.email].filter(Boolean).join('\n'), L, y + 4, { size: 9, color: SOFT, width: 300 });
    text('Invoice', R - 200, 54, { size: 18, bold: true, width: 200, align: 'right' });
    let ry = text(inv.number || 'Draft', R - 200, doc.y + 2, { size: 11, width: 200, align: 'right' });
    if (inv.status === 'void') ry = text('VOID', R - 200, ry + 2, { size: 13, bold: true, color: '#b3261e', width: 200, align: 'right' });
    if (inv.status === 'paid') ry = text('PAID', R - 200, ry + 2, { size: 13, bold: true, color: GREEN, width: 200, align: 'right' });
    y = Math.max(y, ry) + 18;
    rule(y);
    y += 14;

    // Bill to, service address, dates
    const col = W / 3;
    const block = (title, body, x) => text(body || '-', x, text(title, x, y, { size: 9, color: SOFT, width: col - 12 }) + 2, { width: col - 12 });
    const b = inv.billTo;
    const ends = [
      block('Bill to', [b.name, b.contactName !== b.name && b.contactName, b.address, b.email].filter(Boolean).join('\n'), L),
      block('Service address', inv.serviceAddress, L + col),
      block('Dates', `Issued ${longDate(inv.issueDate)}\nDue ${longDate(inv.dueDate)}`, L + 2 * col),
    ];
    y = Math.max(...ends) + 22;

    // Lines
    const cols = { qty: R - 230, unit: R - 170, amt: R - 80 };
    const head = () => {
      text('Description', L, y, { size: 9, color: SOFT });
      text('Qty', cols.qty, y, { size: 9, color: SOFT, width: 50, align: 'right' });
      text('Price', cols.unit, y, { size: 9, color: SOFT, width: 80, align: 'right' });
      text('Amount', cols.amt, y, { size: 9, color: SOFT, width: 80, align: 'right' });
      y += 15;
      rule(y, INK);
      y += 8;
    };
    const ensure = (h, withHead) => {
      if (y + h <= bottom) return;
      doc.addPage();
      y = 54;
      if (withHead) head();
    };
    head();
    for (const item of inv.items) {
      const desc = item.description + (item.taxable === false && inv.taxLines.length ? ' (no tax)' : '');
      doc.font(fontFor(desc)).fontSize(10);
      const h = doc.heightOfString(desc, { width: cols.qty - L - 10 });
      ensure(h + 16, true);
      text(desc, L, y, { width: cols.qty - L - 10 });
      text(item.quantity, cols.qty, y, { width: 50, align: 'right' });
      text(formatCents(item.unitCents), cols.unit, y, { width: 80, align: 'right' });
      text(formatCents(lineCents(item)), cols.amt, y, { width: 80, align: 'right' });
      y += h + 8;
      rule(y);
      y += 8;
    }

    // Totals
    const rows = [
      ['Subtotal', inv.subtotalCents],
      ...(inv.discountCents ? [['Discount', -inv.discountCents]] : []),
      ...inv.taxLines.map((t) => [`${t.name} ${t.rate}%${t.number ? ` (${t.number})` : ''}`, t.cents]),
      ['Total', inv.totalCents, true],
      ...(inv.paidCents ? [['Paid', -inv.paidCents], ['Balance due', inv.balanceCents, true]] : []),
    ];
    ensure(rows.length * 18 + 10);
    y += 4;
    for (const [label, cents, bold] of rows) {
      text(label, R - 300, y, { width: 205, align: 'right', bold, color: bold ? INK : SOFT });
      text(formatCents(cents), cols.amt - 10, y, { width: 90, align: 'right', bold });
      y += 18;
    }

    for (const [title, body] of [['How to pay', inv.balanceCents > 0 && inv.status !== 'void' && inv.paymentInstructions], ['Notes', inv.notes]]) {
      if (!body) continue;
      doc.font(fontFor(body)).fontSize(10);
      ensure(Math.min(doc.heightOfString(body, { width: W }) + 34, 300));
      y = text(title, L, y + 14, { size: 9, color: SOFT });
      y = text(body, L, y + 2, { width: W });
    }
    doc.end();
  });
}

module.exports = { invoicePdf };
