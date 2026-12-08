import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';

/** A 412 Precondition Failed: someone else changed the resource (Engineering Guide §5, 04 standards). */
export interface WcConflictEvent {
  readonly url: string;
  readonly method: string;
  /** 412 (stale `If-Match`) or 409 (the resource's state no longer allows the action). */
  readonly status?: number;
  readonly correlationId: string | null;
  readonly at: Date;
}

/**
 * Cross-cutting API events raised by the interceptors.
 *
 * - `conflict$`: every 412 / 409, as it happens. Forms keep handling their own conflicts by catching the
 *   `ApiError` (`isConflict`) and showing the banner at the scope of the record being edited.
 * - `unhandledConflict$`: the subset nobody caught — `WcErrorHandler` raises it when a conflict `ApiError`
 *   reaches it. The shell shows a page-level conflict banner for these, so a conflict is reported exactly once.
 * - `sessionExpired$` / `sessionExpired`: a 401. The shell shows the session-expired banner (Sign in again).
 */
@Injectable({ providedIn: 'root' })
export class WcApiEvents {
  private readonly conflictSubject = new Subject<WcConflictEvent>();
  private readonly sessionExpiredSubject = new Subject<void>();
  private readonly lastConflictSignal = signal<WcConflictEvent | null>(null);
  private readonly unhandledConflictSubject = new Subject<WcConflictEvent>();
  private readonly sessionExpiredSignal = signal(false);

  readonly conflict$ = this.conflictSubject.asObservable();
  readonly sessionExpired$ = this.sessionExpiredSubject.asObservable();
  /** The most recent conflict, for a banner that must survive re-render. */
  readonly lastConflict = this.lastConflictSignal.asReadonly();
  readonly unhandledConflict$ = this.unhandledConflictSubject.asObservable();
  /** True from the first 401 until the user signs in again (the page reloads or leaves). */
  readonly sessionExpired = this.sessionExpiredSignal.asReadonly();

  emitConflict(event: WcConflictEvent): void {
    this.lastConflictSignal.set(event);
    this.conflictSubject.next(event);
  }

  clearConflict(): void {
    this.lastConflictSignal.set(null);
  }

  /** Called by `WcErrorHandler` for a conflict no caller caught; carries the matching `conflict$` event. */
  emitUnhandledConflict(correlationId: string | null): void {
    const last = this.lastConflictSignal();
    const event = last && last.correlationId === correlationId ? last : { url: '', method: '', correlationId, at: new Date() };
    this.unhandledConflictSubject.next(event);
  }

  emitSessionExpired(): void {
    this.sessionExpiredSignal.set(true);
    this.sessionExpiredSubject.next();
  }
}
