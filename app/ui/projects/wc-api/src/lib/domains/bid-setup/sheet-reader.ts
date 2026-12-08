/**
 * The bank's requirement spreadsheet read into a grid of text, as app/api SheetReader reads it: the first sheet of an
 * xlsx workbook, or a csv file (UTF-8, comma, semicolon or tab, quoted fields). Empty rows are dropped; every kept row
 * keeps its spreadsheet row number. Keep the two together.
 *
 * Not mirrored, on purpose: the old binary Excel format (xls). The service reads it with Apache POI; the browser
 * stand-in has no reader for it and answers IMPORT-UNREADABLE with a note to save the file as xlsx. Dates and number
 * formats are shown as plain numbers here; POI shows them as Excel does. Formula cells show their formula, as POI's
 * DataFormatter does without an evaluator.
 */

export const MAX_BYTES = 10 * 1024 * 1024;
export const MAX_ROWS = 5000;
export const MAX_COLUMNS = 60;

export interface GridRow {
  readonly rowNo: number;
  readonly cells: readonly string[];
}

export interface Grid {
  readonly sheetName: string | null;
  readonly rows: readonly GridRow[];
}

export type FileKind = 'XLSX' | 'XLS' | 'CSV';

/** A refusal the reader raises, with the service's code and words. */
export class SheetError extends Error {
  constructor(readonly code: 'IMPORT-FILE-TYPE' | 'IMPORT-UNREADABLE', message: string) {
    super(message);
  }
}

export function gridWidth(g: Grid): number {
  return g.rows.reduce((m, r) => Math.max(m, r.cells.length), 0);
}

/** XLSX, XLS or CSV from the file name, checked against the file's first bytes. */
export function kindOf(fileName: string | null | undefined, bytes: Uint8Array): FileKind {
  const n = (fileName ?? '').toLowerCase().trim();
  const kind: FileKind | null = n.endsWith('.xlsx') ? 'XLSX' : n.endsWith('.xls') ? 'XLS' : n.endsWith('.csv') ? 'CSV' : null;
  if (!kind) throw new SheetError('IMPORT-FILE-TYPE', 'Upload the RFP as an Excel workbook (xlsx or xls) or a csv file.');
  const zip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  const ole = bytes.length >= 8 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
  if ((kind === 'XLSX' && !zip) || (kind === 'XLS' && !ole) || (kind === 'CSV' && (zip || ole))) {
    throw new SheetError('IMPORT-UNREADABLE', 'This file is not the kind its name says. Save it again from Excel and upload that copy.');
  }
  return kind;
}

export async function readSheet(kind: FileKind, bytes: Uint8Array): Promise<Grid> {
  let g: Grid;
  if (kind === 'CSV') g = csv(bytes);
  else if (kind === 'XLS') {
    throw new SheetError('IMPORT-UNREADABLE', 'We could not read this workbook here. Save it as an xlsx workbook and upload that copy.');
  } else g = await xlsx(bytes);
  if (!g.rows.length) throw new SheetError('IMPORT-UNREADABLE', 'The first sheet of this file is empty.');
  if (g.rows.length > MAX_ROWS) throw new SheetError('IMPORT-UNREADABLE', 'This file has more than 5,000 rows. Split it by section and import each part.');
  if (gridWidth(g) > MAX_COLUMNS) throw new SheetError('IMPORT-UNREADABLE', 'This file has more than 60 columns. Keep the requirement columns and upload again.');
  return g;
}

/** Line endings as \n, non-breaking spaces as spaces, outer space trimmed. */
export function clean(s: string): string {
  return s.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/ /g, ' ').replace(/^[\s]+|[\s]+$/g, '');
}

function addRow(rows: GridRow[], rowNo: number, cells: string[]): void {
  let last = cells.length;
  while (last > 0 && cells[last - 1] === '') last--;
  if (last > 0) rows.push({ rowNo, cells: cells.slice(0, last) });
}

// ------------------------------------------------------------------ csv

export function csv(bytes: Uint8Array): Grid {
  let text = new TextDecoder('utf-8').decode(bytes);
  if (text.startsWith('﻿')) text = text.slice(1);
  const sep = separator(text);
  const rows: GridRow[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  let rowNo = 1;
  let startRow = 1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (i + 1 < text.length && text[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else {
        if (ch === '\n') rowNo++;
        cell += ch;
      }
    } else if (ch === '"' && cell === '') {
      quoted = true;
    } else if (ch === sep) {
      cells.push(clean(cell));
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && i + 1 < text.length && text[i + 1] === '\n') i++;
      cells.push(clean(cell));
      cell = '';
      addRow(rows, startRow, cells);
      cells = [];
      rowNo++;
      startRow = rowNo;
      if (rows.length > MAX_ROWS) break;
    } else cell += ch;
  }
  if (cell !== '' || cells.length) {
    cells.push(clean(cell));
    addRow(rows, startRow, cells);
  }
  return { sheetName: null, rows };
}

function separator(text: string): string {
  const end = text.indexOf('\n');
  const first = end < 0 ? text : text.slice(0, end);
  const count = (c: string) => first.split(c).length - 1;
  const commas = count(','), semis = count(';'), tabs = count('\t');
  if (tabs > commas && tabs > semis) return '\t';
  return semis > commas ? ';' : ',';
}

// ------------------------------------------------------------------ xlsx

const UNREADABLE = 'We could not read this workbook. If it has a password, remove it and upload again.';

async function xlsx(bytes: Uint8Array): Promise<Grid> {
  let entries: Map<string, { method: number; data: Uint8Array }>;
  try {
    entries = zipEntries(bytes);
  } catch {
    throw new SheetError('IMPORT-UNREADABLE', UNREADABLE);
  }
  // Inflate through the stream's own writer and reader rather than Blob.stream() and Response, which not every
  // runtime the stand-in runs in has (the unit-test DOM lacks them).
  const inflate = async (data: Uint8Array): Promise<Uint8Array> => {
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    const written = writer.write(data as BufferSource).then(() => writer.close());
    written.catch(() => undefined);
    const reader = ds.readable.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      total += value.length;
    }
    await written;
    const out = new Uint8Array(total);
    let at = 0;
    for (const c of chunks) {
      out.set(c, at);
      at += c.length;
    }
    return out;
  };
  const read = async (name: string): Promise<string | null> => {
    const e = entries.get(name);
    if (!e) return null;
    if (e.method === 0) return new TextDecoder().decode(e.data);
    if (e.method !== 8) throw new SheetError('IMPORT-UNREADABLE', UNREADABLE);
    return new TextDecoder().decode(await inflate(e.data));
  };
  try {
    const workbook = await read('xl/workbook.xml');
    if (!workbook) throw new SheetError('IMPORT-UNREADABLE', UNREADABLE);
    const sheetTag = /<(?:\w+:)?sheet\b[^>]*>/.exec(workbook)?.[0];
    if (!sheetTag) throw new SheetError('IMPORT-UNREADABLE', 'The first sheet of this file is empty.');
    const sheetName = decodeXml(attr(sheetTag, 'name') ?? '');
    const rid = attr(sheetTag, 'r:id');
    let target = 'xl/worksheets/sheet1.xml';
    const rels = await read('xl/_rels/workbook.xml.rels');
    if (rels && rid) {
      for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
        if (attr(m[0], 'Id') === rid) {
          const t = attr(m[0], 'Target') ?? '';
          target = t.startsWith('/') ? t.slice(1) : `xl/${t}`;
        }
      }
    }
    const shared = sharedStrings((await read('xl/sharedStrings.xml')) ?? '');
    const sheet = await read(target);
    if (sheet === null) throw new SheetError('IMPORT-UNREADABLE', UNREADABLE);
    const rows: GridRow[] = [];
    let seq = 0;
    for (const rm of sheet.matchAll(/<(?:\w+:)?row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?row>)/g)) {
      if (rows.length > MAX_ROWS) break;
      const r = Number(attr(rm[1], 'r')) || seq + 1;
      seq = r;
      const cells: string[] = [];
      let col = -1;
      for (const cm of (rm[2] ?? '').matchAll(/<(?:\w+:)?c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
        const ref = attr(cm[1], 'r');
        col = ref ? colIndex(ref) : col + 1;
        if (col >= MAX_COLUMNS + 1) continue;
        while (cells.length < col) cells.push('');
        cells[col] = clean(cellText(cm[1], cm[2] ?? '', shared));
      }
      addRow(rows, r, cells);
    }
    return { sheetName, rows };
  } catch (e) {
    if (e instanceof SheetError) throw e;
    throw new SheetError('IMPORT-UNREADABLE', UNREADABLE);
  }
}

function cellText(attrs: string, inner: string, shared: readonly string[]): string {
  const t = attr(attrs, 't');
  const f = /<(?:\w+:)?f\b[^>]*>([\s\S]*?)<\/(?:\w+:)?f>/.exec(inner)?.[1];
  if (f !== undefined) return decodeXml(f);
  const v = /<(?:\w+:)?v\b[^>]*>([\s\S]*?)<\/(?:\w+:)?v>/.exec(inner)?.[1];
  if (t === 'inlineStr') return runs(inner);
  if (v === undefined) return '';
  if (t === 's') return shared[Number(v)] ?? '';
  if (t === 'b') return v.trim() === '1' ? 'TRUE' : 'FALSE';
  if (t === 'str' || t === 'e') return decodeXml(v);
  const n = Number(v);
  if (!Number.isFinite(n)) return decodeXml(v);
  return Number.isInteger(n) ? String(n) : String(parseFloat(n.toPrecision(10)));
}

function sharedStrings(xml: string): string[] {
  const out: string[] = [];
  for (const m of xml.matchAll(/<(?:\w+:)?si\b[^>]*>([\s\S]*?)<\/(?:\w+:)?si>|<(?:\w+:)?si\b[^>]*\/>/g)) out.push(runs(m[1] ?? ''));
  return out;
}

/** The text of a string item: every <t>, phonetic runs left out, OOXML _xHHHH_ escapes decoded. */
function runs(xml: string): string {
  const body = xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '');
  let s = '';
  for (const m of body.matchAll(/<(?:\w+:)?t\b[^>]*>([\s\S]*?)<\/(?:\w+:)?t>/g)) s += decodeXml(m[1]);
  return s.replace(/_x([0-9A-Fa-f]{4})_/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)));
}

function attr(tag: string, name: string): string | null {
  const m = new RegExp(`(?:^|\\s)${name.replace(':', '\\:')}="([^"]*)"`).exec(tag);
  return m ? m[1] : null;
}

function colIndex(ref: string): number {
  let n = 0;
  for (const ch of ref.toUpperCase()) {
    if (ch < 'A' || ch > 'Z') break;
    n = n * 26 + (ch.charCodeAt(0) - 64);
  }
  return n - 1;
}

function decodeXml(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_, e: string) => {
    if (e[0] === '#') return String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    return ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" } as Record<string, string>)[e];
  });
}

/** The zip's central directory: entry name to its (still compressed) data. */
function zipEntries(bytes: Uint8Array): Map<string, { method: number; data: Uint8Array }> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('not a zip');
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const dec = new TextDecoder();
  const out = new Map<string, { method: number; data: Uint8Array }>();
  for (let i = 0; i < count; i++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error('bad central directory');
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    const dataStart = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    out.set(name, { method, data: bytes.subarray(dataStart, dataStart + size) });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return out;
}
