/**
 * Publishing a room's requirements from the bid: the one place a bid line becomes something a buying team can read.
 *
 * Rules (decision: only what we can stand behind reaches a prospect):
 * - Only lines whose answer was signed off reach the room: APPROVED, or LOCKED once submitted. Drafted, in edit,
 *   waiting for sign-off, returned and changed lines are left out entirely, not shown blank. A CHANGED line was
 *   approved once, but its text moved after the signature, so the signature no longer covers it.
 * - The text shown is the text that was signed (`approvedText`), never the live draft; a line without one is not shared.
 * - A line that still carries another client's name is held back even if approved (belt and braces: the name check
 *   should have stopped the approval).
 * - The bank's code, label and score are derived from our fit through the bid's scale. Our fit itself, cost, days,
 *   owners, sources, flags and review state never leave this function.
 * - A dated answer carries the month it is planned for, never the release code.
 *
 * The Room API does the same at publish time and stores the result as the room's snapshot.
 */
import type { LineRecord, ScaleRecord } from '../bid/bid.records';
import type { BankCode, RequirementArea, RoomRequirement } from './room.models';

export const SHAREABLE_STATUSES: ReadonlySet<LineRecord['status']> = new Set(['APPROVED', 'LOCKED']);

export interface PublishInput {
  readonly lines: readonly LineRecord[];
  readonly scale: ScaleRecord;
  readonly sections: readonly { readonly code: string; readonly name: string }[];
  /** Sections answered from the technical side (integration, security): what the IT and security evaluator reads. */
  readonly technicalSections: readonly string[];
}

export function shareable(line: LineRecord): boolean {
  return SHAREABLE_STATUSES.has(line.status) && !!line.fit && !!line.approvedText && !line.nameFound && !line.flags.includes('NAME');
}

export function bankScale(scale: ScaleRecord): BankCode[] {
  return scale.codes.map((c) => ({ code: c.code, label: c.label, score: c.score }));
}

export function publishRequirements(input: PublishInput): RoomRequirement[] {
  const codes = new Map(input.scale.codes.map((c) => [c.code, c]));
  const sectionName = new Map(input.sections.map((s) => [s.code, s.name]));
  return input.lines.filter(shareable).flatMap((l) => {
    const code = codes.get(input.scale.fits[l.fit!] ?? '');
    if (!code) return [];
    const area: RequirementArea = input.technicalSections.includes(l.sectionCode) ? 'technical' : 'business';
    const month = l.promiseRelease ? input.scale.releases[l.promiseRelease] : undefined;
    const item: RoomRequirement = {
      ref: l.ref,
      section: { code: l.sectionCode, name: sectionName.get(l.sectionCode) ?? l.sectionCode },
      area,
      ...(l.priority ? { priority: l.priority } : {}),
      requirement: l.requirement,
      answer: l.approvedText!,
      code: code.code,
      label: code.label,
      score: code.score,
      ...(code.moneyRule === 'DATED' && month ? { planned: { month } } : {}),
    };
    return [item];
  });
}
