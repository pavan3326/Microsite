import { Injectable, InjectionToken, inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';

export type WcSaveState = 'saved' | 'saving' | 'failed' | 'unsaved';

/**
 * Implemented by every page or drawer that holds input (03 B8.3). Autosaving forms report their
 * save state: the guard only prompts while a save is pending or has failed.
 */
export interface WcDirtyState {
  isDirty(): boolean;
  saveState?(): WcSaveState;
  /** Names the object in the dialog body: "the risk profile", "this note". */
  dirtyObjectName?(): string;
}

export interface WcDiscardPromptOptions {
  readonly objectName: string;
  readonly saveFailed: boolean;
}

/** Shows the "Discard changes?" dialog and resolves true when the user chooses to discard. */
export interface WcDiscardPrompt {
  confirm(options: WcDiscardPromptOptions): Promise<boolean>;
}

/**
 * The application provides the real dialog (`WcDiscardDialogService` from the shell). The fallback
 * uses the browser's own confirm so the guard is never a no-op.
 */
export const WC_DISCARD_PROMPT = new InjectionToken<WcDiscardPrompt>('WC_DISCARD_PROMPT', {
  providedIn: 'root',
  factory: () => ({
    confirm: ({ objectName, saveFailed }) =>
      Promise.resolve(
        globalThis.confirm?.(
          saveFailed
            ? 'Discard changes? Your last changes could not be saved.'
            : `Discard changes? You have unsaved changes to ${objectName}. They will be lost.`,
        ) ?? true,
      ),
  }),
});

const SAVE_WAIT_MS = 2000;

/**
 * `CanDeactivateFn` for any page implementing `WcDirtyState`.
 * Clean → leaves. Saving → waits up to 2 s for the save, then prompts. Dirty or failed → prompts.
 */
export const unsavedChangesGuard: CanDeactivateFn<WcDirtyState> = async (component) => {
  if (!component || typeof component.isDirty !== 'function') {
    return true;
  }
  const prompt = inject(WC_DISCARD_PROMPT);
  if (component.saveState?.() === 'saving') {
    const settled = await waitFor(() => component.saveState?.() !== 'saving', SAVE_WAIT_MS);
    if (settled && component.saveState?.() === 'saved' && !component.isDirty()) {
      return true;
    }
  }
  if (!component.isDirty() && component.saveState?.() !== 'failed') {
    return true;
  }
  return prompt.confirm({
    objectName: component.dirtyObjectName?.() ?? 'this page',
    saveFailed: component.saveState?.() === 'failed',
  });
};

function waitFor(predicate: () => boolean, timeoutMs: number): Promise<boolean> {
  return new Promise((resolve) => {
    const started = Date.now();
    const tick = () => {
      if (predicate()) return resolve(true);
      if (Date.now() - started >= timeoutMs) return resolve(false);
      setTimeout(tick, 100);
    };
    tick();
  });
}

/**
 * Browser unload protection (03 B8.3 "browser unload"). Pages register while dirty; the browser
 * shows its own native text.
 */
@Injectable({ providedIn: 'root' })
export class WcUnloadGuard {
  private readonly dirty = new Set<WcDirtyState>();
  private listening = false;
  private readonly handler = (event: BeforeUnloadEvent) => {
    for (const d of this.dirty) {
      if (d.isDirty() || d.saveState?.() === 'failed' || d.saveState?.() === 'saving') {
        event.preventDefault();
        return;
      }
    }
  };

  register(state: WcDirtyState): () => void {
    this.dirty.add(state);
    if (!this.listening && typeof window !== 'undefined') {
      window.addEventListener('beforeunload', this.handler);
      this.listening = true;
    }
    return () => this.dirty.delete(state);
  }
}
