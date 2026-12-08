import { DOCUMENT } from '@angular/common';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';

export type WcShortcutGroup = 'Global' | 'Go to' | 'Lists' | 'Forms' | 'Records';

/**
 * A key chord in a small, readable notation:
 *   'mod+k'  (Ctrl on Windows/Linux, ⌘ on macOS) · 'alt+a' · '/' · '?' · 'c' · 'g t' (a sequence).
 */
export interface WcShortcut {
  readonly keys: string;
  /** Starts with a verb (03 B8.10). */
  readonly description: string;
  readonly group: WcShortcutGroup;
  readonly handler: (event: KeyboardEvent) => void;
  /** Also fires while focus is in a text field (only chords with a modifier may). */
  readonly allowInInput?: boolean;
}

export interface WcShortcutView {
  readonly keys: string;
  /** Display form, e.g. ['Ctrl', 'K'] or ['G', 'then', 'T']. */
  readonly display: readonly string[];
  readonly description: string;
  readonly group: WcShortcutGroup;
}

const SEQUENCE_TIMEOUT_MS = 1500;

/**
 * Global keyboard shortcuts (04 §12.1). The help sheet renders from `registry`, so it is never out
 * of date (03 B8.10). Single-key shortcuts are inactive while typing and can be switched off in the
 * user menu (04 KB-01, WCAG 2.1.4).
 */
@Injectable({ providedIn: 'root' })
export class WcShortcutService {
  private readonly document = inject(DOCUMENT);
  private readonly shortcuts = signal<readonly WcShortcut[]>([]);
  private readonly singleKeyEnabled = signal(true);
  private readonly suspended = signal(0);
  private pendingPrefix: string | null = null;
  private pendingTimer: ReturnType<typeof setTimeout> | null = null;

  readonly isMac = /Mac|iPhone|iPad/.test(this.document.defaultView?.navigator.platform ?? '');
  /** Single-character shortcuts on/off (user menu). */
  readonly singleKeyShortcutsEnabled = this.singleKeyEnabled.asReadonly();

  readonly registry = computed<readonly WcShortcutView[]>(() =>
    this.shortcuts().map((s) => ({
      keys: s.keys,
      display: this.display(s.keys),
      description: s.description,
      group: s.group,
    })),
  );

  constructor() {
    const listener = (event: KeyboardEvent) => this.onKeydown(event);
    this.document.addEventListener('keydown', listener);
    inject(DestroyRef).onDestroy(() => this.document.removeEventListener('keydown', listener));
  }

  /** Register a shortcut. Returns the function that unregisters it. */
  register(shortcut: WcShortcut): () => void {
    this.shortcuts.update((list) => [...list.filter((s) => s.keys !== shortcut.keys), shortcut]);
    return () => this.shortcuts.update((list) => list.filter((s) => s !== shortcut));
  }

  setSingleKeyEnabled(enabled: boolean): void {
    this.singleKeyEnabled.set(enabled);
  }

  /** Modal surfaces suspend global shortcuts while open (focus is trapped). */
  suspend(): () => void {
    this.suspended.update((n) => n + 1);
    let released = false;
    return () => {
      if (!released) {
        released = true;
        this.suspended.update((n) => Math.max(0, n - 1));
      }
    };
  }

  /** ['Ctrl', 'K'] / ['⌘', 'K'] / ['G', 'then', 'T'] */
  display(keys: string): string[] {
    return keys.split(' ').flatMap((chord, i) => {
      const parts = chord.split('+').map((p) => this.label(p));
      return i === 0 ? parts : ['then', ...parts];
    });
  }

  private label(part: string): string {
    switch (part) {
      case 'mod':
        return this.isMac ? '⌘' : 'Ctrl';
      case 'alt':
        return this.isMac ? '⌥' : 'Alt';
      case 'shift':
        return 'Shift';
      case 'esc':
        return 'Esc';
      case 'enter':
        return 'Enter';
      default:
        return part.length === 1 ? part.toUpperCase() : part;
    }
  }

  private onKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing) return;
    const chord = chordOf(event, this.isMac);
    if (!chord) return;
    const typing = isTypingTarget(event.target);
    const hasModifier = chord.includes('+');

    if (this.suspended() > 0 && chord !== 'mod+k') return;

    // Second key of a sequence ("g t").
    if (this.pendingPrefix) {
      const sequence = `${this.pendingPrefix} ${chord}`;
      this.clearPending();
      const match = this.shortcuts().find((s) => s.keys === sequence);
      if (match && !typing && this.singleKeyEnabled()) {
        event.preventDefault();
        match.handler(event);
        return;
      }
    }

    const exact = this.shortcuts().find((s) => s.keys === chord);
    if (exact) {
      const singleKey = !hasModifier;
      if (typing && !(exact.allowInInput && hasModifier)) return;
      if (singleKey && !this.singleKeyEnabled()) return;
      event.preventDefault();
      exact.handler(event);
      return;
    }

    // Start of a sequence?
    if (!hasModifier && !typing && this.singleKeyEnabled() && this.shortcuts().some((s) => s.keys.startsWith(chord + ' '))) {
      this.pendingPrefix = chord;
      this.pendingTimer = setTimeout(() => this.clearPending(), SEQUENCE_TIMEOUT_MS);
    }
  }

  private clearPending(): void {
    this.pendingPrefix = null;
    if (this.pendingTimer) clearTimeout(this.pendingTimer);
    this.pendingTimer = null;
  }
}

/** Normalises a keyboard event to the notation above. Returns null for bare modifier presses. */
export function chordOf(event: KeyboardEvent, isMac: boolean): string | null {
  const key = event.key;
  if (!key || ['Control', 'Meta', 'Alt', 'Shift', 'CapsLock'].includes(key)) return null;
  const mods: string[] = [];
  const mod = isMac ? event.metaKey : event.ctrlKey;
  if (mod) mods.push('mod');
  if (event.altKey) mods.push('alt');
  let name = key === 'Escape' ? 'esc' : key === 'Enter' ? 'enter' : key.toLowerCase();
  // Alt changes the produced character on some layouts; fall back to the physical key.
  if (event.altKey && event.code?.startsWith('Key')) name = event.code.slice(3).toLowerCase();
  // '?' is Shift+/ — keep the character, do not add shift.
  return [...mods, name].join('+');
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (target as HTMLInputElement).type;
    return !['checkbox', 'radio', 'button', 'submit', 'reset', 'range'].includes(type);
  }
  return target.isContentEditable;
}
