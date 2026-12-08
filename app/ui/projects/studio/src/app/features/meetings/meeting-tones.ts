import type { WcTone } from '@wc/ui/lib/core/types';

/** Meeting status: notes still to add (neutral), a draft waiting to be checked (pending), confirmed (success). */
export function meetingStatusTone(status: string): WcTone {
  return status === 'confirmed' ? 'success' : status === 'drafted' ? 'pending' : 'neutral';
}

/** Restricted meetings are marked; a deal-team meeting carries no chip. */
export function visibilityTone(visibility: string | undefined): WcTone {
  return visibility === 'COMMERCIAL_IN_CONFIDENCE' ? 'warning' : 'info';
}

/**
 * Action status. Red is kept for overdue, which has its own marker beside the due date, so the status never turns red:
 * open and in progress are info, waiting on someone is pending, done is success and dropped is muted.
 */
export function actionTone(status: string | undefined): WcTone {
  if (status === 'DONE') return 'success';
  if (status === 'DROPPED') return 'neutral';
  return status === 'WAITING_ON_SOMEONE' ? 'pending' : 'info';
}
