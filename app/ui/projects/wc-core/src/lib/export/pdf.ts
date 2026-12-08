/**
 * A dependency-free PDF table writer (eMACH Insights exports, 26 Nov 2026). It writes real, text-searchable PDF 1.4:
 * A4 landscape pages, a title and subtitle, one or more tables (each with an optional heading), the header row repeated
 * on every page, numbers right-aligned, and a footer with the page number. Fonts are the standard Helvetica and
 * Helvetica-Bold (no embedding), so text is WinAnsi: a character outside it (Arabic, the rupee sign) is written as "?".
 * The real export service renders with an embedded Unicode font; this writer serves the in-browser Demo Bank and any
 * screen that needs a quick PDF of a table.
 *
 *   const blob = buildPdf({ title: 'AUM by branch', sections: [{ header: ['Branch', 'AUM (INR)'], rows: [['Delhi', '1,234.50']], align: ['left', 'right'] }] });
 */

export type PdfAlign = 'left' | 'right';

export interface PdfTable {
  /** A heading above the table (a dashboard widget's title). */
  readonly heading?: string;
  readonly header: readonly string[];
  readonly rows: readonly (readonly (string | number | null | undefined)[])[];
  /** Per column; default: right for a column whose cells are all numbers, otherwise left. */
  readonly align?: readonly PdfAlign[];
  /** A line under the table (e.g. "Totals omitted: mixed currencies"). */
  readonly note?: string;
}

export interface PdfDocument {
  readonly title: string;
  readonly subtitle?: string | null;
  readonly sections: readonly PdfTable[];
  /** Footer text on every page, before "Page n of m" (e.g. the as-at stamp). */
  readonly footer?: string;
  /** "Page {n} of {m}" in the caller's language (placeholders n and m). */
  readonly pageLabel?: string;
}

export const PDF_MIME = 'application/pdf';

const PAGE_W = 842;
const PAGE_H = 595;
const MARGIN = 36;
const ROW_H = 14;
const SIZE = 8;

// Helvetica advance widths (1/1000 em) for ASCII 32..126; anything else counts as 556.
const W = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];

/** Text width in points at a font size (Helvetica metrics; bold is ~5% wider). */
export function pdfTextWidth(text: string, size: number, bold = false): number {
  let w = 0;
  for (const ch of text) {
    const c = ch.charCodeAt(0);
    w += c >= 32 && c <= 126 ? W[c - 32] : 556;
  }
  return (w * size * (bold ? 1.05 : 1)) / 1000;
}

// WinAnsi bytes for the characters above Latin-1 that a report uses.
const WIN_ANSI: Record<string, number> = { '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '‰': 0x89, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99 };

/** A PDF string literal's bytes (WinAnsi, escaped); characters outside WinAnsi become "?". */
export function pdfEncode(text: string): string {
  let out = '';
  for (const ch of text) {
    const c = ch.codePointAt(0)!;
    let b: number;
    if (c >= 32 && c <= 126) b = c;
    else if (c >= 0xa0 && c <= 0xff) b = c;
    else if (WIN_ANSI[ch] !== undefined) b = WIN_ANSI[ch];
    else if (c === 0x202f || c === 0x2009) b = 32; // narrow / thin spaces from Intl
    else if ((c >= 0x2066 && c <= 0x2069) || c === 0x200e || c === 0x200f) continue; // bidi controls from a right-to-left UI
    else b = 63; // ?
    const s = String.fromCharCode(b);
    out += s === '(' || s === ')' || s === '\\' ? `\\${s}` : s;
  }
  return out;
}

function fit(text: string, width: number, size: number, bold = false): string {
  if (pdfTextWidth(text, size, bold) <= width) return text;
  let t = text;
  while (t.length > 1 && pdfTextWidth(`${t}…`, size, bold) > width) t = t.slice(0, -1);
  return `${t}…`;
}

const cellText = (v: string | number | null | undefined) => (v === null || v === undefined ? '' : String(v));

/** Column widths: proportional to the widest text in each column, within the printable width. */
function widths(t: PdfTable, avail: number): number[] {
  const n = t.header.length;
  const want = t.header.map((h, i) => Math.max(pdfTextWidth(h, SIZE, true), ...t.rows.slice(0, 200).map((r) => pdfTextWidth(cellText(r[i]), SIZE))) + 10);
  const total = want.reduce((a, b) => a + b, 0) || 1;
  if (total <= avail) return want.map((w) => w + (avail - total) / n);
  const floor = Math.min(60, avail / n);
  const scaled = want.map((w) => Math.max(floor, (w / total) * avail));
  const sum = scaled.reduce((a, b) => a + b, 0);
  return scaled.map((w) => (w * avail) / sum);
}

interface Op {
  readonly page: number;
  readonly s: string;
}

/** The document's bytes. */
export function buildPdfBytes(doc: PdfDocument): Uint8Array {
  const ops: Op[] = [];
  let page = 0;
  let y = PAGE_H - MARGIN;
  const avail = PAGE_W - 2 * MARGIN;
  const text = (x: number, yy: number, s: string, size: number, bold = false) => ops.push({ page, s: `BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(2)} ${yy.toFixed(2)} Td (${pdfEncode(s)}) Tj ET` });
  const newPage = () => {
    page++;
    y = PAGE_H - MARGIN;
  };
  const need = (h: number) => {
    if (y - h < MARGIN + 20) newPage();
  };

  text(MARGIN, y - 16, fit(doc.title, avail, 16, true), 16, true);
  y -= 24;
  if (doc.subtitle) {
    text(MARGIN, y - 10, fit(doc.subtitle, avail, 10), 10);
    y -= 18;
  }
  y -= 6;

  for (const t of doc.sections) {
    const cols = widths(t, avail);
    const align = t.header.map((_, i) => t.align?.[i] ?? (t.rows.length && t.rows.every((r) => r[i] === null || r[i] === undefined || r[i] === '' || typeof r[i] === 'number' || /^[-+−]?[\d,.\s]+%?$/.test(String(r[i]))) ? 'right' : 'left'));
    const drawRow = (cells: readonly string[], bold: boolean) => {
      let x = MARGIN;
      cells.forEach((c, i) => {
        const w = cols[i];
        const s = fit(c, w - 8, SIZE, bold);
        const tx = align[i] === 'right' ? x + w - 4 - pdfTextWidth(s, SIZE, bold) : x + 4;
        text(tx, y - ROW_H + 4, s, SIZE, bold);
        x += w;
      });
    };
    const header = () => {
      ops.push({ page, s: `0.93 0.94 0.95 rg ${MARGIN} ${(y - ROW_H).toFixed(2)} ${avail} ${ROW_H} re f 0 g` });
      drawRow(t.header, true);
      y -= ROW_H;
    };
    need((t.heading ? 22 : 0) + ROW_H * 2);
    if (t.heading) {
      text(MARGIN, y - 12, fit(t.heading, avail, 11, true), 11, true);
      y -= 20;
    }
    // A heading-only section ("Not included: ...") has no table.
    if (t.header.length) header();
    for (const r of t.rows) {
      if (y - ROW_H < MARGIN + 20) {
        newPage();
        header();
      }
      drawRow(t.header.map((_, i) => cellText(r[i])), false);
      ops.push({ page, s: `0.85 G 0.4 w ${MARGIN} ${(y - ROW_H).toFixed(2)} m ${MARGIN + avail} ${(y - ROW_H).toFixed(2)} l S 0 G` });
      y -= ROW_H;
    }
    if (t.note) {
      need(14);
      text(MARGIN, y - 10, fit(t.note, avail, 7.5), 7.5);
      y -= 14;
    }
    y -= 14;
  }

  const pages = page + 1;
  const label = doc.pageLabel ?? 'Page {{n}} of {{m}}';
  for (let p = 0; p < pages; p++) {
    const right = label.replace('{{n}}', String(p + 1)).replace('{{m}}', String(pages));
    ops.push({ page: p, s: `BT /F1 7 Tf ${(PAGE_W - MARGIN - pdfTextWidth(right, 7)).toFixed(2)} ${MARGIN - 14} Td (${pdfEncode(right)}) Tj ET` });
    if (doc.footer) ops.push({ page: p, s: `BT /F1 7 Tf ${MARGIN} ${MARGIN - 14} Td (${pdfEncode(fit(doc.footer, avail - 120, 7))}) Tj ET` });
  }

  // Objects: 1 catalog, 2 pages, 3 Helvetica, 4 Helvetica-Bold, then a page and its content per page.
  const objs: string[] = [];
  const kids = Array.from({ length: pages }, (_, p) => `${5 + p * 2} 0 R`).join(' ');
  objs.push('<< /Type /Catalog /Pages 2 0 R >>');
  objs.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`);
  // A ToUnicode map (the last object) so copy, search and text extraction read the WinAnsi bytes as the right characters.
  const cmapRef = `${5 + pages * 2} 0 R`;
  objs.push(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding /ToUnicode ${cmapRef} >>`);
  objs.push(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding /ToUnicode ${cmapRef} >>`);
  for (let p = 0; p < pages; p++) {
    const content = ops.filter((o) => o.page === p).map((o) => o.s).join('\n');
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${6 + p * 2} 0 R >>`);
    objs.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  }
  const cmap = toUnicodeCMap();
  objs.push(`<< /Length ${cmap.length} >>\nstream\n${cmap}\nendstream`);
  let body = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  body += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info << /Title (${pdfEncode(doc.title)}) /Producer (eMACH Insights) >> >>\nstartxref\n${xref}\n%%EOF\n`;
  // Every character is one byte (0-255) by construction, so string length = byte offset.
  const out = new Uint8Array(body.length);
  for (let i = 0; i < body.length; i++) out[i] = body.charCodeAt(i) & 0xff;
  return out;
}

/** WinAnsi byte → Unicode for every byte the writer emits (ASCII, Latin-1 and the 0x80-0x9F punctuation it uses). */
function toUnicodeCMap(): string {
  const hex = (n: number, w: number) => n.toString(16).toUpperCase().padStart(w, '0');
  const pairs = Object.entries(WIN_ANSI).map(([ch, b]) => `<${hex(b, 2)}> <${hex(ch.codePointAt(0)!, 4)}>`);
  return [
    '/CIDInit /ProcSet findresource begin 12 dict begin begincmap',
    '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /WinAnsi-UCS def /CMapType 2 def',
    '1 begincodespacerange <00> <FF> endcodespacerange',
    '2 beginbfrange <20> <7E> <0020> <A0> <FF> <00A0> endbfrange',
    `${pairs.length} beginbfchar ${pairs.join(' ')} endbfchar`,
    'endcmap CMapName currentdict /CMap defineresource pop end end',
  ].join('\n');
}

/** The document as a Blob with the PDF media type. */
export function buildPdf(doc: PdfDocument): Blob {
  const bytes = buildPdfBytes(doc);
  return new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type: PDF_MIME });
}
