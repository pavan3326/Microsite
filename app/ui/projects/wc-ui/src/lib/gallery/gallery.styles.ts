/** Layout-only styles shared by the gallery sections (kept small: component style budget is 8 kB). */
export const GALLERY_STYLES = `
  :host { display: block; }
  .g-section { display: flex; flex-direction: column; gap: 20px; margin-bottom: 56px; scroll-margin-top: calc(var(--wc-shell-header-h, 0px) + 72px); }
  .g-head { display: flex; flex-direction: column; gap: 4px; }
  .g-kicker { font: var(--wc-type-body-s-bold); color: var(--color-aurum-800); text-transform: uppercase; letter-spacing: 0.06em; }
  .g-h2 { font: var(--wc-type-h2); color: var(--color-heading); }
  .g-lead { max-width: 80ch; color: var(--wc-color-text-secondary); }
  .g-demo { display: flex; flex-direction: column; gap: 16px; min-width: 0; padding: var(--wc-card-padding); border-radius: var(--wc-radius-card); background: var(--color-container); }
  .g-demo--flush { padding: 0; overflow: hidden; }
  .g-demo--canvas { background: transparent; padding: 0; }
  .g-demo-head { display: flex; flex-direction: column; gap: 2px; }
  .g-demo-title { font: var(--wc-type-sh2); color: var(--color-subheading); }
  .g-note { font: var(--wc-type-body-s); color: var(--wc-color-text-secondary); }
  .g-label { font: var(--wc-type-body-s-bold); color: var(--wc-color-text-secondary); text-transform: uppercase; letter-spacing: 0.04em; }
  .g-row { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
  .g-stack { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
  .g-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: var(--wc-grid-gutter); }
  .g-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--wc-grid-gutter); }
  .g-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--wc-grid-gutter); }
  .g-grid-4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--wc-grid-gutter); }
  .g-grid-6 { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: var(--wc-grid-gutter); }
  .g-cell { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
  .g-canvas { padding: 16px; border-radius: var(--wc-radius-control); background: var(--color-bg); }
  @media (max-width: 1439.98px) { .g-grid-6 { grid-template-columns: repeat(3, minmax(0, 1fr)); } .g-grid-4 { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 1023.98px) { .g-grid-3, .g-grid-2 { grid-template-columns: minmax(0, 1fr); } }
  @media (max-width: 599.98px) { .g-grid-6, .g-grid-4 { grid-template-columns: repeat(2, minmax(0, 1fr)); } .g-h2 { font: var(--wc-type-h3); } }
`;
