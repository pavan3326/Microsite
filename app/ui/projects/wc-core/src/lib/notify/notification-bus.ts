import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';

export type WcToastTone = 'success' | 'info' | 'warning';

export interface WcToastAction {
  /** One or two words: "Undo", "View" (04 FB-04). */
  readonly label: string;
  readonly run: () => void;
}

export interface WcToastMessage {
  readonly id: string;
  /** Past tense, names the object, at most two lines (04 FB-04). */
  readonly text: string;
  readonly tone: WcToastTone;
  readonly action?: WcToastAction;
  readonly at: Date;
}

export type WcToastInput = Omit<WcToastMessage, 'id' | 'at' | 'tone'> & { tone?: WcToastTone };

/**
 * The one channel features use to report a finished, reversible action. `WcToastService` (@wc/ui)
 * subscribes to `messages$` and renders; the notification centre logs the same text (04 FB-05).
 * Errors are never published here (04 FB-03).
 */
@Injectable({ providedIn: 'root' })
export class WcNotificationBus {
  private readonly subject = new Subject<WcToastMessage>();
  private readonly log = signal<readonly WcToastMessage[]>([]);
  private seq = 0;

  readonly messages$ = this.subject.asObservable();
  /** Session history, newest first, so a toast is reachable after it disappears. */
  readonly history = this.log.asReadonly();

  publish(input: WcToastInput): WcToastMessage {
    const message: WcToastMessage = {
      id: `toast-${++this.seq}`,
      text: input.text,
      tone: input.tone ?? 'success',
      action: input.action,
      at: new Date(),
    };
    this.log.update((list) => [message, ...list].slice(0, 100));
    this.subject.next(message);
    return message;
  }
}
