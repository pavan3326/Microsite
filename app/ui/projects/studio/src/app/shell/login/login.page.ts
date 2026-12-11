import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { TranslocoPipe } from '@jsverse/transloco';
import { WcAuthProvider, WcText } from '@wc/core';
import { WcButton } from '@wc/ui/lib/actions/button.component';
import { WcBanner } from '@wc/ui/lib/feedback/banner.component';
import { WcField } from '@wc/ui/lib/forms/field.component';
import { WcInput } from '@wc/ui/lib/forms/input.directive';
import { DemoAuthProvider } from '../../core/auth/demo-auth.provider';
import { DEMO_AREAS, DEMO_PEOPLE, DemoPerson } from '../../core/auth/demo-directory';
import { DS_DOCUMENT_NAVIGATION, safeReturnUrl } from '../../core/auth/navigation';

/**
 * DS-GLB-00 · Demo sign-in (the house sign-in, wave 8; Deal Studio scaffold 8 Dec 2026). Outside the shell; the landing page when the tab holds no session.
 *
 * Product owner: the engineering team integrating the front end needs to see each role's view before ARX is wired in.
 * Two ways in, on one page with nothing hidden behind a toggle: the 22 personas, grouped as the scope pack groups them,
 * each card saying what that persona does (from the scope pack); and a login form. There is no password: the service's
 * demo sign-in takes a login alone (slice 1a), and a browser-only password protected nothing. The banner says, in
 * so many words, that this is demo sign-in to be replaced by ARX single sign-on — so nobody takes it for security.
 *
 * After sign-in the application starts afresh (a full page load) at the requested page (`?returnUrl=`) or at the
 * person's start page; a page the person may not see answers with the existing "Page not available" page.
 *
 * At ARX integration this page goes: without the demo provider it hands straight to `WcAuthProvider.signIn`.
 */
@Component({
  selector: 'ds-login',
  imports: [TranslocoPipe, ReactiveFormsModule, WcBanner, WcField, WcInput, WcButton],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './login.page.html',
  styleUrl: './login.page.scss',
})
export class LoginPage {
  private readonly route = inject(ActivatedRoute);
  private readonly text = inject(WcText);
  private readonly auth = inject(WcAuthProvider);
  private readonly demo = inject(DemoAuthProvider, { optional: true });
  private readonly openDocument = inject(DS_DOCUMENT_NAVIGATION);

  /** Connected to the real Studio service (only its ten demo people can sign in). */
  protected readonly live = this.demo?.live ?? false;
  protected readonly signedOut = this.route.snapshot.queryParamMap.get('signedOut') === '1';
  protected readonly returnUrl = safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'));
  /** Already signed in (Switch user): who, so the page can say that choosing someone else switches. */
  protected readonly current = computed(() => (this.auth.identity()?.userId ? this.demo?.person() ?? null : null));
  private static readonly CORE_KEYS = new Set(['sel', 'fnl', 'com', 'buh', 'adm']);
  protected readonly corePeople = DEMO_PEOPLE.filter((p) => LoginPage.CORE_KEYS.has(p.key));
  protected readonly moreGroups = DEMO_AREAS
    .map((area) => ({ area, people: DEMO_PEOPLE.filter((p) => p.area === area && !LoginPage.CORE_KEYS.has(p.key)) }))
    .filter((g) => g.people.length > 0);
  protected readonly moreCount = DEMO_PEOPLE.filter((p) => !LoginPage.CORE_KEYS.has(p.key)).length;
  protected readonly groups = DEMO_AREAS.map((area) => ({ area, people: DEMO_PEOPLE.filter((p) => p.area === area) }));
  protected readonly failed = signal<'invalid-credentials' | 'unavailable' | null>(null);
  protected readonly busy = signal(false);

  protected readonly form = new FormGroup({
    username: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });

  constructor() {
    // An identity provider without this page (ARX): sign-in happens there.
    if (!this.demo) void this.auth.signIn({ returnUrl: this.returnUrl ?? undefined });
  }

  protected t(key: string, params?: Record<string, unknown>): string {
    return this.text.get(`nav.shell.login.${key}`, params);
  }

  protected initials(p: DemoPerson): string {
    const parts = p.name.split(' ');
    return `${parts[0]?.[0] ?? ''}${parts.length > 1 ? parts[parts.length - 1][0] : ''}`;
  }


  protected async chooseCard(p: DemoPerson): Promise<void> {
    if (this.busy() || !this.demo) return;
    this.busy.set(true);
    const result = await this.demo.signInAs(p.key);
    if (result.ok) {
      this.enter();
      return;
    }
    this.busy.set(false);
    this.failed.set(result.reason);
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { username } = this.form.getRawValue();
    this.busy.set(true);
    const result = await this.auth.signIn({ username, returnUrl: this.returnUrl ?? undefined });
    if (result.ok) {
      this.failed.set(null);
      this.enter();
      return;
    }
    // The login stays as typed.
    this.busy.set(false);
    this.failed.set(result.reason);
  }

  protected goHome(): void {
    this.openDocument('/');
  }

  private enter(): void {
    this.busy.set(true);
    this.openDocument(this.returnUrl ?? '/');
  }
}
