import { ErrorHandler, Injectable, inject, signal } from '@angular/core';
import { ApiError } from '../http/api-error';
import { WcApiEvents } from '../http/api-events';

export interface WcCapturedError {
  readonly message: string;
  readonly correlationId: string | null;
  readonly at: Date;
}

/**
 * Global error handler. Unhandled errors are logged with their correlation id (so support can find
 * the request) and kept as `lastError`. Nothing is shown as a toast: errors are never toasts
 * (04 FB-03). Screens show their own error state (catalogue §0.6).
 */
@Injectable()
export class WcErrorHandler implements ErrorHandler {
  private readonly last = signal<WcCapturedError | null>(null);
  readonly lastError = this.last.asReadonly();
  private readonly events = inject(WcApiEvents);

  handleError(error: unknown): void {
    const unwrapped = unwrap(error);
    const correlationId = unwrapped instanceof ApiError ? unwrapped.correlationId : null;
    const message = unwrapped instanceof Error ? unwrapped.message : String(unwrapped);
    this.last.set({ message, correlationId, at: new Date() });
    // A 412 / 409 that no form caught: the shell shows its page-level conflict banner (backend readiness).
    if (unwrapped instanceof ApiError && unwrapped.kind === 'conflict') this.events.emitUnhandledConflict(correlationId);
    console.error(correlationId ? `[WealthConnect] ${message} (correlation ${correlationId})` : `[WealthConnect] ${message}`, unwrapped);
  }
}

function unwrap(error: unknown): unknown {
  // Promise rejections arrive wrapped by zone-less Angular as { rejection }.
  if (error && typeof error === 'object' && 'rejection' in error) {
    return (error as { rejection: unknown }).rejection;
  }
  return error;
}
