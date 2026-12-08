import { WcLabelPipe } from '../core/text';
import { TranslocoPipe } from '@jsverse/transloco';
import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { MatDivider } from '@angular/material/divider';
import { MatMenu, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { LucideCheck, LucideChevronDown } from '@lucide/angular';
import { WcIcon } from '../core/icon.component';
import { WcView } from './table.models';

/**
 * B6.4 Saved views (LT-17): "View: All accounts ▾" -> System views · My views (the active one
 * checked) · Save changes / Save as new view… (when modified) · Manage views…
 * A modified view says so in the trigger name.
 */
@Component({
  selector: 'wc-saved-views',
  imports: [MatMenu, MatMenuItem, MatMenuTrigger, MatDivider, WcIcon, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" class="wc-views__trigger" [matMenuTriggerFor]="menu">
      <span class="wc-views__label">{{ 'wc.savedViews.view' | transloco }} <strong>{{ activeName() | wcLabel }}</strong>@if (modified()) {<span class="wc-views__mod"> {{ 'wc.savedViews.modified' | transloco }}</span>}</span>
      <wc-icon [icon]="icons.chevron" size="xs" />
    </button>
    <mat-menu #menu="matMenu">
      <p class="wc-views__group">{{ 'wc.savedViews.system' | transloco }}</p>
      @for (v of systemViews(); track v.id) {
        <button mat-menu-item role="menuitemradio" [attr.aria-checked]="v.id === active()" (click)="active.set(v.id)">
          <span class="wc-views__item">{{ v.name | wcLabel }} @if (v.id === active()) {<wc-icon [icon]="icons.check" size="xs" />}</span>
        </button>
      }
      @if (myViews().length) {
        <p class="wc-views__group">{{ 'wc.savedViews.mine' | transloco }}</p>
        @for (v of myViews(); track v.id) {
          <button mat-menu-item role="menuitemradio" [attr.aria-checked]="v.id === active()" (click)="active.set(v.id)">
            <span class="wc-views__item">{{ v.name | wcLabel }} @if (v.id === active()) {<wc-icon [icon]="icons.check" size="xs" />}</span>
          </button>
        }
      }
      <mat-divider />
      @if (modified() && !activeIsSystem()) {
        <button mat-menu-item (click)="save.emit()">{{ 'wc.savedViews.save' | transloco }}</button>
      }
      <button mat-menu-item [disabled]="atLimit()" (click)="saveAs.emit()">
        {{ atLimit() ? ('wc.savedViews.limit' | transloco: { limit: limit() }) : ('wc.savedViews.saveAs' | transloco) }}
      </button>
      <button mat-menu-item (click)="manage.emit()">{{ 'wc.savedViews.manage' | transloco }}</button>
    </mat-menu>
  `,
  styles: `
    .wc-views__trigger {
      display: inline-flex; align-items: center; gap: 6px; max-width: 280px; min-height: max(38px, var(--wc-target-min));
      padding: 7px 14px; border: 1px solid var(--color-btn-active); border-radius: var(--wc-radius-control);
      background: transparent; color: var(--wc-color-action-text); font: var(--wc-type-body-m); cursor: pointer;
    }
    .wc-views__trigger:hover { background: var(--color-aurum-50); }
    .wc-views__label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .wc-views__mod { font-weight: 400; }
    .wc-views__group { margin: 0; padding: 8px 16px 2px; font: var(--wc-type-body-s-bold); color: var(--wc-color-text-secondary); }
    .wc-views__item { display: inline-flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; }
  `,
})
export class WcSavedViews {
  readonly listId = input.required<string>();
  readonly views = input<WcView[]>([]);
  readonly active = model<string>('');
  readonly modified = input<boolean>(false);
  readonly limit = input<number>(20);
  readonly save = output<void>();
  readonly saveAs = output<void>();
  readonly manage = output<void>();

  protected readonly icons = { chevron: LucideChevronDown, check: LucideCheck };
  protected readonly systemViews = computed(() => this.views().filter((v) => v.system));
  protected readonly myViews = computed(() => this.views().filter((v) => !v.system));
  protected readonly activeName = computed(() => this.views().find((v) => v.id === this.active())?.name ?? 'wc.savedViews.default');
  protected readonly atLimit = computed(() => this.myViews().length >= this.limit());
  protected readonly activeIsSystem = computed(() => !!this.views().find((v) => v.id === this.active())?.system);
}
