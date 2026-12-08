/** Graph palette tokens in the strict Symphony order (03 A.13). 11 is reserved for "Other". */
const GRAPH_TOKENS = Array.from({ length: 11 }, (_, i) => `--graph-color-${i + 1}`);

/** Resolve CSS custom properties at runtime so no hex appears in chart code. */
export function wcCssVar(name: string, fallback = ''): string {
  if (typeof document === 'undefined') {
    return fallback;
  }
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

export interface WcChartPalette {
  series: string[];
  other: string;
  /** Axis labels and tooltip text: Slate 800, the RM Office's axis-label colour (#384B54). */
  text: string;
  axis: string;
  grid: string;
  /** Tooltip surface (white card, Slate 300 border), as the RM Office's Highcharts tooltips. */
  tooltipBg: string;
  tooltipBorder: string;
  /** Reference lines and target ticks: Slate 950. */
  ink: string;
  /** The benchmark: grey, dashed (g4 dataviz: one series is the point). */
  benchmark: string;
  /** Card surface: donut borders, dumbbell hollow ring fill. */
  surface: string;
  /** Bullet track and tolerance band. */
  track: string;
  band: string;
  /** The keyboard focus ring (A.11), passed to the accessibility module's focus border. */
  focus: string;
  font: string;
}

/**
 * The chart palette from the Symphony tokens: series 1-10 in order, 11 "Other", Slate text and grid. A slot can be
 * adjusted by a `--wc-graph-color-N` token (D-012: the validated teal #008C9C in slot 2, g5 dataviz).
 */
export function wcChartPalette(): WcChartPalette {
  const colours = GRAPH_TOKENS.map((t, i) => wcCssVar(`--wc-graph-color-${i + 1}`) || wcCssVar(t));
  return {
    series: colours.slice(0, 10),
    other: colours[10],
    text: wcCssVar('--color-slate-800'),
    axis: wcCssVar('--color-slate-300'),
    grid: wcCssVar('--color-slate-100'),
    tooltipBg: wcCssVar('--color-container') || wcCssVar('--color-slate-0'),
    tooltipBorder: wcCssVar('--color-slate-300'),
    ink: wcCssVar('--color-slate-950'),
    benchmark: wcCssVar('--wc-graph-benchmark') || wcCssVar('--color-slate-600'),
    surface: wcCssVar('--color-container') || wcCssVar('--color-slate-0'),
    track: wcCssVar('--color-slate-50'),
    band: wcCssVar('--color-slate-100'),
    focus: wcCssVar('--wc-color-focus-ring'),
    font: 'Lato, "Segoe UI", system-ui, sans-serif',
  };
}
