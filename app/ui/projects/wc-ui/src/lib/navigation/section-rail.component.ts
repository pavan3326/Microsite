import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, inject, input, output, viewChild } from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { MatTooltip } from '@angular/material/tooltip';
import { RouterLink } from '@angular/router';
import { LucideChevronDown, LucideLock } from '@lucide/angular';
import { WcBreakpoints } from '../core/breakpoints';
import { WcIcon } from '../core/icon.component';
import { WcPopover } from '../overlays/popover.directive';

export interface WcSection {
  id: string;
  label: string;
  route?: string;
  /** Lifecycle group: Discover · Plan · Advise · Serve · Records. Omit for the ungrouped first item. */
  group?: string;
  count?: number;
  /** "Unlocks when…" - the section is shown disabled with the reason, never hidden. */
  lockedReason?: string;
  internalOnly?: boolean;
}

/**
 * B2.3 Section rail: the client record's secondary navigation grouped by lifecycle phase.
 * Current item Aurum 200 / Aurum 900 700; hover Aurum 100; locked items are buttons with a lock,
 * the reason in a tooltip and on activation (`lockedSelect` opens the locked notice). Below 1024 px
 * it renders as a sticky "Sections" selector with the current section, badges and locks (RS-08).
 */
@Component({
  selector: 'wc-section-rail',
  imports: [WcIcon, RouterLink, MatTooltip, WcPopover, NgTemplateOutlet, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-section-rail', '[class.wc-section-rail--compact]': 'compact()' },
  template: `
    <ng-template #list>
      <nav [attr.aria-label]="label() || ('wc.sectionRail.label' | transloco)" class="wc-sr__nav">
        @for (g of groups(); track g.name) {
          <div class="wc-sr__group">
            @if (g.name) {
              <h2 class="wc-sr__group-label">{{ g.name | wcLabel }}</h2>
            }
            <ul class="wc-sr__list">
              @for (s of g.items; track s.id) {
                <li>
                  @if (s.lockedReason) {
                    <button
                      type="button"
                      class="wc-sr__item is-locked"
                      aria-disabled="true"
                      [attr.aria-label]="'wc.sectionRail.lockedAria' | transloco: { label: s.label, reason: s.lockedReason }"
                      [matTooltip]="s.lockedReason"
                      (click)="lockedSelect.emit(s); closeSheet()"
                    >
                      <span class="wc-sr__label">{{ s.label | wcLabel }}</span>
                      <wc-icon [icon]="lockIcon" size="xs" />
                    </button>
                  } @else if (s.route) {
                    <a
                      class="wc-sr__item"
                      [class.is-current]="s.id === current()"
                      [routerLink]="s.route"
                      [attr.aria-current]="s.id === current() ? 'page' : null"
                      (click)="sectionSelect.emit(s); closeSheet()"
                    >
                      <ng-container *ngTemplateOutlet="inner; context: { $implicit: s }" />
                    </a>
                  } @else {
                    <button
                      type="button"
                      class="wc-sr__item"
                      [class.is-current]="s.id === current()"
                      [attr.aria-current]="s.id === current() ? 'page' : null"
                      (click)="sectionSelect.emit(s); closeSheet()"
                    >
                      <ng-container *ngTemplateOutlet="inner; context: { $implicit: s }" />
                    </button>
                  }
                </li>
              }
            </ul>
          </div>
        }
      </nav>
    </ng-template>
    <ng-template #inner let-s>
      <span class="wc-sr__label">{{ s.label | wcLabel }}</span>
      @if (s.count) {
        <span class="wc-sr__count" [attr.aria-label]="'wc.sectionRail.count' | transloco: { count: s.count }">{{ s.count }}</span>
      }
    </ng-template>

    @if (compact()) {
      <button type="button" class="wc-sr__selector" [wcPopover]="list" [label]="'wc.sectionRail.sections' | transloco">
        <span class="wc-sr__selector-label">{{ 'wc.sectionRail.section' | transloco }}</span>
        <span class="wc-sr__selector-value">{{ currentSection()?.label ?? ('wc.sectionRail.choose' | transloco) }}</span>
        @if (currentSection()?.count) {
          <span class="wc-sr__count">{{ currentSection()!.count }}</span>
        }
        <wc-icon [icon]="chevron" size="xs" />
      </button>
    } @else {
      <ng-container *ngTemplateOutlet="list" />
    }
  `,
  styleUrl: './section-rail.component.scss',
})
export class WcSectionRail {
  readonly sections = input.required<WcSection[]>();
  readonly current = input<string>('');
  /** The rail's accessible name; defaults to the library's "Client record sections". */
  readonly label = input<string>('');
  readonly forceCompact = input<boolean>(false);
  readonly sectionSelect = output<WcSection>();
  readonly lockedSelect = output<WcSection>();

  private readonly bp = inject(WcBreakpoints);
  private readonly sheet = viewChild(WcPopover);
  protected readonly compact = computed(() => this.forceCompact() || this.bp.belowMd());
  protected readonly lockIcon = LucideLock;
  protected readonly chevron = LucideChevronDown;

  protected readonly visible = computed(() => this.sections());
  protected readonly currentSection = computed(() => this.visible().find((s) => s.id === this.current()));
  protected readonly groups = computed(() => {
    const out: { name: string; items: WcSection[] }[] = [];
    for (const s of this.visible()) {
      const name = s.group ?? '';
      const last = out[out.length - 1];
      if (last && last.name === name) {
        last.items.push(s);
      } else {
        out.push({ name, items: [s] });
      }
    }
    return out;
  });

  protected closeSheet(): void {
    this.sheet()?.close(false);
  }
}
