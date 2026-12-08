import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { LiveAnnouncer } from '@angular/cdk/a11y';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, moveItemInArray } from '@angular/cdk/drag-drop';
import { ChangeDetectionStrategy, Component, computed, inject, input, model } from '@angular/core';
import { MatCheckbox } from '@angular/material/checkbox';
import { LucideArrowDown, LucideArrowUp, LucideColumns3, LucideGripVertical } from '@lucide/angular';
import { WcIconButton } from '../actions/icon-button.component';
import { WcIcon } from '../core/icon.component';
import { WcPopover } from '../overlays/popover.directive';
import { WcColumnInfo } from './table.models';
import { WcLabelPipe, isWcTextKey } from '../core/text';

/**
 * B6.6 Column chooser: show, hide and reorder columns (LT-16). Icon tile -> popover with a checkbox
 * per column in display order, drag handles plus Move up / Move down buttons (WCAG 2.5.7), and
 * "Reset to default". Columns that are not hideable (identity, actions) show checked and disabled.
 */
@Component({
  selector: 'wc-column-chooser',
  imports: [WcIconButton, WcIcon, WcPopover, MatCheckbox, CdkDropList, CdkDrag, CdkDragHandle, TranslocoPipe, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button wcIconButton variant="tile" [icon]="icons.columns" [label]="'wc.columnChooser.label' | transloco" [badge]="modified()" [wcPopover]="panel" #pop="wcPopover"></button>
    <ng-template #panel>
      <div class="wc-cc">
        <p class="wc-cc__title">{{ 'wc.columnChooser.title' | transloco }}</p>
        <ul class="wc-cc__list" cdkDropList (cdkDropListDropped)="drop($event)">
          @for (id of order(); track id; let i = $index; let first = $first; let last = $last) {
            @if (byId().get(id); as c) {
              <li class="wc-cc__row" cdkDrag cdkDragLockAxis="y">
                <span class="wc-cc__grip" cdkDragHandle aria-hidden="true"><wc-icon [icon]="icons.grip" size="xs" /></span>
                <mat-checkbox
                  class="wc-cc__check"
                  [checked]="c.hideable === false || visible().includes(id)"
                  [disabled]="c.hideable === false"
                  (change)="toggle(id, $event.checked)"
                >
                  {{ c.header | wcLabel }}
                  @if (c.hideable === false) {<span class="wc-cc__always">{{ 'wc.columnChooser.alwaysShown' | transloco }}</span>}
                </mat-checkbox>
                <span class="wc-cc__move">
                  <button wcIconButton size="dense" [icon]="icons.up" [label]="'wc.columnChooser.moveUp' | transloco: { column: (c.header | wcLabel) }" [disabledReason]="first ? ('wc.columnChooser.alreadyFirst' | transloco) : ''" (click)="move(i, -1)"></button>
                  <button wcIconButton size="dense" [icon]="icons.down" [label]="'wc.columnChooser.moveDown' | transloco: { column: (c.header | wcLabel) }" [disabledReason]="last ? ('wc.columnChooser.alreadyLast' | transloco) : ''" (click)="move(i, 1)"></button>
                </span>
              </li>
            }
          }
        </ul>
        <button type="button" class="wc-cc__reset" (click)="reset()">{{ 'wc.columnChooser.reset' | transloco }}</button>
      </div>
    </ng-template>
  `,
  styles: `
    .wc-cc { width: 280px; max-width: 100%; }
    .wc-cc__title { font: var(--wc-type-body-m-bold); margin-bottom: 4px; }
    .wc-cc__list { max-height: 400px; overflow: auto; margin: 0 -8px; padding: 0; list-style: none; }
    .wc-cc__row { display: flex; align-items: center; gap: 2px; min-height: 40px; padding: 0 4px; border-radius: var(--wc-radius-control); background: var(--color-container); }
    .wc-cc__row.cdk-drag-preview { box-shadow: var(--wc-elevation-2); }
    .wc-cc__row.cdk-drag-placeholder { opacity: 0.4; }
    .wc-cc__grip { display: inline-grid; place-items: center; width: 20px; color: var(--color-slate-500); cursor: grab; }
    .wc-cc__check { flex: 1 1 auto; min-width: 0; }
    .wc-cc__always { margin-inline-start: 6px; font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
    .wc-cc__move { display: inline-flex; }
    .wc-cc__reset { margin-top: 8px; padding: 0; border: 0; background: none; color: var(--color-text-link); font: var(--wc-type-body-m-bold); cursor: pointer; }
  `,
})
export class WcColumnChooser {
  readonly columns = input.required<readonly WcColumnInfo[]>();
  readonly visible = model<string[]>([]);
  readonly order = model<string[]>([]);

  private readonly announcer = inject(LiveAnnouncer);
  private readonly i18n = inject(TranslocoService);
  protected readonly icons = { columns: LucideColumns3, grip: LucideGripVertical, up: LucideArrowUp, down: LucideArrowDown };
  protected readonly byId = computed(() => new Map(this.columns().map((c) => [c.id, c])));
  protected readonly defaultVisible = computed(() =>
    this.columns().filter((c) => !c.defaultHidden).map((c) => c.id),
  );
  protected readonly modified = computed(() => {
    const def = this.columns().map((c) => c.id);
    return this.order().join() !== def.join() || [...this.visible()].sort().join() !== [...this.defaultVisible()].sort().join();
  });

  protected toggle(id: string, on: boolean): void {
    this.visible.set(on ? [...this.visible(), id] : this.visible().filter((x) => x !== id));
  }

  protected move(i: number, delta: -1 | 1): void {
    const next = [...this.order()];
    const j = i + delta;
    if (j < 0 || j >= next.length) {
      return;
    }
    moveItemInArray(next, i, j);
    this.order.set(next);
    const c = this.byId().get(next[j]);
    const header = c && isWcTextKey(c.header) ? this.i18n.translate(c.header) : (c?.header ?? '');
    this.announcer.announce(this.i18n.translate('wc.columnChooser.moved', { column: header, position: j + 1, count: next.length }), 'polite');
  }

  protected drop(e: CdkDragDrop<unknown>): void {
    const next = [...this.order()];
    moveItemInArray(next, e.previousIndex, e.currentIndex);
    this.order.set(next);
  }

  protected reset(): void {
    this.order.set(this.columns().map((c) => c.id));
    this.visible.set(this.defaultVisible());
  }
}
