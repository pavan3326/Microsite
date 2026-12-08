import type { BankLine, Submission, SubmissionProgress } from '@wc/api/lib/domains/submission/submission.models';

/**
 * DS-BID-11 pure rules: the readiness bar, waiting time and the answer's marked text. No Angular, so the spec can run
 * them on the stand-in's answers. Every figure comes from the server; this file only arranges it.
 */

/** A segment of the readiness bar, in reading order: done first, then what is nearest to done. */
export type SegmentId = 'approved' | 'signoff' | 'returned' | 'inWork' | 'notLoaded';
export const SEGMENTS: readonly SegmentId[] = ['approved', 'signoff', 'returned', 'inWork', 'notLoaded'];

export interface Segment {
  readonly id: SegmentId;
  readonly count: number;
  /** Share of the bar, 0 to 100. */
  readonly pct: number;
}

/** The bar's segments with a count above zero. A bid with no lines at all has no segments, not a zero-width bar. */
export function segments(p: SubmissionProgress): Segment[] {
  if (!p.total) return [];
  return SEGMENTS.map((id) => ({ id, count: p[id], pct: (p[id] / p.total) * 100 })).filter((s) => s.count > 0);
}

/** Whole days from an ISO date or date-time to the business date; null when either is missing. Never negative. */
export function daysSince(since: string | undefined, today: string | null | undefined): number | null {
  if (!since || !today) return null;
  const a = Date.parse(since.slice(0, 10));
  const b = Date.parse(today.slice(0, 10));
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

/** Lines still blocking, over every holder. */
export function blockingCount(s: Submission): number {
  return s.progress.loaded - s.progress.approved;
}

/** The answer with the text that must not go out marked, as safe text runs (another client's name, or the claim). */
export function answerRuns(l: BankLine): { text: string; mark: boolean }[] {
  const a = l.answer ?? '';
  const at = l.mark ? a.indexOf(l.mark) : -1;
  if (!l.mark || at < 0) return a ? [{ text: a, mark: false }] : [];
  return [
    { text: a.slice(0, at), mark: false },
    { text: l.mark, mark: true },
    { text: a.slice(at + l.mark.length), mark: false },
  ].filter((r) => r.text);
}

/** Save a file the browser received (the export). */
export function saveBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
