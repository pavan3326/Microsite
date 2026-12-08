/**
 * Chart colour themes a bank can choose (07-Dec-2026, chart colours feedback on the eMACH Insights demo).
 *
 * Each theme fills the design system's 11 palette slots: 1-6 lines and markers (each 3:1 or better on the white card),
 * 7-10 fills (outlined by the charts), 11 "Other". The four new themes were tuned so the six line colours stay apart for
 * readers with colour-vision deficiency: the closest pair is at least 13 CIEDE2000 under deuteranopia, protanopia and
 * tritanopia simulation (see chart-palette-check.ts; the eMACH standard colours are 2.3 at their closest, slots 4 and 6
 * under protanopia, which is why that theme shows "Limited"). Values were chosen with an optimiser that moved each designed
 * colour as little as possible, then checked by eye.
 *
 * `colours: null` (eMACH standard) means "no override": the charts read the design tokens as before. Its hex values here
 * are for previews and for completing a bank's palette only.
 */

export type WcChartThemeId = 'standard' | 'private' | 'islamic' | 'corporate' | 'cvd';

export interface WcChartThemePreset {
  readonly id: WcChartThemeId;
  /** Applied to the charts; null = the design tokens (no override). */
  readonly colours: readonly string[] | null;
  /** The 11 colours as the charts will show them (previews, swatches, completing a bank palette). */
  readonly swatch: readonly string[];
}

/** The design-system palette as the charts draw it today (`--graph-color-N`, slot 2 adjusted by `--wc-graph-color-2`). */
export const WC_STANDARD_CHART_COLOURS: readonly string[] = [
  '#7D57C1', '#008C9C', '#BE3455', '#005091', '#F0675A', '#8E438F', '#1EBFDB', '#F3BE7A', '#FF8FB7', '#70D6BC', '#90786F',
];

const preset = (id: WcChartThemeId, colours: string[]): WcChartThemePreset => ({ id, colours, swatch: colours });

export const WC_CHART_THEME_PRESETS: readonly WcChartThemePreset[] = [
  { id: 'standard', colours: null, swatch: WC_STANDARD_CHART_COLOURS },
  // Navy, antique bronze, sea teal, claret, indigo, olive: quiet and premium.
  preset('private', ['#0A255C', '#B68C53', '#31918E', '#6F3946', '#5B5CAA', '#5E650C', '#9FB6CF', '#E3C78F', '#D9A3AE', '#A9C9A4', '#8A8F98']),
  // Emerald, saffron gold, slate blue, terracotta, deep indigo, plum.
  preset('islamic', ['#008565', '#C77B2D', '#455D7B', '#AA3F24', '#34248D', '#692548', '#7FC3A6', '#E2C27D', '#9DC3D6', '#E0A88F', '#8C857B']),
  // Deep blue, burnt orange, cyan, violet, green, rose: crisp corporate reporting.
  preset('corporate', ['#003969', '#C2410C', '#06A2BA', '#7D45C8', '#2C8051', '#A0547A', '#7FB2E5', '#F6B07A', '#93D3DA', '#C7A6E0', '#7E8790']),
  // Built on the Okabe-Ito set, darkened to read on white and pushed apart: the widest separation for colour-blind readers.
  preset('cvd', ['#4467FF', '#C67300', '#00A87A', '#86294E', '#2240A2', '#584F02', '#56B4E9', '#E69F00', '#F0E442', '#CC79A7', '#8C8C8C']),
];

/** Line colours a bank palette can be completed from (every theme's slots 1-6). */
export const WC_CHART_LINE_POOL: readonly string[] = WC_CHART_THEME_PRESETS.flatMap((p) => p.swatch.slice(0, 6));
/** Fill colours a bank palette can be completed from (every theme's slots 7-10). */
export const WC_CHART_FILL_POOL: readonly string[] = WC_CHART_THEME_PRESETS.flatMap((p) => p.swatch.slice(6, 10));
