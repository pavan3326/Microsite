import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { WcEntitlementService, WcFieldMode, personasFromCapabilities, resolveFieldMode } from '@wc/core';
import { WcStatusChip } from '@wc/ui/lib/data/status-chip.component';
import { WcTone } from '@wc/ui/lib/core/types';
import { WcPageHeader } from '@wc/ui/lib/shell';
import { consoleName, screenById, taskOn } from '../../core/consoles';
import { DS_FIELD_POLICIES } from '../../policy/field-policies.generated';

/** How a field stands for the person: a plain mode, or edit only on their own lines / lines waiting on them. */
type FieldStanding = 'edit' | 'editOwn' | 'editHeld' | 'read';

const MODE_TONE: Record<string, WcTone> = { work: 'info', review: 'pending', read: 'neutral' };
const FIELD_TONE: Record<FieldStanding, WcTone> = { edit: 'info', editOwn: 'info', editHeld: 'pending', read: 'neutral' };

/**
 * DS-<AREA>-nn until each screen is built: the screen's name, what the signed-in persona comes here to do (one line,
 * from the scope pack's screen policy) and how they stand on it (work, review or read). Where the screen already has
 * field policy (the bid screens), the fields they will see, grouped by section, with what they may do to each.
 * Hidden fields are not rendered at all.
 */
@Component({
  selector: 'ds-screen-placeholder',
  imports: [WcPageHeader, WcStatusChip, TranslocoPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <wc-page-header [title]="screen()?.title ?? ''" [description]="consoleLabel()" />
    @if (task(); as t) {
      <section class="ds-screen" [attr.data-testid]="screenId() + '__placeholder'">
        <div class="ds-screen__you">
          <wc-status-chip [label]="'screens.mode.' + t.mode | transloco" [tone]="modeTone(t.mode)" [attr.data-testid]="screenId() + '__mode'" />
          <h2 class="ds-screen__purpose" [attr.data-testid]="screenId() + '__purpose'">{{ t.purpose }}</h2>
        </div>
        <p class="ds-screen__state">{{ 'screens.notBuilt' | transloco }}</p>

        @if (sections().length) {
          <h3 class="ds-screen__h3">{{ 'screens.fieldsHeading' | transloco }}</h3>
          <div class="ds-screen__sections">
            @for (s of sections(); track s.name) {
              <section class="ds-screen__section" [attr.aria-label]="s.name">
                <h4 class="ds-screen__h4">{{ s.name }}</h4>
                <ul class="ds-screen__fields">
                  @for (f of s.fields; track f.field) {
                    <li class="ds-screen__field" [attr.data-testid]="screenId() + '__field-' + f.field" [attr.data-field-mode]="f.standing">
                      <span class="ds-screen__label">{{ f.label }}</span>
                      <wc-status-chip [label]="'screens.field.' + f.standing | transloco" [tone]="fieldTone(f.standing)" [plain]="f.standing === 'read'" />
                    </li>
                  }
                </ul>
              </section>
            }
          </div>
        }
      </section>
    }
  `,
  styles: `
    .ds-screen { display: grid; gap: var(--wc-space-4); max-width: 960px; }
    .ds-screen__you {
      display: grid; gap: var(--wc-space-2); justify-items: start;
      padding: var(--wc-space-5); border-radius: var(--wc-radius-card); background: var(--color-container);
      box-shadow: inset 0 0 0 1px var(--color-divider);
    }
    .ds-screen__purpose { margin: 0; font: var(--wc-type-sh1); color: var(--color-heading); text-wrap: balance; overflow-wrap: anywhere; }
    .ds-screen__state { margin: 0; font: var(--wc-type-body-m); color: var(--color-body-m); }
    .ds-screen__h3 { margin: var(--wc-space-2) 0 0; font: var(--wc-type-sh2); color: var(--color-heading); }
    .ds-screen__sections { display: grid; gap: var(--wc-space-4); grid-template-columns: repeat(auto-fill, minmax(min(100%, 360px), 1fr)); }
    .ds-screen__section { padding: var(--wc-space-4); border-radius: var(--wc-radius-card); background: var(--color-container); box-shadow: inset 0 0 0 1px var(--color-divider); min-width: 0; }
    .ds-screen__h4 { margin: 0 0 var(--wc-space-2); font: var(--wc-type-body-m-bold); color: var(--color-subheading); }
    .ds-screen__fields { list-style: none; margin: 0; padding: 0; display: grid; gap: var(--wc-space-2); }
    /* Label and chip on one row: the label wraps, the chip keeps its own column on the right. */
    .ds-screen__field { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: var(--wc-space-3); min-width: 0; }
    .ds-screen__label { min-width: 0; overflow-wrap: anywhere; font: var(--wc-type-body-m); color: var(--color-body-l); }
  `,
})
export class ScreenPlaceholderPage {
  private readonly route = inject(ActivatedRoute);
  private readonly entitlement = inject(WcEntitlementService);
  private readonly data = toSignal(this.route.data, { initialValue: this.route.snapshot.data });

  protected readonly screenId = computed(() => String(this.data()['screenId'] ?? ''));
  protected readonly screen = computed(() => screenById(this.screenId()));
  protected readonly consoleLabel = computed(() => consoleName(String(this.data()['console'] ?? '')));
  private readonly personas = computed(() => personasFromCapabilities(this.entitlement.granted()));
  protected readonly task = computed(() => {
    const s = this.screen();
    return s ? taskOn(s, this.personas()) : null;
  });

  /** The field policy, resolved twice (as owner and holder, and as neither) to say when an edit applies. */
  protected readonly sections = computed(() => {
    const policy = DS_FIELD_POLICIES[this.screenId()];
    if (!policy) return [];
    const personas = this.personas();
    const out: { name: string; fields: { field: string; label: string; standing: FieldStanding }[] }[] = [];
    for (const f of policy.fields) {
      const plain = resolveFieldMode(policy, f.field, { personas });
      const asOwner = resolveFieldMode(policy, f.field, { personas, isOwner: true });
      const asHolder = resolveFieldMode(policy, f.field, { personas, isHolder: true });
      const standing = standingOf(plain, asOwner, asHolder);
      if (!standing) continue;
      let section = out.find((s) => s.name === f.section);
      if (!section) out.push((section = { name: f.section, fields: [] }));
      // One policy row can name several API keys ("Days" is costDays and costNote): list the row once.
      if (section.fields.some((x) => x.label === f.label)) continue;
      section.fields.push({ field: f.field, label: f.label, standing });
    }
    return out;
  });

  protected modeTone(mode: string): WcTone {
    return MODE_TONE[mode] ?? 'neutral';
  }

  protected fieldTone(standing: FieldStanding): WcTone {
    return FIELD_TONE[standing];
  }
}

function standingOf(plain: WcFieldMode, asOwner: WcFieldMode, asHolder: WcFieldMode): FieldStanding | null {
  if (plain === 'edit') return 'edit';
  if (asOwner === 'edit') return 'editOwn';
  if (asHolder === 'edit') return 'editHeld';
  if (plain === 'read') return 'read';
  return null;
}
