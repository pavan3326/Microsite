import {
  Directive,
  ElementRef,
  Renderer2,
  TemplateRef,
  ViewContainerRef,
  effect,
  inject,
  input,
} from '@angular/core';
import { WcCapabilityCode } from './capabilities';
import { WcEntitlementService } from './entitlement.service';

export interface WcCanElseContext {
  /** The denial reason. */
  $implicit: string;
}

/**
 * Structural directive: renders its template only when the active role holds the capability.
 * Role-denied content is hidden, never disabled (catalogue §0.5).
 *
 *   <button *wcCan="'create.lead'">New lead</button>
 *   <button *wcCan="'records.edit'; else readOnlyNote">Edit</button>
 *   <ng-template #readOnlyNote let-reason>{{ reason }}</ng-template>
 *
 * The else branch is for the single case §0.5 allows: where hiding the page's primary action would
 * strand the user, a one-line note replaces it.
 */
@Directive({ selector: '[wcCan]' })
export class WcCanDirective {
  private readonly entitlement = inject(WcEntitlementService);
  private readonly templateRef = inject(TemplateRef<unknown>);
  private readonly vcr = inject(ViewContainerRef);

  readonly wcCan = input.required<WcCapabilityCode | readonly WcCapabilityCode[]>();
  readonly wcCanElse = input<TemplateRef<WcCanElseContext> | null>(null);

  private rendered: 'then' | 'else' | null = null;

  constructor() {
    effect(() => {
      const wanted = this.wcCan();
      const list: readonly WcCapabilityCode[] = typeof wanted === 'string' ? [wanted] : wanted;
      const allowed = this.entitlement.canAll(list);
      const elseTpl = this.wcCanElse();
      if (allowed && this.rendered !== 'then') {
        this.vcr.clear();
        this.vcr.createEmbeddedView(this.templateRef);
        this.rendered = 'then';
      } else if (!allowed) {
        if (elseTpl) {
          const reason = this.entitlement.check(list.find((c) => !this.entitlement.can(c)) ?? list[0]).reason ?? '';
          this.vcr.clear();
          this.vcr.createEmbeddedView(elseTpl, { $implicit: reason });
          this.rendered = 'else';
        } else if (this.rendered !== null) {
          this.vcr.clear();
          this.rendered = null;
        }
      }
    });
  }
}

/**
 * Attribute directive for the rarer case where the design keeps a role-limited control visible but
 * inert (for example a menu item that explains itself). Sets `aria-disabled` and a `title` reason,
 * leaving the element focusable so the reason can be read (03 B8.6).
 */
@Directive({ selector: '[wcCanDisable]' })
export class WcCanDisableDirective {
  private readonly entitlement = inject(WcEntitlementService);
  private readonly el = inject(ElementRef<HTMLElement>);
  private readonly renderer = inject(Renderer2);

  readonly wcCanDisable = input.required<WcCapabilityCode>();

  constructor() {
    effect(() => {
      const check = this.entitlement.check(this.wcCanDisable());
      const host = this.el.nativeElement;
      if (check.allowed) {
        this.renderer.removeAttribute(host, 'aria-disabled');
        this.renderer.removeAttribute(host, 'title');
      } else {
        this.renderer.setAttribute(host, 'aria-disabled', 'true');
        this.renderer.setAttribute(host, 'title', check.reason ?? '');
      }
    });
  }
}
