import { ChangeDetectionStrategy, Component } from '@angular/core';
import { GALLERY_STYLES } from '../gallery.styles';

const RAMPS: { name: string; steps: string[] }[] = [
  { name: 'Forest', steps: ['950', '900', '800', '700', '600', '500', '400', '300', '200', '100', '50'] },
  { name: 'Aurum', steps: ['950', '900', '800', '700', '600', '500', '400', '300', '200', '100', '50'] },
  { name: 'Slate', steps: ['950', '900', '800', '700', '600', '500', '400', '300', '200', '100', '50', '25', '0'] },
  { name: 'Success', steps: ['900', '800', '700', '600', '500', '400', '300', '200', '100'] },
  { name: 'Warning', steps: ['900', '800', '700', '600', '500', '400', '300', '200', '100'] },
  { name: 'Error', steps: ['900', '800', '700', '600', '500', '400', '300', '200', '100'] },
  { name: 'Info', steps: ['900', '800', '700', '600', '500', '400', '300', '200', '100'] },
];

/** Gallery: Symphony foundations - colour ramps, graph palette, type scale, spacing, radius, elevation. */
@Component({
  selector: 'wc-gallery-foundations',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="g-section" id="foundations">
      <div class="g-head">
        <span class="g-kicker">A · Foundations</span>
        <h2 class="g-h2">Symphony tokens</h2>
        <p class="g-lead">Layer 1 primitives are Symphony verbatim; components use the semantic layer. Links are Aurum, structure is Forest, status colours appear only where they carry meaning.</p>
      </div>
      <div class="g-demo">
        <div class="g-demo-head"><h3 class="g-demo-title">Colour ramps</h3></div>
        @for (r of ramps; track r.name) {
          <div class="f-ramp">
            <span class="g-label f-ramp-name">{{ r.name }}</span>
            <div class="f-swatches">
              @for (s of r.steps; track s) {
                <span class="f-swatch" [style.background]="'var(--color-' + r.name.toLowerCase() + '-' + s + ')'" [class.is-dark]="+s >= 600">{{ s }}</span>
              }
            </div>
          </div>
        }
        <div class="f-ramp">
          <span class="g-label f-ramp-name">Graph</span>
          <div class="f-swatches">
            @for (i of graph; track i) {
              <span class="f-swatch is-dark" [style.background]="'var(--graph-color-' + i + ')'">{{ i }}</span>
            }
          </div>
        </div>
      </div>
      <div class="g-grid-2">
        <div class="g-demo">
          <div class="g-demo-head"><h3 class="g-demo-title">Type scale · Lato</h3><p class="g-note">Body is 14/22. Letter spacing 0 at every level.</p></div>
          <p class="wc-h1">H1 26/34 · Cedar account</p>
          <p class="wc-h2">H2 24/32 · Risk profile</p>
          <p class="wc-h3">H3 22/30 · Book meeting</p>
          <p class="wc-sh1">Sub-heading 1 20/24 · Identity and authority</p>
          <p class="wc-sh2">Sub-heading 2 18/22 · Account details</p>
          <p class="wc-body-l">Body L 16/24 · Good morning, Meera</p>
          <p class="wc-body-m">Body M 14/22 · Default body, table cells, inputs.</p>
          <p class="wc-body-s">Body S 12/18 · Hints, meta, chip labels.</p>
          <p class="wc-numeric f-num">£1,234.56 · £182,400,000.00 · −£1,250.00</p>
        </div>
        <div class="g-demo">
          <div class="g-demo-head"><h3 class="g-demo-title">Spacing, radius, elevation</h3></div>
          <div class="f-space">
            @for (s of spaces; track s) {
              <span class="f-space-row"><span class="g-note">{{ s }}</span><i [style.width]="'var(--wc-space-' + s + ')'"></i></span>
            }
          </div>
          <div class="g-row">
            @for (r of radii; track r) {
              <span class="f-radius" [style.border-radius]="'var(--wc-radius-' + r + ')'">{{ r }}</span>
            }
          </div>
          <div class="g-canvas g-row">
            @for (e of [0, 1, 2, 3, 4]; track e) {
              <span class="f-elev" [style.box-shadow]="'var(--wc-elevation-' + e + ')'">Elevation {{ e }}</span>
            }
          </div>
        </div>
      </div>
    </section>
  `,
  styles: [
    GALLERY_STYLES,
    `
    .f-ramp { display: grid; grid-template-columns: 72px minmax(0, 1fr); align-items: center; gap: 12px; }
    .f-swatches { display: grid; grid-template-columns: repeat(13, minmax(0, 1fr)); gap: 4px; }
    .f-swatch { display: grid; place-items: end start; height: 40px; padding: 4px 6px; border-radius: var(--wc-radius-inner); box-shadow: inset 0 0 0 1px var(--color-divider); font: var(--wc-type-body-xs); color: var(--color-slate-950); }
    .f-swatch.is-dark { color: var(--color-slate-0); }
    .f-num { font-size: 1rem; }
    .f-space { display: flex; flex-direction: column; gap: 4px; }
    .f-space-row { display: grid; grid-template-columns: 24px 1fr; align-items: center; gap: 8px; }
    .f-space-row i { display: block; height: 8px; border-radius: 2px; background: var(--color-aurum-300); }
    .f-radius { display: grid; place-items: center; width: 64px; height: 48px; border: 1px solid var(--color-slate-300); background: var(--color-slate-25); font: var(--wc-type-body-xs); }
    .f-elev { padding: 16px; border-radius: var(--wc-radius-card); background: var(--color-container); font: var(--wc-type-body-s); }
    @media (max-width: 599.98px) { .f-swatches { grid-template-columns: repeat(7, minmax(0, 1fr)); } .f-ramp { grid-template-columns: 1fr; } }
  `,
  ],
})
export class WcGalleryFoundations {
  protected readonly ramps = RAMPS;
  protected readonly graph = Array.from({ length: 11 }, (_, i) => i + 1);
  protected readonly spaces = ['1', '2', '3', '4', '5', '6', '8', '10', '12'];
  protected readonly radii = ['inner', 'control', 'card', 'flyout', 'pill'];
}
