import { WcLabelPipe } from '../core/text';
import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatTooltip } from '@angular/material/tooltip';
import { WcIcon } from '../core/icon.component';
import { WcIconRef } from '../core/types';

export interface WcSegment {
  value: string;
  label: string;
  icon?: WcIconRef;
  /** Non-empty = disabled, with this reason in a tooltip. */
  disabledReason?: string;
}

/**
 * B3.3 Button group (segmented): one choice between 2-4 peer modes (List | Board, Chart | Table).
 * mat-button-toggle-group themed by mat.button-toggle-overrides: joined segments, 1 px Aurum 700
 * border, selected Aurum 700 fill with white text.
 */
@Component({
  selector: 'wc-button-group',
  imports: [MatButtonToggleGroup, MatButtonToggle, WcIcon, MatTooltip, WcLabelPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-button-group' },
  template: `
    <mat-button-toggle-group
      [name]="name()"
      [attr.aria-label]="label()"
      [hideSingleSelectionIndicator]="true"
      [value]="value()"
      (change)="value.set($event.value)"
    >
      @for (o of options(); track o.value) {
        <mat-button-toggle
          [value]="o.value"
          [disabled]="!!o.disabledReason"
          [disabledInteractive]="true"
          [matTooltip]="o.disabledReason ?? ''"
        >
          <span class="wc-button-group__seg">
            @if (o.icon) {
              <wc-icon [icon]="o.icon" size="xs" />
            }
            {{ o.label | wcLabel }}
          </span>
        </mat-button-toggle>
      }
    </mat-button-toggle-group>
  `,
  styles: `
    :host {
      display: inline-flex;
      max-width: 100%;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .wc-button-group__seg {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding-inline: 4px;
    }
  `,
})
export class WcButtonGroup {
  readonly options = input.required<WcSegment[]>();
  readonly label = input.required<string>();
  readonly name = input<string>('wc-button-group');
  readonly value = model<string>('');
}
