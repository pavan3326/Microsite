import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, ElementRef, inject, input, output } from '@angular/core';
import { LucideArrowRight, LucideSparkles } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';

export type WcAssistantTab = 'chat' | 'history' | 'about';

/**
 * Assistant panel — the Symphony "Lexi" shell (03 B8.9, PP-GLB-05), hosted in `wc-right-panel`.
 * Tabs Chat · History · About; the welcome state; the context strip. The conversation, composer and
 * grounding are projected by the Grounded Assistant feature (F1) into the default slot; until then
 * the welcome state shows.
 */
@Component({
  selector: 'wc-assistant-panel',
  imports: [WcIcon, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-shell-lexi' },
  template: `
    <div class="wc-shell-lexi__tabs" role="tablist" [attr.aria-label]="'wc.header.assistant' | transloco">
      @for (t of tabs; track t.id) {
        <button
          type="button"
          role="tab"
          class="wc-shell-lexi__tab"
          [id]="'wc-lexi-tab-' + t.id"
          [attr.aria-controls]="'wc-lexi-panel'"
          [attr.aria-selected]="tab() === t.id"
          [attr.tabindex]="tab() === t.id ? 0 : -1"
          (click)="tabChange.emit(t.id)"
          (keydown)="onTabKey($event)"
          [attr.data-testid]="'PP-GLB-05__tab-' + t.id"
        >
          {{ t.label | transloco }}
        </button>
      }
    </div>
    <div class="wc-shell-lexi__body" role="tabpanel" id="wc-lexi-panel" [attr.aria-labelledby]="'wc-lexi-tab-' + tab()">
      @if (showWelcome()) {
        <div class="wc-shell-lexi__welcome" data-testid="PP-GLB-05__welcome">
          <span class="wc-shell-lexi__owl" aria-hidden="true"><wc-icon [icon]="icons.sparkles" size="md" /></span>
          <h3>{{ 'wc.assistantPanel.welcome.title' | transloco }}</h3>
          <p>{{ 'wc.assistantPanel.welcome.body' | transloco }}</p>
          <p class="wc-shell-lexi__scope">{{ scopeLine() || ('wc.assistantPanel.scope' | transloco) }}</p>
          <button type="button" class="wc-shell-pill" (click)="startChat.emit()" data-testid="PP-GLB-05__start">
            {{ 'wc.assistantPanel.start' | transloco }} <wc-icon [icon]="icons.arrow" size="xs" />
          </button>
        </div>
      }
      <ng-content />
    </div>
    <div class="wc-shell-lexi__strip"><wc-icon [icon]="icons.sparkles" size="xs" />{{ 'wc.assistantPanel.strip' | transloco }}</div>
    <ng-content select="[wcAssistantComposer]" />
  `,
})
export class WcAssistantPanel {
  readonly tab = input<WcAssistantTab>('chat');
  readonly showWelcome = input(true);
  /** The scope line under the welcome; defaults to the library's wording. */
  readonly scopeLine = input('');
  readonly tabChange = output<WcAssistantTab>();
  readonly startChat = output<void>();

  /** `label` is a text key (wc.json). */
  protected readonly tabs: readonly { id: WcAssistantTab; label: string }[] = [
    { id: 'chat', label: 'wc.assistantPanel.tab.chat' },
    { id: 'history', label: 'wc.assistantPanel.tab.history' },
    { id: 'about', label: 'wc.assistantPanel.tab.about' },
  ];
  protected readonly icons = { sparkles: LucideSparkles, arrow: LucideArrowRight };
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  /**
   * Decision GAP-74 (5 Oct 2026): WAI-ARIA tabs pattern - one tab stop (roving tabindex); ← / → move and
   * wrap, Home / End go to the first / last tab; selection follows focus.
   */
  protected onTabKey(event: KeyboardEvent): void {
    const ids = this.tabs.map((t) => t.id);
    const at = ids.indexOf(this.tab());
    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = (at + 1) % ids.length;
        break;
      case 'ArrowLeft':
        next = (at - 1 + ids.length) % ids.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = ids.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    this.tabChange.emit(ids[next]);
    this.host.nativeElement.querySelector<HTMLElement>(`#wc-lexi-tab-${ids[next]}`)?.focus();
  }
}
