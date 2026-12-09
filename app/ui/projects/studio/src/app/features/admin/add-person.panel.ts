import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { AdminApi, newIdempotencyKey } from '@wc/api/lib/domains/admin/admin.api';
import type { AccessOptions, Person } from '@wc/api/lib/domains/admin/admin.models';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import type { WcOption } from '@wc/ui/lib/core/types';
import { WcBanner } from '@wc/ui/lib/feedback';
import { WcField, WcInput, WcSelect } from '@wc/ui/lib/forms';
import { WC_SIDE_PANEL_DATA, WcSidePanelRef, WcSidePanelShell } from '@wc/ui/lib/overlays';
import { firstValueFrom } from 'rxjs';
import { problemText } from './admin.shared';

export interface AddPersonPanelData {
  readonly options: AccessOptions | null;
}

/**
 * Add someone (DS-ADM-01, side panel): name, job title, email and region. They start with no roles; the next step is
 * to ask for one, which someone else approves. One Idempotency-Key per panel, so a double press adds once.
 */
@Component({
  selector: 'ds-adm-add-person',
  imports: [WcSidePanelShell, WcButton, WcBanner, WcField, WcInput, WcSelect, FormsModule, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-side-panel [title]="'admin.add.title' | transloco">
      <div class="ds-ap">
        @if (error()) {
          <wc-banner tone="error" scope="form" [title]="'admin.failed' | transloco" [body]="error()" [announce]="true" data-testid="DS-ADM-01__add-error" />
        }
        <p class="ds-ap__muted">{{ 'admin.add.intro' | transloco }}</p>
        <wc-field [label]="'admin.person.name' | transloco" [required]="true" [maxLength]="200">
          <input wcInput type="text" autocomplete="off" maxlength="200" [ngModel]="name()" (ngModelChange)="name.set($event)" data-testid="DS-ADM-01__add-name" />
        </wc-field>
        <wc-field [label]="'admin.person.jobTitle' | transloco" [maxLength]="200">
          <input wcInput type="text" autocomplete="off" maxlength="200" [ngModel]="jobTitle()" (ngModelChange)="jobTitle.set($event)" data-testid="DS-ADM-01__add-title" />
        </wc-field>
        <wc-field [label]="'admin.person.email' | transloco" [maxLength]="200" [hint]="'admin.add.emailHint' | transloco">
          <input wcInput type="email" autocomplete="off" maxlength="200" [ngModel]="email()" (ngModelChange)="email.set($event)" data-testid="DS-ADM-01__add-email" />
        </wc-field>
        @if (regions().length) {
          <wc-field [label]="'admin.person.region' | transloco">
            <wc-select [options]="regions()" [value]="region()" (valueChange)="region.set($event)" data-testid="DS-ADM-01__add-region" />
          </wc-field>
        }
      </div>
      <div wcPanelFooter>
        <button wcButton variant="ghost" type="button" (click)="ref.close()">{{ 'common.cancel' | transloco }}</button>
        <button wcButton variant="primary" type="button" [loading]="busy()" [disabledReason]="reason()" (click)="save()" data-testid="DS-ADM-01__add-save">
          {{ 'admin.add.save' | transloco }}
        </button>
      </div>
    </wc-side-panel>
  `,
  styles: `
    .ds-ap { display: grid; gap: var(--wc-space-4); }
    .ds-ap__muted { margin: 0; font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
  `,
})
export class AddPersonPanel {
  protected readonly data = inject<AddPersonPanelData>(WC_SIDE_PANEL_DATA);
  protected readonly ref = inject<WcSidePanelRef<Person>>(WcSidePanelRef);
  private readonly api = inject(AdminApi);
  private readonly i18n = inject(TranslocoService);
  private readonly key = newIdempotencyKey();

  protected readonly name = signal('');
  protected readonly jobTitle = signal('');
  protected readonly email = signal('');
  protected readonly region = signal<string | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly regions = computed<WcOption<string>[]>(() => (this.data.options?.scopes.regions ?? []).map((r) => ({ value: r.code, label: r.name })));
  protected readonly reason = computed(() => (this.name().trim() ? '' : this.i18n.translate('admin.person.edit.fillName')));

  protected async save(): Promise<void> {
    if (this.busy() || this.reason()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const body = {
        name: this.name().trim(),
        ...(this.jobTitle().trim() ? { jobTitle: this.jobTitle().trim() } : {}),
        ...(this.email().trim() ? { email: this.email().trim() } : {}),
        ...(this.region() ? { region: this.region()! } : {}),
      };
      this.ref.forceClose(await firstValueFrom(this.api.addPerson(body, this.key)));
    } catch (e) {
      this.error.set(problemText(e, this.i18n.translate('admin.failed')));
    } finally {
      this.busy.set(false);
    }
  }
}
