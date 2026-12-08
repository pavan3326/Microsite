import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';

/** Initials: first letter of the first and last name, upper case (B5.5). */
export function wcInitials(name: string): string {
  const parts = name.replace(/\(.*?\)/g, '').trim().split(/\s+/).filter((p) => /[A-Za-z]/.test(p));
  if (!parts.length) {
    return '?';
  }
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}

/**
 * B5.5 Avatar: initials in a Forest 100 circle with Forest 900 text (one colour for everyone, so
 * colour never encodes identity). Decorative next to a visible name; otherwise role="img".
 */
@Component({
  selector: 'wc-avatar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-avatar',
    '[class]': '"wc-avatar--" + size()',
    '[attr.role]': 'decorative() ? null : "img"',
    '[attr.aria-label]': 'decorative() ? null : name()',
    '[attr.aria-hidden]': 'decorative() ? "true" : null',
  },
  template: `{{ initials() }}`,
  styles: `
    :host {
      --_s: 32px;
      display: inline-grid; place-items: center; flex: none; width: var(--_s); height: var(--_s);
      border-radius: var(--wc-radius-pill); background: var(--color-forest-100); color: var(--color-forest-900);
      font: 700 0.75rem/1 var(--wc-font-family); box-shadow: 0 0 0 2px var(--color-container); user-select: none;
    }
    :host(.wc-avatar--24) { --_s: 24px; font-size: 0.625rem; }
    :host(.wc-avatar--40) { --_s: 40px; font-size: 0.875rem; }
  `,
})
export class WcAvatar {
  readonly name = input.required<string>();
  readonly size = input<24 | 32 | 40>(32);
  readonly decorative = input<boolean>(false);
  protected readonly initials = computed(() => wcInitials(this.name()));
}

/** B5.5 Avatar group: overlaps by 8 px and ends with "+n" naming the hidden people. */
@Component({
  selector: 'wc-avatar-group',
  imports: [WcAvatar, MatTooltip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'wc-avatar-group', '[class.wc-avatar-group--24]': 'size() === 24' },
  template: `
    @for (p of shown(); track p.name) {
      <wc-avatar [name]="p.name" [size]="size()" [matTooltip]="p.name" />
    }
    @if (hidden().length) {
      <span class="wc-avatar-group__more" [class]="'wc-avatar-group__more--' + size()" role="img" [attr.aria-label]="hiddenNames()" [matTooltip]="hiddenNames()">+{{ hidden().length }}</span>
    }
    @if (showNames()) {
      <span class="wc-avatar-group__names">{{ names() }}</span>
    }
  `,
  styles: `
    :host { display: inline-flex; align-items: center; }
    :host > wc-avatar + wc-avatar, .wc-avatar-group__more { margin-inline-start: -6px; }
    :host(.wc-avatar-group--24) > wc-avatar + wc-avatar, :host(.wc-avatar-group--24) .wc-avatar-group__more { margin-inline-start: -3px; }
    .wc-avatar-group__more {
      display: inline-grid; place-items: center; width: 32px; height: 32px; border-radius: var(--wc-radius-pill);
      background: var(--color-slate-100); color: var(--color-slate-800); font: 700 0.75rem/1 var(--wc-font-family);
      box-shadow: 0 0 0 2px var(--color-container);
    }
    .wc-avatar-group__more--24 { width: 24px; height: 24px; font-size: 0.625rem; }
    .wc-avatar-group__more--40 { width: 40px; height: 40px; }
    .wc-avatar-group__names { margin-inline-start: var(--wc-space-2); color: var(--color-body-m); }
  `,
})
export class WcAvatarGroup {
  readonly people = input.required<{ name: string }[]>();
  readonly max = input<number>(3);
  readonly size = input<24 | 32 | 40>(32);
  readonly showNames = input<boolean>(false);

  protected readonly shown = computed(() => this.people().slice(0, this.max()));
  protected readonly hidden = computed(() => this.people().slice(this.max()));
  protected readonly hiddenNames = computed(() => this.hidden().map((p) => p.name).join(', '));
  protected readonly names = computed(() => {
    const n = this.people().map((p) => p.name);
    return n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : (n[0] ?? '');
  });
}
