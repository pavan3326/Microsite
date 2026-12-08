import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import {
  LucideCalendarPlus,
  LucideDownload,
  LucideFileText,
  LucideLayoutGrid,
  LucideList,
  LucideRefreshCw,
  LucideSlidersHorizontal,
  LucideTrash2,
  LucideX,
} from '@lucide/angular';
import { WcButton } from '../../actions/button.component';
import { WcButtonGroup } from '../../actions/button-group.component';
import { WcIconButton } from '../../actions/icon-button.component';
import { WcLink } from '../../actions/link.component';
import { WcSplitButton } from '../../actions/split-button.component';
import { WcToastService } from '../../feedback/toast.service';
import { GALLERY_STYLES } from '../gallery.styles';

/** Gallery: B3 actions and B2.4 links. */
@Component({
  selector: 'wc-gallery-actions',
  imports: [WcButton, WcIconButton, WcSplitButton, WcButtonGroup, WcLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="g-section" id="actions">
      <div class="g-head">
        <span class="g-kicker">B3 · Actions</span>
        <h2 class="g-h2">Buttons, icon buttons, groups and links</h2>
        <p class="g-lead">Symphony geometry, exact: 38 px, 8 × 24 padding, radius 8, Lato 700 14/22, 16 px icons, 0.15s ease. One primary per view, on the trailing edge. Disabled buttons stay focusable and say why.</p>
      </div>
      <div class="g-demo">
        <div class="g-demo-head"><h3 class="g-demo-title">Button variants</h3><p class="g-note">Hover and press to see Aurum 600 / 800. Loading swaps the label after 300 ms and locks the width.</p></div>
        <div class="g-row">
          <button wcButton variant="primary" [icon]="icons.doc">Issue report</button>
          <button wcButton variant="ghost" [icon]="icons.meeting">Book meeting</button>
          <button wcButton variant="tertiary">Save as draft</button>
          <button wcButton variant="danger" [icon]="icons.trash">Delete draft</button>
          <button wcButton variant="danger-ghost">Abandon case</button>
          <button wcButton variant="primary" [loading]="loading()" loadingLabel="Issuing…" (click)="load()">Issue report</button>
          <button wcButton variant="ghost" [loading]="loading()" loadingLabel="Saving…" (click)="load()">Save changes</button>
        </div>
        <div class="g-row">
          <button wcButton variant="primary" disabledReason="Available once the Okafors have e-signed the suitability report">Proceed to execution</button>
          <button wcButton variant="ghost" disabledReason="Locked while the file is with the checker">Edit details</button>
          <button wcButton variant="tertiary" disabledReason="Nothing to reset">Reset</button>
          <span class="g-note">Available once the Okafors have e-signed the suitability report</span>
        </div>
        <div class="g-row">
          <span class="g-label">Small (table rows only)</span>
          <button wcButton variant="ghost" size="small">Open review</button>
          <button wcButton variant="tertiary" size="small">Draft…</button>
        </div>
      </div>
      <div class="g-grid-2">
        <div class="g-demo">
          <div class="g-demo-head"><h3 class="g-demo-title">Icon buttons</h3><p class="g-note">Every icon-only button has a name and a tooltip. Aurum marks actionable.</p></div>
          <div class="g-row">
            <button wcIconButton [icon]="icons.download" label="Download"></button>
            <button wcIconButton variant="tile" [icon]="icons.filter" label="Filters"></button>
            <button wcIconButton variant="tile" [icon]="icons.refresh" label="Refresh prices"></button>
            <button wcIconButton [icon]="icons.close" label="Close panel" [actionable]="false"></button>
            <button wcIconButton variant="danger" [icon]="icons.trash" label="Delete draft note"></button>
            <button wcIconButton size="dense" [icon]="icons.download" label="Download statement"></button>
            <button wcIconButton variant="tile" [icon]="icons.grid" label="Board view" [pressed]="pressed()" (pressedChange)="pressed.set($event ?? false)"></button>
            <button wcIconButton [icon]="icons.download" label="Download" disabledReason="No documents issued yet"></button>
          </div>
          <div class="g-canvas wc-surface-inverse f-dark g-row">
            <button wcIconButton variant="outline-inverse" [icon]="icons.meeting" label="Book meeting"></button>
            <span class="f-dark-text">Header (outline-inverse, Aurum 300 focus ring)</span>
          </div>
        </div>
        <div class="g-demo">
          <div class="g-demo-head"><h3 class="g-demo-title">Split button and button group</h3></div>
          <div class="g-row">
            <wc-split-button label="Export CSV" [icon]="icons.download" moreLabel="More export options" [options]="exportOptions" (action)="toast('Export started: client book (CSV)')" (optionSelect)="toast('Export started: client book (Excel)')" />
            <wc-split-button label="Book meeting" variant="primary" moreLabel="More ways to book" [options]="bookOptions" (action)="toast('Meeting booked')" />
          </div>
          <div class="g-row">
            <wc-button-group label="Pipeline view" [options]="viewOptions" [value]="view()" (valueChange)="view.set($event)" />
            <wc-button-group label="Mandate" [options]="wrappers" value="discretionary" />
          </div>
          <div class="g-stack">
            <p>Inline link inside prose: see the <a wcLink href="#">ongoing service agreement</a> for review frequency.</p>
            <div class="g-row">
              <a wcLink variant="standalone" [arrow]="true" href="#">View all 24 overdue reviews</a>
              <a wcLink variant="standalone" [external]="true" href="https://example.com">Regulator handbook</a>
            </div>
            <div class="g-canvas g-row"><a wcLink variant="on-canvas" [arrow]="true" href="#">View all in the action inbox</a><span class="g-note">Aurum 800 on the Slate 50 page (DV-05)</span></div>
          </div>
        </div>
      </div>
    </section>
  `,
  styles: [
    GALLERY_STYLES,
    `.f-dark { background: linear-gradient(180deg, var(--color-header-from), var(--color-header-to)); } .f-dark-text { color: var(--color-slate-0); font: var(--wc-type-body-s); }`,
  ],
})
export class WcGalleryActions {
  private readonly toasts = inject(WcToastService);
  protected readonly loading = signal(false);
  protected readonly pressed = signal(false);
  protected readonly view = signal('list');
  protected readonly icons = {
    doc: LucideFileText,
    meeting: LucideCalendarPlus,
    trash: LucideTrash2,
    download: LucideDownload,
    filter: LucideSlidersHorizontal,
    refresh: LucideRefreshCw,
    close: LucideX,
    grid: LucideLayoutGrid,
  };
  protected readonly exportOptions = [{ id: 'xlsx', label: 'Export Excel' }];
  protected readonly bookOptions = [
    { id: 'review', label: 'Annual review' },
    { id: 'video', label: 'Video call' },
  ];
  protected readonly viewOptions = [
    { value: 'list', label: 'List', icon: LucideList },
    { value: 'board', label: 'Board', icon: LucideLayoutGrid },
  ];
  protected readonly wrappers = [
    { value: 'discretionary', label: 'Discretionary' },
    { value: 'advisory', label: 'Advisory' },
    { value: 'gia', label: 'GIA' },
    { value: 'bond', label: 'Bond', disabledReason: 'No bond held' },
  ];

  protected load(): void {
    this.loading.set(true);
    setTimeout(() => this.loading.set(false), 2500);
  }

  protected toast(message: string): void {
    this.toasts.show({ message, tone: 'success' });
  }
}
