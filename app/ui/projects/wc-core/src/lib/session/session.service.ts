import { Injectable, computed, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { WcRole, WcSessionState } from './session.models';

/**
 * The signed-in user, their roles and the active role, as signals.
 *
 * The service holds state only; it never calls HTTP. The application loads the session through the
 * `SessionApi` (@wc/api) at start-up and on a role switch, then calls `set()`. This keeps @wc/core
 * free of any dependency on @wc/api (Engineering Guide §1).
 */
@Injectable({ providedIn: 'root' })
export class WcSessionService {
  private readonly state = signal<WcSessionState | null>(null);
  private readonly roleChangedSubject = new Subject<WcRole>();

  readonly session = this.state.asReadonly();
  readonly loaded = computed(() => this.state() !== null);
  readonly user = computed(() => this.state()?.user ?? null);
  readonly roles = computed(() => this.state()?.roles ?? []);
  readonly activeRole = computed<WcRole | null>(() => this.state()?.activeRole ?? null);
  readonly capabilities = computed(() => new Set(this.state()?.capabilities ?? []));
  readonly businessDate = computed(() => this.state()?.businessDate ?? null);
  readonly valuationAsAt = computed(() => this.state()?.valuationAsAt ?? null);
  readonly adviserScope = computed(() => this.state()?.adviserScope ?? []);
  /** id → name, from the session's people directory (never from seed data). */
  readonly directory = computed(() => new Map((this.state()?.directory ?? []).map((p) => [p.id, p.name])));
  /** More than one role: the user menu offers "Switch role" (PP-GLB-07). */
  readonly canSwitchRole = computed(() => this.roles().length > 1);

  /** Emits after a role switch has been applied. */
  readonly roleChanged$ = this.roleChangedSubject.asObservable();

  set(state: WcSessionState): void {
    const previous = this.state()?.activeRole;
    this.state.set(state);
    if (previous && previous !== state.activeRole) {
      this.roleChangedSubject.next(state.activeRole);
    }
  }

  clear(): void {
    this.state.set(null);
  }

  /** The person's name from the session directory; the id itself when the directory does not hold them. */
  personName(id: string): string {
    return this.directory().get(id) ?? id;
  }

  hasRole(role: WcRole): boolean {
    return this.roles().includes(role);
  }
}
