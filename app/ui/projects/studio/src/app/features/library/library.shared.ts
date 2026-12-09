import { HttpErrorResponse } from '@angular/common/http';
import { ApiError } from '@wc/core';
import type { WcTone } from '@wc/ui/lib/core/types';
import type { Answer, Proof, ProofState } from '@wc/api/lib/domains/library/library.models';

/**
 * What the three library screens share: the state an answer or proof is in (one word, one tone, always shown with
 * its icon and label by wc-status-chip), the refusal text the service writes for people, and the field access.
 *
 * Status tones (dataviz, 9 Dec 2026): states are status, not series, so they use the reserved status tones through
 * wc-status-chip (colour + icon + text, never colour alone) and counts stay in text inks. Current and usable are
 * success; stale and expired are warning, because they block use until someone acts; waiting for approval or for legal
 * is pending; not covered is error; draft and retired are neutral.
 */
export type AnswerState = 'current' | 'stale' | 'in_review' | 'draft' | 'retired';

export function answerState(a: Pick<Answer, 'status' | 'stale'>): AnswerState {
  if (a.status === 'APPROVED') return a.stale ? 'stale' : 'current';
  return a.status === 'IN_REVIEW' ? 'in_review' : a.status === 'RETIRED' ? 'retired' : 'draft';
}

export const ANSWER_TONE: Readonly<Record<AnswerState, WcTone>> = {
  current: 'success', stale: 'warning', in_review: 'pending', draft: 'neutral', retired: 'neutral',
};

export const PROOF_TONE: Readonly<Record<ProofState, WcTone>> = {
  usable: 'success', expired: 'warning', with_legal: 'pending', not_covered: 'error', draft: 'neutral', retired: 'neutral',
};

export function proofTone(p: Pick<Proof, 'state'>): WcTone {
  return PROOF_TONE[p.state];
}

/** The text to show for a failed call: the problem's detail, which the service writes for people. */
export function problemText(e: unknown, fallback: string): string {
  if (e instanceof ApiError) return e.detail || e.fieldErrors[0]?.message || e.title || fallback;
  if (e instanceof HttpErrorResponse && e.error && typeof e.error === 'object' && 'detail' in e.error) return String(e.error.detail);
  return fallback;
}

/** The refusal code of a failed call, when the service gave one. */
export function problemCode(e: unknown): string {
  if (e instanceof ApiError) return e.fieldErrors[0]?.code ?? '';
  if (e instanceof HttpErrorResponse && e.error?.errors?.[0]?.code) return String(e.error.errors[0].code);
  return '';
}

/** The HTTP status of a failed call. */
export function problemStatus(e: unknown): number {
  if (e instanceof ApiError) return e.status;
  if (e instanceof HttpErrorResponse) return e.status;
  return 0;
}

/** Days from one ISO date to another (positive when `to` is later). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export const canEdit = (access: Readonly<Record<string, string>> | undefined, key: string) => access?.[key] === 'edit';
export const canSee = (access: Readonly<Record<string, string>> | undefined, key: string) => !!access && key in access;
