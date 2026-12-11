import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { WcAuthIdentity, WcAuthProvider, WcText } from '@wc/core';
import { WcBanner } from '@wc/ui/lib/feedback/banner.component';
import type { LinkRefusal } from '../../core/auth/demo-auth.provider';
import { DS_DOCUMENT_NAVIGATION } from '../../core/auth/navigation';

type LinkAuthProvider = WcAuthProvider & {
  signInWithLink?: (linkToken: string) => Promise<{ ok: true; identity: WcAuthIdentity } | LinkRefusal>;
};

type State = 'opening' | 'expired' | 'revoked' | 'unknown' | 'missing' | 'unavailable';

/**
 * The personal link's landing page (`/invite?token=`, the address in the invitation email). Outside the shell.
 *
 * Product owner: a buying-team member opens the room from the seller's email (EV-ACC-04 to EV-ACC-05). It works at
 * once when the link is good; when it is not, the person reads why in one sentence and who to ask (the room's own
 * words, naming the seller who invited them), with no sign-in form to get lost in. An expired link is the common case
 * (EV-ACC-07), so it reads as routine, not as an error.
 * Architecture: a page, not a dialog: there is nothing behind it to return to. The token leaves the address bar as
 * soon as it is read, so a screenshot or a shared screen does not carry it.
 */
@Component({
  selector: 'dr-invite',
  imports: [WcBanner],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './invite.page.html',
  styleUrl: './invite.page.scss',
})
export class InvitePage {
  private readonly route = inject(ActivatedRoute);
  private readonly text = inject(WcText);
  private readonly auth = inject(WcAuthProvider) as LinkAuthProvider;
  private readonly openDocument = inject(DS_DOCUMENT_NAVIGATION);
  private readonly token = this.route.snapshot.queryParamMap.get('token');

  protected readonly state = signal<State>('opening');
  /** The room's own sentence for a refused link ("This link expired on 6 Jan 2027. Ask Sam Okafor for a new one."). */
  protected readonly detail = signal<string | null>(null);
  protected readonly product = this.text.get('nav.shell.productName');
  protected readonly heading = computed(() => this.t(`${this.state()}.heading`));

  constructor() {
    hideToken();
    void this.open();
  }

  protected t(key: string, params?: Record<string, unknown>): string {
    return this.text.get(`room.invite.${key}`, params);
  }

  protected retry(): void {
    void this.open();
  }

  private async open(): Promise<void> {
    if (!this.token) {
      this.state.set('missing');
      return;
    }
    if (!this.auth.signInWithLink) {
      this.state.set('unavailable');
      return;
    }
    this.state.set('opening');
    const r = await this.auth.signInWithLink(this.token);
    if (r.ok) {
      this.openDocument('/');
      return;
    }
    this.detail.set(r.message);
    this.state.set(
      r.code === 'ROOM-INVITE-EXPIRED' ? 'expired'
        : r.code === 'ROOM-INVITE-REVOKED' ? 'revoked'
          : r.code === 'NOT-FOUND' || r.code === 'VAL-REQ' ? 'unknown'
            : 'unavailable',
    );
  }
}

/** Takes the token out of the address bar and history once it has been read. */
function hideToken(): void {
  try {
    if (typeof window !== 'undefined' && window.location.search.includes('token=')) {
      window.history.replaceState(window.history.state, '', window.location.pathname);
    }
  } catch {
    // history blocked: the address keeps the token, as the email does
  }
}
