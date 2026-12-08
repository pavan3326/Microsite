import { extractMinutes, minutesKindOf, plainMinutes, type MinutesLine } from '@wc/api/lib/domains/meeting/minutes';

/**
 * The numbered source lines shown beside the draft (DS-MTG-02). The service keeps the extracted text but does not send
 * it back (open item: a `sourceLines` field on the draft), so the page reads the file it has just uploaded with the
 * same reader the service uses (minutes.ts, a port of TextExtractor) and keeps the lines for this browser tab.
 * Numbers match the draft's `sourceLine` because both sides number lines the same way.
 */
const KEY = (meetingId: number) => `ds.minutes.lines.${meetingId}`;

export interface SourceLine {
  readonly number: number;
  readonly text: string;
}

const toSource = (lines: readonly MinutesLine[]): SourceLine[] =>
  lines.map((l) => ({ number: l.number, text: l.cells ? l.cells.filter((c) => c).join('  |  ') : l.text }));

/** The file's lines, or null when this browser cannot read it (PDF is read by the service only). */
export async function linesFromFile(file: File): Promise<SourceLine[] | null> {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = minutesKindOf(file.name, bytes);
    if (kind === 'PDF') return null;
    return toSource(await extractMinutes(kind, bytes));
  } catch {
    return null;
  }
}

export function linesFromText(text: string): SourceLine[] {
  return toSource(plainMinutes(text));
}

export function saveLines(meetingId: number, lines: readonly SourceLine[] | null): void {
  try {
    if (lines) sessionStorage.setItem(KEY(meetingId), JSON.stringify(lines));
    else sessionStorage.removeItem(KEY(meetingId));
  } catch {
    // storage blocked: the lines last for this page only
  }
}

export function loadLines(meetingId: number): SourceLine[] | null {
  try {
    const raw = sessionStorage.getItem(KEY(meetingId));
    const v = raw ? (JSON.parse(raw) as SourceLine[]) : null;
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}
