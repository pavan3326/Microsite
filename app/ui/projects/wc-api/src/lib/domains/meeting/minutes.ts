/**
 * Minutes as numbered lines, and the rules-based reader that drafts them (decision D6). A line-for-line port of the
 * service's TextExtractor and RulesMinutesReader (app/api, meeting module), so the stand-in drafts exactly what the
 * service drafts and the check screen can show the source lines of a file it has just uploaded.
 *
 * Used twice: by the meetings stand-in (meeting.mock.ts) and by the check screen. The service now sends the source
 * lines on the draft (`sourceLines`), so the check screen can stop reading the file itself once it uses them.
 * The action text has the owner and date phrase the reader took out removed, exactly as the service does; the tests
 * in studio features/meetings/minutes-reader.spec.ts mirror the service's RulesMinutesReaderTest cases.
 *
 * Not ported: PDF. The service reads PDF with PDFBox; in the browser a PDF is refused with a plain message.
 */

/** One numbered line. `cells` is set for a table row; `table` numbers the table it belongs to. */
export interface MinutesLine {
  readonly number: number;
  readonly text: string;
  readonly cells: readonly string[] | null;
  readonly table: number;
}

export type MinutesKind = 'DOCX' | 'PDF' | 'TXT' | 'VTT';

export const MAX_MINUTES_BYTES = 10 * 1024 * 1024;

/** A refusal with the service's code and words (TextExtractor). */
export class MinutesFileError extends Error {
  constructor(readonly code: 'VAL-REQ' | 'VAL-RANGE' | 'VAL-FMT', message: string) {
    super(message);
  }
}

// ------------------------------------------------------------------ the file: kind and text (TextExtractor)

const VTT_TIMING = /^\d{1,2}:\d{2}(:\d{2})?[.,]\d{3}\s+-->.*$/;
const VTT_VOICE = /<v(?:\.[^ >]+)?\s+([^>]+)>/;
const TAG = /<[^>]+>/g;

/** The kind of file, from its name, checked against its first bytes (TextExtractor.kindOf). */
export function minutesKindOf(fileName: string | null | undefined, bytes: Uint8Array): MinutesKind {
  if (!bytes.length) throw new MinutesFileError('VAL-REQ', 'The file is empty.');
  if (bytes.length > MAX_MINUTES_BYTES) throw new MinutesFileError('VAL-RANGE', 'Minutes files can be up to 10 MB.');
  const name = (fileName ?? '').toLowerCase().trim();
  const ext = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
  const kinds: Record<string, MinutesKind> = { docx: 'DOCX', pdf: 'PDF', txt: 'TXT', vtt: 'VTT' };
  const kind = kinds[ext];
  if (!kind) throw new MinutesFileError('VAL-FMT', 'Upload minutes as Word (.docx), PDF, text (.txt) or a call transcript (.vtt).');
  let matches: boolean;
  switch (kind) {
    case 'DOCX':
      matches = bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4;
      break;
    case 'PDF':
      matches = bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
      break;
    case 'TXT':
      matches = utf8(bytes) !== null;
      break;
    case 'VTT': {
      const t = utf8(bytes);
      matches = t !== null && stripBom(t).startsWith('WEBVTT');
      break;
    }
  }
  if (!matches) throw new MinutesFileError('VAL-FMT', `The file's content is not a ${ext} file. Upload the original.`);
  return kind;
}

/** The numbered lines of a file. */
export async function extractMinutes(kind: MinutesKind, bytes: Uint8Array): Promise<MinutesLine[]> {
  try {
    switch (kind) {
      case 'DOCX':
        return await docx(bytes);
      case 'PDF':
        throw new MinutesFileError('VAL-FMT', 'PDF minutes are read by the Studio service. Upload Word, text or a transcript here.');
      case 'TXT':
        return plainMinutes(stripBom(utf8(bytes) ?? ''));
      case 'VTT':
        return vttMinutes(stripBom(utf8(bytes) ?? ''));
    }
  } catch (e) {
    if (e instanceof MinutesFileError) throw e;
    throw new MinutesFileError('VAL-FMT', 'The file could not be read. It may be damaged or password protected.');
  }
}

/** Plain text. A line with two or more pipes, or a tab between words, is a table row; consecutive rows form one table. */
export function plainMinutes(text: string): MinutesLine[] {
  const out: MinutesLine[] = [];
  const lines = text.split(/\r?\n/);
  let table = 0;
  let inTable = false;
  lines.forEach((l, i) => {
    const cells = cellsOf(l);
    if (cells) {
      if (cells.every((c) => /^[-:\s]*$/.test(c))) return; // a markdown separator row: | --- | --- |
      if (!inTable) {
        table++;
        inTable = true;
      }
      out.push({ number: i + 1, text: l, cells, table });
    } else {
      inTable = false;
      out.push({ number: i + 1, text: l, cells: null, table: 0 });
    }
  });
  return out;
}

function cellsOf(line: string): string[] | null {
  let t = line.trim();
  if ((t.match(/\|/g) ?? []).length >= 2) {
    if (t.startsWith('|')) t = t.slice(1);
    if (t.endsWith('|')) t = t.slice(0, -1);
    return t.split('|').map((c) => c.trim());
  }
  if (t.includes('\t')) {
    const cells = t.split(/\t+/).map((c) => c.trim());
    return cells.length >= 2 ? cells : null;
  }
  return null;
}

/** A WebVTT transcript: header, cue numbers and timings dropped; each spoken line keeps its line number. */
export function vttMinutes(text: string): MinutesLine[] {
  const out: MinutesLine[] = [];
  const lines = text.split(/\r?\n/);
  let header = true;
  lines.forEach((raw, i) => {
    const l = raw.trim();
    if (header) {
      if (!l) header = false;
      return;
    }
    if (!l || VTT_TIMING.test(l) || /^\d+$/.test(l) || l.startsWith('NOTE')) return;
    const v = VTT_VOICE.exec(l);
    const spoken = v ? `${v[1].trim()}: ${l.slice(v.index + v[0].length).replace(TAG, '').trim()}` : l.replace(TAG, '').trim();
    out.push({ number: i + 1, text: spoken, cells: null, table: 0 });
  });
  return out;
}

/** Word: each body paragraph is a line, each table row a line with its cells (POI's body elements, in order). */
async function docx(bytes: Uint8Array): Promise<MinutesLine[]> {
  const xml = await unzipEntry(bytes, 'word/document.xml');
  const bodyStart = xml.indexOf('<w:body');
  const body = bodyStart >= 0 ? xml.slice(xml.indexOf('>', bodyStart) + 1, xml.lastIndexOf('</w:body>')) : xml;
  const out: MinutesLine[] = [];
  let n = 0;
  let table = 0;
  for (const el of topLevel(body, ['p', 'tbl', 'sdt'])) {
    if (el.tag === 'p') {
      out.push({ number: ++n, text: paragraphText(el.xml), cells: null, table: 0 });
    } else if (el.tag === 'tbl') {
      table++;
      for (const row of topLevel(inner(el.xml), ['tr'])) {
        const cells = topLevel(inner(row.xml), ['tc']).map((c) =>
          topLevel(inner(c.xml), ['p']).map((p) => paragraphText(p.xml)).join('\n').trim(),
        );
        out.push({ number: ++n, text: cells.join(' | '), cells, table });
      }
    }
    // A content control (w:sdt) is neither a paragraph nor a table to POI's body list, so it is skipped there too.
  }
  return out;
}

/** The elements of the given tags at the top level of a fragment, with nesting of the same tag respected. */
function topLevel(xml: string, tags: readonly string[]): { tag: string; xml: string }[] {
  const out: { tag: string; xml: string }[] = [];
  const open = new RegExp(`<w:(${tags.join('|')})(?=[\\s>/])`, 'g');
  let m: RegExpExecArray | null;
  while ((m = open.exec(xml))) {
    const tag = m[1];
    const start = m.index;
    const headEnd = xml.indexOf('>', start);
    if (xml[headEnd - 1] === '/') {
      out.push({ tag, xml: xml.slice(start, headEnd + 1) });
      open.lastIndex = headEnd + 1;
      continue;
    }
    const any = new RegExp(`<w:${tag}(?=[\\s>/])|</w:${tag}>`, 'g');
    any.lastIndex = headEnd + 1;
    let depth = 1;
    let end = xml.length;
    let t: RegExpExecArray | null;
    while ((t = any.exec(xml))) {
      if (t[0].startsWith('</')) {
        if (--depth === 0) {
          end = t.index + t[0].length;
          break;
        }
      } else if (xml[xml.indexOf('>', t.index) - 1] !== '/') depth++;
    }
    out.push({ tag, xml: xml.slice(start, end) });
    open.lastIndex = end;
  }
  return out;
}

function inner(el: string): string {
  const a = el.indexOf('>');
  const b = el.lastIndexOf('</');
  return a >= 0 && b > a ? el.slice(a + 1, b) : '';
}

/** A paragraph's text as POI gives it: run text, a tab as a tab, a break as a new line. */
function paragraphText(p: string): string {
  let out = '';
  const re = /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>|<w:tab\s*\/>|<w:(?:br|cr)(?:\s[^>]*)?\/>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(p))) {
    if (m[1] !== undefined) out += decodeXml(m[1]);
    else if (m[0].startsWith('<w:tab')) out += '\t';
    else out += '\n';
  }
  return out;
}

function decodeXml(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** One entry of a zip file, inflated: enough of the format to read a Word document. */
async function unzipEntry(bytes: Uint8Array, name: string): Promise<string> {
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
  for (let i = 0; i < count; i++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw new Error('bad central directory');
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const entry = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    if (entry === name) {
      const dataStart = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = bytes.subarray(dataStart, dataStart + size);
      if (method === 0) return dec.decode(data);
      if (method !== 8) throw new Error('unsupported compression');
      const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(stream).text();
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error('no document part');
}

function utf8(b: Uint8Array): string | null {
  try {
    const s = new TextDecoder('utf-8', { fatal: true }).decode(b);
    return s.includes('\0') ? null : s;
  } catch {
    return null;
  }
}

function stripBom(s: string): string {
  return s.startsWith('﻿') ? s.slice(1) : s;
}

// ------------------------------------------------------------------ the reader (RulesMinutesReader)

export const READER_CODE = 'RULES_V1';

export interface ReaderMember {
  readonly userId: number;
  readonly login: string;
  readonly name: string;
}

export interface DraftDecisionRow {
  readonly text: string;
  readonly decidedById: number | null;
  readonly decidedByRaw: string | null;
  readonly reason: string | null;
  readonly sourceLine: number | null;
}

export interface DraftActionRow {
  readonly text: string;
  readonly ownerId: number | null;
  readonly ownerRaw: string | null;
  /** ISO date, or null when the reader could not place it. */
  readonly dueDate: string | null;
  readonly dueRaw: string | null;
  readonly sourceLine: number | null;
}

/** A name the minutes list as present; `userId` is null when it matches nobody on the deal team. */
export interface DraftAttendeeRow {
  readonly name: string;
  readonly userId: number | null;
  readonly sourceLine: number | null;
}

export interface ReadDraft {
  readonly summary: string | null;
  readonly decisions: DraftDecisionRow[];
  readonly actions: DraftActionRow[];
  readonly attendees: DraftAttendeeRow[];
}

const HEADING =
  /^\s*(?:#+\s*)?(decisions?(?: made| taken)?|agreed|actions?(?: items| points| log)?|action items|next steps|summary|notes|discussion|minutes|attendees|present|apologies|agenda)\s*:?\s*$/i;
const ACTION_LINE = /^\s*(?:[-*•]\s*)?(?:action|ap|to ?do)\s*[:\-–]\s*(.+)$/i;
const DECISION_LINE = /^\s*(?:[-*•]\s*)?(?:decision|decided|agreed)\s*[:\-–]\s*(.+)$/i;
const BULLET = /^\s*(?:[-*•▪]|\d+[.)]|[a-z][.)])\s+(.+)$/;
const OWNER_TAG = /(?:owner|who|assigned to)\s*[:=]\s*([^;,|()\-–]+?)\s*(?=$|[;,|()]|\s[-–]\s|\s+due\b|\s+by\b)/i;
const DUE_TAG = /(?:due(?: date)?|deadline|by)\s*[:=]?\s*([0-9]{1,4}[^;,|()]*?|[A-Za-z]+\s+[0-9][^;,|()]*?)\s*(?=$|[;,|()]|\s[-–]\s)/gi;
const AT_NAME = /@([A-Za-z][A-Za-z.'\-]*(?:\s+[A-Z][A-Za-z'\-]*)?)/;
const NAME_TO = /^([A-Z][A-Za-z'\-]+(?:\s+[A-Z][A-Za-z'\-]+)?)\s+(?:to|will)\s+(.+)$/;
const BECAUSE = /^(.*?)\s*(?:\bbecause\b|\breason\s*:|\bas\b(?= the\b))\s*(.+)$/i;
const DECIDED_BY = /\(?(?:decided by|per)\s+([A-Za-z][A-Za-z .'\-]+?)\)?\s*$/i;
const SPEAKER = /^([A-Z][A-Za-z.'\-]+(?:\s+[A-Z][A-Za-z.'\-]+)?):\s+(.+)$/;
const ATTENDEES_LINE = /^\s*(?:[-*•]\s*)?(?:attendees|attending|present|participants)\s*[:\-–]\s*(.+)$/i;
/** Between names on an attendee line: commas, semicolons, slashes, ampersands and "and". */
const NAME_SPLIT = /\s*(?:[,;/&]|\band\b)\s*/i;
/** "I will", "I'll", "I" or "me" opening a transcript action whose owner is the speaker. */
const SELF = /^(?:i will|i'll|i shall|i|me)\b\s*(?:to\s+)?/i;
/** A preposition just before a bare date ("on 18 Dec"), removed with the date. */
const DATE_PREP = /\b(?:on|by|before|until|for)\s+$/i;

const ISO = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/;
const UK = /\b(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})\b/;
const DAY_MONTH = /\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\.?(?:,?\s+(\d{4}))?\b/;
const MONTH_DAY = /\b([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/;

/** Java's Locale.UK month names (CLDR: the short form of September is "Sept"), plus "sept". */
const MONTHS: Record<string, number> = {};
['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'].forEach(
  (m, i) => (MONTHS[m] = i + 1),
);
['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sept', 'oct', 'nov', 'dec'].forEach((m, i) => (MONTHS[m] = i + 1));

type Section = 'NONE' | 'SUMMARY' | 'DECISIONS' | 'ACTIONS' | 'ATTENDEES' | 'OTHER';

/** Drafts minutes: summary, decisions and actions, each tied to its source line. Never guesses a name or a date. */
export function readMinutes(lines: readonly MinutesLine[], team: readonly ReaderMember[], given: string): ReadDraft {
  // A date written in the minutes ("Date: 9 December 2026") anchors a day with no year before the meeting record's date
  // (RulesMinutesReader.writtenDate, slice 1 review).
  const meetingDate = writtenDate(lines, given);
  const names = new Names(team);
  const decisions: DraftDecisionRow[] = [];
  const actions: DraftActionRow[] = [];
  const attendees: DraftAttendeeRow[] = [];
  const summary: string[] = [];
  let section: Section = 'NONE';
  const anySummaryHeading = lines.some((l) => !l.cells && isHeading(l.text, 'summary', 'notes', 'discussion'));
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.cells) {
      i = readTable(lines, i, names, meetingDate, actions, decisions) - 1;
      continue;
    }
    let t = (line.text ?? '').trim();
    if (!t) {
      if (section === 'ATTENDEES') section = 'NONE'; // a blank line ends an attendee list that has no heading after it
      continue;
    }
    const h = HEADING.exec(t);
    if (h) {
      const w = h[1].toLowerCase();
      section = w.startsWith('decision') || w === 'agreed' ? 'DECISIONS'
        : w.startsWith('action') || w === 'next steps' ? 'ACTIONS'
        : w === 'summary' || w === 'notes' || w === 'discussion' || w === 'minutes' ? 'SUMMARY'
        : w === 'attendees' || w === 'present' ? 'ATTENDEES'
        : 'OTHER';
      continue;
    }
    // An attendee line outside the action and decision lists, when it names at least one person; otherwise the line
    // is read as usual ("- Present: revised pricing to the CFO" under Actions is an action).
    const al = ATTENDEES_LINE.exec(t);
    if (al && section !== 'ACTIONS' && section !== 'DECISIONS' && addAttendees(al[1], line.number, names, attendees) > 0) {
      continue;
    }
    let speaker: string | null = null;
    const sp = SPEAKER.exec(t);
    if (sp && (ACTION_LINE.test(sp[2]) || DECISION_LINE.test(sp[2]))) {
      speaker = sp[1];
      t = sp[2];
    }
    const a = ACTION_LINE.exec(t);
    const d = DECISION_LINE.exec(t);
    if (a) actions.push(action(a[1], speaker, line.number, names, meetingDate));
    else if (d) decisions.push(decision(d[1], line.number, names));
    else if (section === 'ACTIONS') actions.push(action(unbullet(t), null, line.number, names, meetingDate));
    else if (section === 'DECISIONS') decisions.push(decision(unbullet(t), line.number, names));
    else if (section === 'ATTENDEES') addAttendees(unbullet(t), line.number, names, attendees);
    else if (section === 'SUMMARY' || (section === 'NONE' && !anySummaryHeading)) summary.push(t);
  }
  let s = summary.join('\n').trim();
  if (s.length > 4000) s = s.slice(0, 4000);
  return { summary: s ? s : null, decisions, actions, attendees };
}

/** The names on one attendee line, as RulesMinutesReader.attendees: roles dropped, matched like owners, no repeats. */
function addAttendees(raw: string, lineNo: number, names: Names, out: DraftAttendeeRow[]): number {
  let found = 0;
  // Commas and semicolons first, then drop a role after a dash, then split on "and", "&" and "/".
  const parts = raw
    .replace(/\([^)]*\)/g, ' ')
    .split(/[,;]/)
    .flatMap((seg) => seg.replace(/\s[-–].*$/, '').split(new RegExp(NAME_SPLIT.source, 'i')));
  for (const part of parts) {
    const n = part.replace(/^@/, '').replace(/[.:]+$/, '').trim();
    if (!n || n.length > 60 || n.split(/\s+/).length > 5) continue;
    found++;
    const m = names.match(n);
    const id = m?.userId ?? null;
    const dup = out.some((a) => (id !== null ? a.userId === id : a.userId === null && norm(a.name) === norm(n)));
    if (!dup) out.push({ name: n, userId: id, sourceLine: lineNo });
  }
  return found;
}

function readTable(
  lines: readonly MinutesLine[], start: number, names: Names, meeting: string, actions: DraftActionRow[], decisions: DraftDecisionRow[],
): number {
  const table = lines[start].table;
  let end = start;
  while (end < lines.length && lines[end].cells && lines[end].table === table) end++;
  const head = (lines[start].cells ?? []).map((c) => c.toLowerCase());
  const act = column(head, 'action', 'task', 'what', 'item');
  const dec = column(head, 'decision');
  const own = column(head, 'owner', 'who', 'assigned to', 'responsible');
  const due = column(head, 'due', 'date', 'by when', 'deadline', 'when');
  const why = column(head, 'reason', 'why', 'rationale');
  const by = column(head, 'decided by', 'by whom');
  for (let r = start + 1; r < end; r++) {
    const row = lines[r];
    const c = row.cells ?? [];
    if (act >= 0 && own >= 0) {
      const text = cell(c, act);
      if (!text) continue;
      const ownerRaw = cell(c, own);
      const dueRaw = due >= 0 ? cell(c, due) : '';
      const m = names.match(ownerRaw);
      actions.push({ text, ownerId: m?.userId ?? null, ownerRaw: blank(ownerRaw), dueDate: parseDate(dueRaw, meeting), dueRaw: blank(dueRaw), sourceLine: row.number });
    } else if (dec >= 0) {
      const text = cell(c, dec);
      if (!text) continue;
      const byRaw = by >= 0 ? cell(c, by) : '';
      const m = names.match(byRaw);
      decisions.push({ text, decidedById: m?.userId ?? null, decidedByRaw: blank(byRaw), reason: why >= 0 ? blank(cell(c, why)) : null, sourceLine: row.number });
    }
  }
  return end;
}

function action(body: string, speaker: string | null, lineNo: number, names: Names, meeting: string): DraftActionRow {
  const text = body.trim();
  let ownerRaw: string | null = null;
  let dueRaw: string | null = null;
  // The phrases the reader takes out, as [start, end) spans of text; removed from the action's own text.
  const cuts: [number, number][] = [];
  const o = OWNER_TAG.exec(text);
  if (o) {
    ownerRaw = o[1].trim();
    cuts.push([o.index, o.index + o[0].length]);
  }
  DUE_TAG.lastIndex = 0;
  let du: RegExpExecArray | null;
  while ((du = DUE_TAG.exec(text))) {
    if (parseDate(du[1], meeting) !== null || du[0].toLowerCase().startsWith('due')) {
      dueRaw = du[1].trim();
      if (wordStart(text, du.index)) cuts.push([du.index, du.index + du[0].length]);
      break;
    }
    if (du[0].length === 0) DUE_TAG.lastIndex++;
  }
  DUE_TAG.lastIndex = 0;
  if (ownerRaw === null) {
    const at = AT_NAME.exec(text);
    const nt = NAME_TO.exec(text);
    if (at) {
      ownerRaw = at[1].trim();
      if (atEdge(text, at.index, at.index + at[0].length)) cuts.push([at.index, at.index + at[0].length]);
    } else if (nt && names.match(nt[1])) {
      ownerRaw = nt[1];
      cuts.push([0, text.length - nt[2].length]);
    } else if (speaker !== null && /^(i|i'll|i will|me)\b.*$/i.test(text)) {
      ownerRaw = speaker;
      const self = SELF.exec(text);
      if (self) cuts.push([0, self[0].length]);
    }
  }
  if (dueRaw === null) {
    const span = findDateSpan(text, meeting);
    if (span) {
      dueRaw = text.slice(span[0], span[1]);
      // A bare date is the due date's phrase only after "on", "by" and the like, or at the end of the line;
      // "Re-run the 30/09/2026 valuation" keeps its date in the text.
      const prep = DATE_PREP.exec(text.slice(0, span[0]));
      if (prep) cuts.push([prep.index, span[1]]);
      else if (/^[\s,;:.)\-–]*$/.test(text.slice(span[1]))) cuts.push([span[0], span[1]]);
    }
  }
  const m = names.match(ownerRaw);
  return { text: withoutSpans(text, cuts), ownerId: m?.userId ?? null, ownerRaw: blank(ownerRaw), dueDate: parseDate(dueRaw, meeting), dueRaw: blank(dueRaw), sourceLine: lineNo };
}

/**
 * The text with the spans removed and the seams tidied (RulesMinutesReader.without): no empty brackets, doubled or
 * dangling separators. When the start was cut, a first word in lower case gets its capital; "eMACH" and "iOS" are left
 * alone. Unchanged when nothing was taken out; kept whole if nothing is left.
 */
export function withoutSpans(text: string, cuts: readonly (readonly [number, number])[]): string {
  if (!cuts.length) return text;
  const sorted = [...cuts].sort((a, b) => a[0] - b[0]);
  let out = '';
  let at = 0;
  for (const [s, e] of sorted) {
    if (s > at) out += text.slice(at, s);
    at = Math.max(at, e);
  }
  if (at < text.length) out += text.slice(at);
  const t = out
    .replace(/\(\s*(?:[,;:\-–]\s*)*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/ ([,;:.!?)])/g, '$1')
    .replace(/([,;:\-–])(?:\s*[,;:\-–])+/g, '$1')
    .replace(/^[\s,;:\-–]+/, '')
    .replace(/[\s,;:\-–]+$/, '')
    .replace(/[\s,;:\-–]+([.!?])$/, '$1')
    .trim();
  if (!t || /^[.!?]+$/.test(t)) return text;
  const startCut = sorted[0][0] === 0 || !text.slice(0, sorted[0][0]).trim();
  return startCut && /^\p{Ll}+(?![\p{L}\p{N}])/u.test(t) ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

function wordStart(text: string, i: number): boolean {
  return i === 0 || !/[\p{L}\p{N}]/u.test(text.charAt(i - 1));
}

/** True when only punctuation or spaces stand between the span and one end of the text. */
function atEdge(text: string, start: number, end: number): boolean {
  return /^[\s,;:(\-–]*$/.test(text.slice(0, start)) || /^[\s,;:).\-–]*$/.test(text.slice(end));
}

function decision(body: string, lineNo: number, names: Names): DraftDecisionRow {
  let text = body.trim();
  let byRaw: string | null = null;
  const by = DECIDED_BY.exec(text);
  if (by) {
    byRaw = by[1].trim();
    text = text.slice(0, by.index).trim();
  }
  let reason: string | null = null;
  const b = BECAUSE.exec(text);
  if (b && b[1].trim()) {
    text = b[1].trim().replace(/[,;]$/, '');
    reason = b[2].trim();
  }
  const m = names.match(byRaw);
  return { text, decidedById: m?.userId ?? null, decidedByRaw: blank(byRaw), reason, sourceLine: lineNo };
}

/** Where the first date in the text that parses is, as [start, end), or null. */
function findDateSpan(text: string, meeting: string): [number, number] | null {
  for (const p of [ISO, UK, DAY_MONTH, MONTH_DAY]) {
    const g = new RegExp(p.source, 'g');
    let m: RegExpExecArray | null;
    while ((m = g.exec(text))) {
      if (parseDate(m[0], meeting) !== null) return [m.index, m.index + m[0].length];
    }
  }
  return null;
}

/**
 * A date written as 2026-12-18, 18/12/2026, 18/12/26, 18 Dec, 18 December 2026 or Dec 18, as an ISO date. Without a
 * year, the meeting's year, or the next year when that date is already before the meeting. Weekdays and "next week"
 * stay blank. `meeting` is the meeting's ISO date.
 */
export function parseDate(raw: string | null | undefined, meeting: string): string | null {
  if (!raw || !raw.trim()) return null;
  const s = raw.trim();
  let m = ISO.exec(s);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = UK.exec(s);
  if (m) {
    const y = +m[3];
    return ymd(y < 100 ? 2000 + y : y, +m[2], +m[1]);
  }
  m = DAY_MONTH.exec(s);
  if (m && MONTHS[m[2].toLowerCase()]) return withYear(+m[1], MONTHS[m[2].toLowerCase()], m[3], meeting);
  m = MONTH_DAY.exec(s);
  if (m && MONTHS[m[1].toLowerCase()]) return withYear(+m[2], MONTHS[m[1].toLowerCase()], m[3], meeting);
  return null;
}

const DATE_LINE = /^\s*(?:meeting\s+)?date(?:\s+of\s+(?:the\s+)?meeting)?\s*[:\-–]\s*(.+)$/i;
const HAS_YEAR = /\b\d{4}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/;

/** The first "Date: ..." line that names a full date with its year; else the meeting's own date. */
export function writtenDate(lines: readonly MinutesLine[], meeting: string): string {
  for (const l of lines) {
    if (l.cells || !l.text) continue;
    const m = DATE_LINE.exec(l.text);
    if (m && HAS_YEAR.test(m[1])) {
      const d = parseDate(m[1], meeting);
      if (d) return d;
    }
  }
  return meeting;
}

function withYear(day: number, month: number, year: string | undefined, meeting: string): string | null {
  if (year) return ymd(+year, month, day);
  const base = meeting || new Date().toISOString().slice(0, 10);
  const by = +base.slice(0, 4);
  const d = ymd(by, month, day);
  if (d === null) return null;
  return d < base ? ymd(by + 1, month, day) : d;
}

/** A valid calendar date as ISO, or null (LocalDate.of throws for 31 Feb). */
function ymd(y: number, m: number, d: number): string | null {
  if (!Number.isInteger(y) || y < 1 || y > 9999 || m < 1 || m > 12 || d < 1) return null;
  const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (d > dim) return null;
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Team names, normalised: lower case, single spaces, letters and digits only. */
class Names {
  private readonly full = new Map<string, ReaderMember>();
  private readonly first = new Map<string, ReaderMember[]>();

  constructor(team: readonly ReaderMember[]) {
    for (const m of team) {
      this.full.set(norm(m.name), m);
      this.full.set(norm(m.login), m);
      const f = norm(m.name).split(' ')[0];
      this.first.set(f, [...(this.first.get(f) ?? []), m]);
    }
  }

  match(raw: string | null | undefined): ReaderMember | null {
    if (!raw || !raw.trim()) return null;
    const n = norm(raw);
    const exact = this.full.get(n);
    if (exact) return exact;
    const f = this.first.get(n);
    if (!f || f.length !== 1) return null;
    let similar = 0;
    for (const [k, v] of this.first) if (k.startsWith(n)) similar += v.length;
    return similar === 1 ? f[0] : null;
  }
}

function norm(s: string | null | undefined): string {
  return (s ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function isHeading(t: string | null | undefined, ...words: string[]): boolean {
  if (!t) return false;
  const h = HEADING.exec(t.trim());
  return !!h && words.includes(h[1].toLowerCase());
}

function column(head: readonly string[], ...names: string[]): number {
  for (const n of names) {
    for (let i = 0; i < head.length; i++) if (head[i] === n || head[i].startsWith(n)) return i;
  }
  return -1;
}

function cell(cells: readonly string[], i: number): string {
  return i >= 0 && i < cells.length && cells[i] != null ? cells[i].trim() : '';
}

function unbullet(t: string): string {
  const b = BULLET.exec(t);
  return b ? b[1].trim() : t;
}

function blank(s: string | null | undefined): string | null {
  return !s || !s.trim() ? null : s.trim();
}
