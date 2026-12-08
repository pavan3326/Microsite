import { WcFeedbackTone } from '../core/types';

export interface WcToastOptions {
  tone?: Exclude<WcFeedbackTone, 'warning'>;
  message: string;
  /** One action, one or two words ("View"). */
  action?: { label: string; run: () => void };
  /** Shorthand for an "Undo" action (10 s). */
  undo?: () => void;
  /** Override the 6 s / 10 s default. */
  duration?: number;
}

export interface WcToastItem extends WcToastOptions {
  id: number;
  /** Set on the summary toast that replaces an overflowing queue ("4 updates"). */
  collapsedCount?: number;
}

export const WC_TOAST_DURATION = 6000;
export const WC_TOAST_DURATION_WITH_ACTION = 10000;
export const WC_TOAST_MAX_QUEUED = 3;

/**
 * The toast queue and timer (04 FB-03): one visible; up to 3 queued FIFO; a 4th collapses the queue
 * into one "n updates — View in notifications" toast. 6 s without an action, 10 s with one; the
 * countdown pauses while hovered or focused. Pure logic (no Angular) so it is unit-testable.
 */
export class WcToastQueue {
  current: WcToastItem | null = null;
  queue: WcToastItem[] = [];
  private nextId = 1;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private startedAt = 0;
  private remaining = 0;
  private paused = false;

  constructor(
    private readonly onChange: () => void = () => undefined,
    private readonly now: () => number = () => Date.now(),
  ) {}

  static durationOf(t: WcToastOptions): number {
    if (t.duration !== undefined) {
      return t.duration;
    }
    return t.action || t.undo ? WC_TOAST_DURATION_WITH_ACTION : WC_TOAST_DURATION;
  }

  push(options: WcToastOptions): WcToastItem {
    const item: WcToastItem = { tone: 'success', ...options, id: this.nextId++ };
    if (!this.current) {
      this.show(item);
    } else {
      const last = this.queue[this.queue.length - 1];
      if (last?.collapsedCount) {
        last.collapsedCount += 1;
        last.message = WcToastQueue.collapsedMessage(last.collapsedCount);
      } else if (this.queue.length < WC_TOAST_MAX_QUEUED) {
        this.queue.push(item);
      } else {
        const count = this.queue.length + 1;
        this.queue = [
          {
            id: this.nextId++,
            tone: 'info',
            message: WcToastQueue.collapsedMessage(count),
            collapsedCount: count,
          },
        ];
      }
      this.onChange();
    }
    return item;
  }

  static collapsedMessage(n: number): string {
    return `${n} updates — View in notifications`;
  }

  /** Close the visible toast and show the next one. */
  dismiss(id?: number): void {
    if (id !== undefined && this.current?.id !== id) {
      this.queue = this.queue.filter((t) => t.id !== id);
      this.onChange();
      return;
    }
    clearTimeout(this.timer);
    this.current = null;
    const next = this.queue.shift();
    if (next) {
      this.show(next);
    } else {
      this.onChange();
    }
  }

  pause(): void {
    if (!this.current || this.paused) {
      return;
    }
    this.paused = true;
    clearTimeout(this.timer);
    this.remaining -= this.now() - this.startedAt;
  }

  resume(): void {
    if (!this.current || !this.paused) {
      return;
    }
    this.paused = false;
    this.arm(Math.max(this.remaining, 1000));
  }

  isPaused(): boolean {
    return this.paused;
  }

  destroy(): void {
    clearTimeout(this.timer);
  }

  private show(item: WcToastItem): void {
    this.current = item;
    this.paused = false;
    this.arm(WcToastQueue.durationOf(item));
    this.onChange();
  }

  private arm(ms: number): void {
    clearTimeout(this.timer);
    this.remaining = ms;
    this.startedAt = this.now();
    this.timer = setTimeout(() => this.dismiss(), ms);
  }
}
