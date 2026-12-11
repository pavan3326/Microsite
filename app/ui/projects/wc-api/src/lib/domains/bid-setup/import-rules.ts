/**
 * The rules of the RFP import that need no database, as app/api ImportRows has them: finding the header, suggesting
 * the column mapping, building rows, matching sections, spotting what needs fixing, and checking a split keeps the
 * bank's words. When one changes, change both.
 */
import type { Grid, GridRow } from './sheet-reader';

export const MAX_REF = 40;
export const MAX_PRIORITY = 20;
/** Reference, section and priority cells are cut to this many characters as they are read. */
export const MAX_CELL = 1000;

/** Length as the line table stores it: its reference and priority columns count UTF-8 bytes, not letters. */
export function storedLength(s: string | null | undefined): number {
  return s == null ? 0 : new TextEncoder().encode(s).length;
}

const cap = (s: string) => (s.length > MAX_CELL ? s.slice(0, MAX_CELL) : s);

/** Problems that stop the lines being created. "looksMerged" is a warning only. */
export const BLOCKING: readonly string[] = ['noReference', 'duplicateReference', 'longReference', 'noRequirement', 'unknownSection', 'longPriority'];

export interface Section {
  readonly code: string;
  readonly name: string;
}

export interface Mapping {
  readonly headerRow: number;
  readonly reference: number | null;
  readonly section: number | null;
  readonly requirement: number | null;
  readonly priority: number | null;
}

/** One row read from the file (DS_BID_IMPORT_ROW). */
export interface Row {
  readonly key: number;
  readonly sort: number;
  readonly sourceRows: string;
  readonly ref: string | null;
  readonly sectionText: string | null;
  readonly sectionCode: string | null;
  readonly priority: string | null;
  readonly requirement: string | null;
  readonly origin: 'FILE' | 'MERGED' | 'SPLIT';
}

export interface Suggestion {
  readonly kind: 'split' | 'merge';
  readonly at?: number;
  readonly ref?: string;
  readonly with?: number;
}

// ------------------------------------------------------------------ header and columns

export function detectHeader(g: Grid): number {
  for (let i = 0; i < Math.min(20, g.rows.length); i++) {
    if (g.rows[i].cells.filter((c) => c !== '').length >= 2) return g.rows[i].rowNo;
  }
  return g.rows[0].rowNo;
}

export function headerIndex(g: Grid, headerRow: number): number {
  return g.rows.findIndex((r) => r.rowNo === headerRow);
}

export function letter(index: number): string {
  let s = '';
  let n = index + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

export function cell(r: GridRow, col: number | null | undefined): string {
  return col === null || col === undefined || col < 0 || col >= r.cells.length ? '' : r.cells[col];
}

export function suggest(g: Grid, headerRow: number): Mapping {
  const hi = headerIndex(g, headerRow);
  const headers = hi < 0 ? [] : g.rows[hi].cells;
  const taken: number[] = [];
  const pick = (t: (h: string) => boolean): number | null => {
    for (let i = 0; i < headers.length; i++) {
      const h = headers[i].toLowerCase().replace(/\s+/g, ' ').trim();
      if (h && !taken.includes(i) && !ours(h) && t(h)) {
        taken.push(i);
        return i;
      }
    }
    return null;
  };
  const reference = pick((h) => h.includes('ref') || h === 'id' || h === 'no' || h === 'no.' || h === '#' || h === 'item' || h === 'number'
    || h.endsWith(' id') || h.endsWith(' no') || h.endsWith(' no.') || h.endsWith(' number'));
  const section = pick((h) => ['section', 'area', 'module', 'category', 'chapter', 'domain'].some((w) => h.includes(w)));
  const priority = pick((h) => ['priority', 'moscow', 'importance', 'mandatory', 'criticality'].some((w) => h.includes(w)));
  const requirement = pick((h) => ['requirement', 'description', 'detail', 'question', 'objective', 'scope', 'functional',
    'feature', 'specification', 'capabilit'].some((w) => h.includes(w)));
  return { headerRow, reference, section, requirement, priority };
}

// ------------------------------------------------------------------ rows

const blankToNull = (s: string) => (s.trim() === '' ? null : s);
const norm = (s: string | null | undefined) => (s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** 10 Dec 2026: a column that holds our own answer to the bank, never suggested for any role (same as ImportRows). */
function ours(h: string): boolean {
  return ['intellect', 'vendor', 'response', 'fitment', 'spoc', 'notes', 'remark', 'presales', 'pre-sales'].some((w) => h.includes(w));
}

/** A section heading as banks write them: a short code, then words (same rule as ImportRows.isHeading). */
export function isHeading(s: string | null): boolean {
  return !!s && /^([A-Za-z]{1,3}|[0-9]{1,2}(\.[0-9]{1,2})?)[.)]?\s+\p{L}.{2,}$/u.test(s.trim());
}

export function build(g: Grid, m: Mapping, sections: readonly Section[]): Row[] {
  const hi = headerIndex(g, m.headerRow);
  const out: Row[] = [];
  let key = 1;
  for (let i = hi + 1; i < g.rows.length; i++) {
    const r = g.rows[i];
    const ref = cap(cell(r, m.reference)), sec = cap(cell(r, m.section)), req = cell(r, m.requirement), pri = cap(cell(r, m.priority));
    if (!ref && !sec && !req && !pri) continue;
    // 10 Dec 2026: the bank's own section heading ("A. Client & party records") groups lines; it is not one.
    if (!req.trim() && !pri && (isHeading(ref) || (!ref && isHeading(sec)))) continue;
    out.push({
      key, sort: key, sourceRows: String(r.rowNo), ref: blankToNull(ref), sectionText: blankToNull(sec),
      sectionCode: resolveSection(sec, ref, sections), priority: blankToNull(pri), requirement: blankToNull(req), origin: 'FILE',
    });
    key++;
  }
  return out;
}

export function resolveSection(sectionText: string | null, ref: string | null, sections: readonly Section[]): string | null {
  const t = norm(sectionText);
  if (t) {
    for (const s of sections) {
      const c = norm(s.code), n = norm(s.name);
      if (t === c || t === n || t === c + n || t === 'section' + c) return s.code;
    }
    return null;
  }
  if (!ref || !ref.trim()) return null;
  // 10 Dec 2026: "A1", "B12" (letters straight into digits) find their section too.
  const mm = /^([A-Za-z0-9]+)[.\- ]/.exec(ref.trim()) ?? /^([A-Za-z]+)[0-9]/.exec(ref.trim());
  if (mm) {
    for (const s of sections) if (s.code.toLowerCase() === mm[1].toLowerCase()) return s.code;
  }
  return null;
}

export function problems(rows: readonly Row[]): Map<number, string[]> {
  const refs = new Map<string, number>();
  for (const r of rows) if (r.ref !== null) refs.set(r.ref.toLowerCase(), (refs.get(r.ref.toLowerCase()) ?? 0) + 1);
  const out = new Map<number, string[]>();
  for (const r of rows) {
    const p: string[] = [];
    if (r.ref === null) p.push('noReference');
    else {
      if ((refs.get(r.ref.toLowerCase()) ?? 0) > 1) p.push('duplicateReference');
      if (storedLength(r.ref) > MAX_REF) p.push('longReference');
    }
    if (r.requirement === null) p.push('noRequirement');
    if (r.sectionCode === null) p.push('unknownSection');
    if (r.priority !== null && storedLength(r.priority) > MAX_PRIORITY) p.push('longPriority');
    if (mergedAt(r)) p.push('looksMerged');
    out.set(r.key, p);
  }
  return out;
}

const quote = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Where a second requirement seems to start inside a row: another reference of the row's own form, after the start. */
export function mergedAt(r: Row): { index: number; text: string } | null {
  if (r.ref === null || r.requirement === null) return null;
  const pm = /^(.*?)\d+$/.exec(r.ref);
  if (!pm || !pm[1]) return null;
  const re = new RegExp(`(?<![A-Za-z0-9_.])${quote(pm[1])}\\d+\\b`, 'g');
  for (const m of r.requirement.matchAll(re)) {
    if ((m.index ?? 0) > 0 && m[0].toLowerCase() !== r.ref.toLowerCase()) return { index: m.index ?? 0, text: m[0] };
  }
  return null;
}

export function suggestion(r: Row, previous: Row | null): Suggestion | null {
  const m = mergedAt(r);
  if (m) return { kind: 'split', at: m.index, ref: m.text };
  if (r.ref === null && previous) return { kind: 'merge', with: previous.key };
  return null;
}

const squash = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, '');

export function keepsText(original: string | null, partRefs: readonly (string | null)[], partTexts: readonly string[]): boolean {
  const o = squash(original);
  let at = 0;
  for (let i = 0; i < partTexts.length; i++) {
    const t = squash(partTexts[i]);
    const ref = i > 0 && partRefs[i] !== null ? squash(partRefs[i]) : '';
    if (ref && !t.startsWith(ref) && o.startsWith(ref, at)) at += ref.length;
    if (!t || !o.startsWith(t, at)) return false;
    at += t.length;
  }
  return at === o.length;
}

export function renumber(rows: readonly Row[]): Row[] {
  return rows.map((r, i) => ({ ...r, sort: i + 1 }));
}
