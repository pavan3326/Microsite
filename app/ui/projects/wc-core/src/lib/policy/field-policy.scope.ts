import { Directive, Injectable, Provider, computed, inject, input, signal } from '@angular/core';
import { WcEntitlementService } from '../entitlement/entitlement.service';
import {
  WcFieldAccessMap,
  WcFieldContext,
  WcFieldMode,
  WcPolicyControl,
  WcScreenFieldPolicy,
  applyFieldModes,
  modesFromAccess,
  personasFromCapabilities,
  resolveFieldModes,
} from './field-policy';

/**
 * The field policy of one screen, for the signed-in person. Provided by the screen (`provideWcFieldPolicy`), read by
 * the `wcFieldPolicy` directive, by form set-up (`applyTo`) and by a table's column set (`visible`). The persona codes
 * come from the session's `persona.*` capabilities; the screen sets only how the person stands to the record in hand
 * (`setRecord`). No component checks a persona itself.
 */
@Injectable()
export class WcFieldPolicyScope {
  private readonly entitlement = inject(WcEntitlementService);

  readonly policy = signal<WcScreenFieldPolicy | null>(null);
  private readonly record = signal<Pick<WcFieldContext, 'isOwner' | 'isHolder'>>({});
  private readonly access = signal<WcFieldAccessMap | null>(null);

  readonly personas = computed(() => personasFromCapabilities(this.entitlement.granted()));
  readonly context = computed<WcFieldContext>(() => ({ personas: this.personas(), ...this.record() }));
  readonly modes = computed<Record<string, WcFieldMode>>(() => {
    const p = this.policy();
    if (!p) return {};
    const access = this.access();
    return access ? modesFromAccess(p, access) : resolveFieldModes(p, this.context());
  });

  /** How the person stands to the record on screen (a bid line: its owner, the reviewer it waits on). */
  setRecord(record: Pick<WcFieldContext, 'isOwner' | 'isHolder'>): void {
    this.record.set({ ...record });
  }

  /**
   * The record's `access` map from the API, resolved by the server for this person on this record. While set, it
   * decides every mode; `setRecord` and the policy's rules are not consulted. Pass null when the record closes.
   */
  setAccess(access: WcFieldAccessMap | null): void {
    this.access.set(access ? { ...access } : null);
  }

  mode(field: string): WcFieldMode {
    return this.modes()[field] ?? 'hidden';
  }

  visible(field: string): boolean {
    return this.mode(field) !== 'hidden';
  }

  /** Enable the editable fields' controls and disable the rest. */
  applyTo(controlOf: (field: string) => WcPolicyControl | null | undefined): void {
    applyFieldModes(this.modes(), controlOf);
  }
}

/** A screen's providers: its policy, resolved for whoever is signed in. */
export function provideWcFieldPolicy(policy: WcScreenFieldPolicy): Provider[] {
  return [
    {
      provide: WcFieldPolicyScope,
      useFactory: () => {
        const scope = new WcFieldPolicyScope();
        scope.policy.set(policy);
        return scope;
      },
    },
  ];
}

/**
 * Marks an element as one policy field: hidden when the person may not see it, `aria-readonly` and
 * `data-field-mode="read"` when they may only read it. Put it on the field wrapper or the input.
 *
 *   <wc-field wcFieldPolicy="answer" ...><textarea formControlName="answer"></textarea></wc-field>
 */
@Directive({
  selector: '[wcFieldPolicy]',
  host: {
    '[attr.hidden]': "mode() === 'hidden' ? '' : null",
    '[attr.data-field-mode]': 'mode()',
    '[attr.aria-readonly]': "mode() === 'read' ? 'true' : null",
  },
})
export class WcFieldPolicyDirective {
  private readonly scope = inject(WcFieldPolicyScope);
  readonly wcFieldPolicy = input.required<string>();
  protected readonly mode = computed(() => this.scope.mode(this.wcFieldPolicy()));
}
