import { Injectable, Signal, computed, inject } from '@angular/core';
import { WcSessionService } from '../session/session.service';
import { WC_APP_CAPABILITIES, WcCapabilityCode } from './capabilities';

export interface WcEntitlementCheck {
  readonly allowed: boolean;
  /** Why not, in the portal's voice. Only used where a hidden control would strand the user. */
  readonly reason: string | null;
}

/** Plain-language reasons, used by the no-access page and by `*wcCan; else` templates. */
const DENIAL_REASONS: Partial<Record<WcCapabilityCode, string>> = {
  'area.newBusiness': 'New business is available to advisers.',
  'adviceWork.supervision': 'Supervision is available to supervisors.',
  'adviceWork.reassessmentCases': 'Reassessment cases are available to advisers and supervisors.',
  'myPractice.remuneration': 'Remuneration statements are available to advisers.',
  'assistant.use': 'The assistant is not available in your role.',
  'records.edit': 'You are viewing this record read only.',
};

@Injectable({ providedIn: 'root' })
export class WcEntitlementService {
  private readonly session = inject(WcSessionService);

  /** The capability codes this application declares (`provideWcCapabilities`); others are ignored. */
  private readonly declared = new Set(inject(WC_APP_CAPABILITIES));

  /** Current role's capabilities, limited to the application's declared list, as a signal-backed set. */
  readonly granted = computed(() => new Set([...this.session.capabilities()].filter((c) => this.declared.has(c))));

  can(capability: WcCapabilityCode): boolean {
    return this.granted().has(capability);
  }

  /** A signal for templates and computed state. */
  canSignal(capability: WcCapabilityCode): Signal<boolean> {
    return computed(() => this.granted().has(capability));
  }

  canAll(capabilities: readonly WcCapabilityCode[]): boolean {
    const granted = this.granted();
    return capabilities.every((c) => granted.has(c));
  }

  check(capability: WcCapabilityCode): WcEntitlementCheck {
    const allowed = this.can(capability);
    return {
      allowed,
      reason: allowed ? null : (DENIAL_REASONS[capability] ?? 'This is not available in your role.'),
    };
  }
}
