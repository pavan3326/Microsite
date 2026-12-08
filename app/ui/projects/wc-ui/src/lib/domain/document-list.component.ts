import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { LucideChevronDown, LucideEllipsis, LucideFileText } from '@lucide/angular';
import { WcIconButton } from '../actions/icon-button.component';
import { WcIcon } from '../core/icon.component';
import { WcTone } from '../core/types';
import { WcStatusChip } from '../data/status-chip.component';
import { WcSpinner } from '../feedback/spinner.component';
import { WcState } from '../feedback/state.component';
import { formatDate } from '../format/format';

export type WcDocumentStatus = 'Not issued' | 'Issued' | 'Signed' | 'Superseded' | 'Sent for signature' | 'Delivery failed' | 'Generating';

export interface WcDocument {
  id: string;
  name: string;
  /** Template class (the Document/Correspondence template master). */
  templateClass: string;
  status: WcDocumentStatus;
  statusDate?: Date | string;
  channel?: 'Email' | 'Portal' | 'Post';
  deliveryNote?: string;
  durable?: boolean;
  amended?: boolean;
  canResend?: boolean;
  superseded?: WcDocument[];
}

const TONES: Record<WcDocumentStatus, WcTone> = {
  'Not issued': 'neutral',
  // Decision VOCAB-01 (5 Oct 2026): Issued = success (one intent everywhere, 04 ST-02).
  Issued: 'success',
  Signed: 'success',
  Superseded: 'neutral',
  'Sent for signature': 'pending',
  'Delivery failed': 'error',
  Generating: 'info',
};

/** Text key for each status code (wc.json). */
const STATUS_KEYS: Record<WcDocumentStatus, string> = {
  'Not issued': 'wc.documentList.status.notIssued',
  Issued: 'wc.documentList.status.issued',
  Signed: 'wc.documentList.status.signed',
  Superseded: 'wc.documentList.status.superseded',
  'Sent for signature': 'wc.documentList.status.sentForSignature',
  'Delivery failed': 'wc.documentList.status.deliveryFailed',
  Generating: 'wc.documentList.status.generating',
};

/** Text key for each delivery channel code (wc.json). */
const CHANNEL_KEYS: Record<NonNullable<WcDocument['channel']>, string> = {
  Email: 'wc.documentList.channel.email',
  Portal: 'wc.documentList.channel.portal',
  Post: 'wc.documentList.channel.post',
};

/**
 * B9.18 Document status list: issued client documents with template class, status, channel and
 * delivery state, "Durable" where the document is a durable medium, row actions (View, Download,
 * Resend where allowed) and superseded versions collapsed under the current one.
 */
@Component({
  selector: 'wc-document-list',
  imports: [WcStatusChip, WcIcon, WcIconButton, WcSpinner, WcState, MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-document-list' },
  template: `
    @switch (state()) {
      @case ('loading') {
        <wc-spinner [label]="'wc.documentList.loading' | transloco" />
      }
      @case ('error') {
        <wc-state variant="error" [heading]="'wc.documentList.error' | transloco" />
      }
      @default {
        @if (!documents().length) {
          <wc-state variant="empty" [heading]="'wc.documentList.empty' | transloco" />
        } @else {
          <ul class="wc-doc__list">
            @for (d of documents(); track d.id) {
              <li class="wc-doc__row">
                <wc-icon [icon]="icons.file" size="sm" class="wc-doc__icon" />
                <div class="wc-doc__main">
                  <button type="button" class="wc-doc__name" [attr.aria-label]="(d.statusDate ? 'wc.documentList.nameAriaDated' : 'wc.documentList.nameAria') | transloco: { name: d.name, status: (statusKey(d.status) | transloco), date: d.statusDate ? date(d.statusDate) : '' }" (click)="view.emit(d)">{{ d.name }}</button>
                  <span class="wc-doc__meta">
                    {{ d.templateClass }}
                    @if (d.durable) {<span class="wc-doc__tag">{{ 'wc.documentList.durable' | transloco }}</span>}
                    @if (d.amended) {<span class="wc-doc__tag">{{ 'wc.documentList.amended' | transloco }}</span>}
                  </span>
                </div>
                <div class="wc-doc__status">
                  @if (d.status === 'Generating') {
                    <span class="wc-doc__meta"><wc-spinner size="sm" [delay]="0" [hideLabel]="true" [label]="'wc.documentList.preparing' | transloco" />{{ 'wc.documentList.preparingEllipsis' | transloco }}</span>
                  } @else {
                    <wc-status-chip [label]="statusKey(d.status) | transloco" [tone]="tone(d)" />
                  }
                  <span class="wc-doc__meta">
                    @if (d.channel) {<span>{{ channelKey(d.channel) | transloco }}</span>}@if (d.statusDate) { · {{ date(d.statusDate) }} }@if (d.deliveryNote) { · {{ d.deliveryNote }} }
                  </span>
                </div>
                <button wcIconButton size="dense" [icon]="icons.more" [label]="'wc.documentList.actions' | transloco: { name: d.name }" [matMenuTriggerFor]="menu" [matMenuTriggerData]="{ d: d }"></button>
                @if (d.superseded?.length) {
                  <div class="wc-doc__sup">
                    <button type="button" class="wc-doc__sup-toggle" [attr.aria-expanded]="open().has(d.id)" (click)="toggle(d.id)">
                      <wc-icon [icon]="icons.chevron" size="xs" [class.is-open]="open().has(d.id)" />
                      {{ 'wc.documentList.supersededCount' | transloco: { count: d.superseded!.length } }}
                    </button>
                    @if (open().has(d.id)) {
                      <ul class="wc-doc__sup-list">
                        @for (s of d.superseded!; track s.id) {
                          <li>{{ s.name }} · <wc-status-chip [label]="'wc.documentList.status.superseded' | transloco" tone="neutral" />@if (s.statusDate) { · {{ date(s.statusDate) }} }</li>
                        }
                      </ul>
                    }
                  </div>
                }
              </li>
            }
          </ul>
        }
      }
    }
    <mat-menu #menu="matMenu" xPosition="before">
      <ng-template matMenuContent let-d="d">
        <button mat-menu-item (click)="view.emit(d)">{{ 'wc.documentList.view' | transloco }}</button>
        <button mat-menu-item (click)="download.emit(d)">{{ 'wc.documentList.download' | transloco }}</button>
        @if (d.canResend) {
          <button mat-menu-item (click)="resend.emit(d)">{{ 'wc.documentList.resend' | transloco }}</button>
        }
      </ng-template>
    </mat-menu>
  `,
  styles: `
    :host { display: block; }
    .wc-doc__list { margin: 0; padding: 0; list-style: none; }
    .wc-doc__row {
      display: grid; grid-template-columns: 24px minmax(0, 1fr) minmax(0, 220px) 32px; align-items: center;
      gap: 4px 12px; min-height: 56px; padding: 8px 0; border-bottom: 1px solid var(--color-divider);
    }
    .wc-doc__icon { color: var(--color-icon-default); }
    .wc-doc__main { display: flex; flex-direction: column; min-width: 0; }
    .wc-doc__name { padding: 0; border: 0; background: none; color: var(--color-text-link); font: var(--wc-type-body-m-bold); text-align: start; cursor: pointer; }
    .wc-doc__name:hover { text-decoration: underline; text-underline-offset: 2px; }
    .wc-doc__meta { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 6px; font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    .wc-doc__tag { padding: 0 6px; border-radius: var(--wc-radius-inner); background: var(--color-slate-100); color: var(--color-slate-800); font-weight: 600; }
    .wc-doc__status { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; }
    .wc-doc__sup { grid-column: 2 / -1; }
    .wc-doc__sup-toggle { display: inline-flex; align-items: center; gap: 4px; padding: 0; border: 0; background: none; color: var(--color-text-link); font: var(--wc-type-body-s-bold); cursor: pointer; }
    .wc-doc__sup-toggle .is-open { transform: rotate(180deg); }
    .wc-doc__sup-list { margin: 6px 0 0; padding: 0 0 0 20px; font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    .wc-doc__sup-list li { display: flex; align-items: center; gap: 6px; min-height: 28px; }
    @media (max-width: 599.98px) {
      .wc-doc__row { grid-template-columns: 24px minmax(0, 1fr) 32px; }
      .wc-doc__status { grid-column: 2; grid-row: 2; }
    }
  `,
})
export class WcDocumentList {
  readonly documents = input.required<WcDocument[]>();
  readonly state = input<'loading' | 'ready' | 'error'>('ready');
  readonly view = output<WcDocument>();
  readonly download = output<WcDocument>();
  readonly resend = output<WcDocument>();

  protected readonly icons = { file: LucideFileText, more: LucideEllipsis, chevron: LucideChevronDown };
  protected readonly open = signal<Set<string>>(new Set());
  protected readonly count = computed(() => this.documents().length);

  protected statusKey(s: WcDocumentStatus): string {
    return STATUS_KEYS[s];
  }

  protected channelKey(c: NonNullable<WcDocument['channel']>): string {
    return CHANNEL_KEYS[c];
  }

  protected tone(d: WcDocument): WcTone {
    return TONES[d.status];
  }

  protected date(v: Date | string): string {
    return formatDate(v);
  }

  protected toggle(id: string): void {
    this.open.update((s) => {
      const n = new Set(s);
      if (n.has(id)) {
        n.delete(id);
      } else {
        n.add(id);
      }
      return n;
    });
  }
}
