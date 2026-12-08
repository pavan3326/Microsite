import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Renderer2,
  computed,
  effect,
  inject,
  input,
} from '@angular/core';
import type { LucideIconData, LucideIconNode } from '@lucide/angular';
import { WcIconRef } from './types';

/** Icon size tokens (03 A.12). */
export type WcIconSize = 'xs' | 'sm' | 'default' | 'md' | 'lg' | number;

const SIZE_PX: Record<Exclude<WcIconSize, number>, number> = {
  xs: 16,
  sm: 20,
  default: 24,
  md: 32,
  lg: 48,
};

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Resolve an icon component class (`LucideCircleCheck`) or icon data to its node list. */
export function wcIconNodes(icon: WcIconRef): LucideIconNode[] {
  // 4-Dec-2026: an undefined icon (an unknown severity looked up in a map) renders nothing instead of throwing.
  if (!icon) return [];
  const data: LucideIconData | undefined = 'node' in icon ? (icon as LucideIconData) : (icon as { icon?: LucideIconData }).icon;
  return data?.node ?? [];
}

/**
 * Lucide icon at a Symphony size with the Symphony stroke (1.5 at every size).
 * Renders the icon's own node data (CR-B01): only icons that are referenced are bundled - no
 * dynamic registry. Decorative by default (`aria-hidden`); pass `label` when the icon is the content.
 */
@Component({
  selector: 'wc-icon',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'wc-icon',
    '[attr.aria-hidden]': 'label() ? null : "true"',
    '[attr.role]': 'label() ? "img" : null',
    '[attr.aria-label]': 'label() || null',
    '[style.--wc-icon-box]': 'px() + "px"',
  },
  template: '',
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      width: var(--wc-icon-box);
      height: var(--wc-icon-box);
      line-height: 0;
      color: inherit;
    }
  `,
})
export class WcIcon {
  readonly icon = input.required<WcIconRef>();
  readonly size = input<WcIconSize>('xs');
  readonly label = input<string>('');
  readonly strokeWidth = input<number>(1.5);
  /** Fill the shape with the current colour (e.g. an "on" favourite star). */
  readonly filled = input<boolean>(false);

  protected readonly px = computed(() => {
    const s = this.size();
    return typeof s === 'number' ? s : SIZE_PX[s];
  });

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly renderer = inject(Renderer2);
  private svg: SVGElement | null = null;

  constructor() {
    effect(() => {
      const nodes = wcIconNodes(this.icon());
      const stroke = this.strokeWidth();
      const filled = this.filled();
      const r = this.renderer;
      if (this.svg) {
        r.removeChild(this.host.nativeElement, this.svg);
      }
      const svg = r.createElement('svg', SVG_NS) as SVGElement;
      const attrs: Record<string, string> = {
        xmlns: SVG_NS,
        viewBox: '0 0 24 24',
        fill: filled ? 'currentColor' : 'none',
        stroke: 'currentColor',
        'stroke-width': String(stroke),
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true',
        focusable: 'false',
        width: '100%',
        height: '100%',
      };
      for (const [k, v] of Object.entries(attrs)) {
        r.setAttribute(svg, k, v);
      }
      const append = (parent: Element, list: LucideIconNode[]) => {
        for (const n of list) {
          const [tag, props, children] = n as [string, Record<string, unknown>, LucideIconNode[]?];
          const el = r.createElement(tag, SVG_NS) as Element;
          for (const [k, v] of Object.entries(props ?? {})) {
            if (k !== 'key' && v !== undefined && v !== null) {
              r.setAttribute(el, k, String(v));
            }
          }
          if (children?.length) {
            append(el, children);
          }
          r.appendChild(parent, el);
        }
      };
      append(svg, nodes);
      r.appendChild(this.host.nativeElement, svg);
      this.svg = svg;
    });
  }
}
