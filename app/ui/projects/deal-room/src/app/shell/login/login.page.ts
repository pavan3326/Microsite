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
import { DEMO_AREAS, DEMO_PASSWORD, DEMO_PEOPLE, DemoPerson } from '../../core/auth/demo-directory';
import { DS_DOCUMENT_NAVIGATION, safeReturnUrl } from '../../core/auth/navigation';

/**
 * DR-GLB-00 · Demo sign-in (the house sign-in, wave 8; deal room scaffold 8 Dec 2026). Outside the shell; the landing page when the tab holds no session.
 *
 * Product owner: the engineering team integrating the front end needs to see each role's view before ARX is wired in.
 * Two ways in, on one page with nothing hidden behind a toggle: the four buying-team guests of the one demo room,
 * each card saying what that guest does (from the scope pack); and a username form with the one shared demo password printed beside it. The banner says, in
 * so many words, that this is demo sign-in to be replaced by ARX single sign-on — so nobody takes it for security.
 *
 * After sign-in the application starts afresh (a full page load) at the requested page (`?returnUrl=`) or at the
 * person's start page; a page the person may not see answers with the existing "Page not available" page.
 *
 * At ARX integration this page goes: without the demo provider it hands straight to `WcAuthProvider.signIn`.
 */
@Component({
  selector: 'dr-login',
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

  protected readonly password = DEMO_PASSWORD;
  protected readonly signedOut = this.route.snapshot.queryParamMap.get('signedOut') === '1';
  protected readonly returnUrl = safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'));
  /** Already signed in (Switch user): who, so the page can say that choosing someone else switches. */
  protected readonly current = computed(() => (this.auth.identity()?.userId ? this.demo?.person() ?? null : null));
  protected readonly primaryGuest = DEMO_PEOPLE[0];
  protected readonly groups = DEMO_AREAS.map((area) => ({ area, people: DEMO_PEOPLE.filter((p) => p.area === area) }));
  protected readonly failed = signal(false);
  protected readonly busy = signal(false);

  protected readonly form = new FormGroup({
    username: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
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


  /** A card signs in at once on the stand-in; live, the room answers first (a refusal shows the form's message). */
  protected async chooseCard(p: DemoPerson): Promise<void> {
    if (this.busy() || !this.demo) return;
    const result = await this.demo.signInAs(p.key);
    if (result.ok) {
      this.failed.set(false);
      this.enter();
      return;
    }
    this.failed.set(true);
  }

  protected async submit(): Promise<void> {
    if (this.busy()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { username, password } = this.form.getRawValue();
    const result = await this.auth.signIn({ username, password, returnUrl: this.returnUrl ?? undefined });
    if (result.ok) {
      this.failed.set(false);
      this.enter();
      return;
    }
    // The entries stay as typed (clearing the password would add a second, field-level "Enter password" message).
    this.failed.set(true);
  }

  protected goHome(): void {
    this.openDocument('/');
  }

  private enter(): void {
    this.busy.set(true);
    this.openDocument(this.returnUrl ?? '/');
  }
}
