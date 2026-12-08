/**
 * 07-Dec-2026 (chart colours): the checks behind the Chart colours screen, and the promise each theme makes.
 */
import {
  WC_SAME_COLOUR, wcArrangeBrand, wcContrast, wcDarkenTo, wcDistance, wcNormaliseHex, wcParseColours, wcSeparation, wcSimulate,
} from './chart-palette-check';
import { WC_CHART_FILL_POOL, WC_CHART_LINE_POOL, WC_CHART_THEME_PRESETS } from './chart-theme-presets';

describe('chart colour checks', () => {
  it('normalises and parses colours from any brand file', () => {
    expect(wcNormaliseHex('abc')).toBe('#AABBCC');
    expect(wcNormaliseHex('#0a255c')).toBe('#0A255C');
    expect(wcNormaliseHex('navy')).toBeNull();
    const css = `:root { --brand-primary: #00573F; --brand-gold: #c5a46d; /* again */ --x: #00573f; }
      .badge { color: rgb(166, 25, 46); background: #FFF; } "accent": "#1B365D"`;
    expect(wcParseColours(css)).toEqual(['#00573F', '#C5A46D', '#A6192E', '#FFFFFF', '#1B365D']);
    expect(wcParseColours('#123456 #1234567')).toEqual(['#123456']);   // a 7-digit run is not a colour
  });

  it('measures contrast the WCAG way', () => {
    expect(wcContrast('#000000')).toBeCloseTo(21, 1);
    expect(wcContrast('#008C9C')).toBeGreaterThan(4);
    expect(wcContrast('#F3BE7A')).toBeLessThan(3);
  });

  it('simulates colour-vision deficiency (red and green collapse for deuteranopia)', () => {
    expect(wcSimulate('#FF0000', 'normal')).toBe('#FF0000');
    expect(wcDistance('#D62728', '#2CA02C', ['normal'])).toBeGreaterThan(30);
    expect(wcDistance('#D62728', '#2CA02C', ['deutan'])).toBeLessThan(wcDistance('#D62728', '#2CA02C', ['normal']) / 2);
  });

  it('darkens a light brand colour at the same hue until a line reads on white', () => {
    const d = wcDarkenTo('#C5A46D');
    expect(wcContrast(d)).toBeGreaterThanOrEqual(3);
    expect(wcDistance(d, '#C5A46D', ['normal'])).toBeLessThan(25);
  });

  it('every theme keeps its line colours readable, and the new themes keep them apart for colour-blind readers', () => {
    for (const p of WC_CHART_THEME_PRESETS) {
      expect(p.swatch).toHaveLength(11);
      p.swatch.slice(0, 6).forEach((c) => expect(wcContrast(c), `${p.id} ${c}`).toBeGreaterThanOrEqual(3));
      const sep = wcSeparation(p.swatch.slice(0, 6));
      if (p.id === 'standard') expect(sep.rating).toBe('limited');
      else expect(sep.rating, p.id).toBe('strong');
    }
  });
});

describe('arranging a bank\'s own colours', () => {
  it('a typical brand sheet (dark lead, light gold, near-duplicate, white) becomes a safe palette, every step explained', () => {
    const brand = ['#00573F', '#C5A46D', '#1B365D', '#A6192E', '#005A40', '#FFFFFF'];
    const r = wcArrangeBrand(brand, WC_CHART_LINE_POOL, WC_CHART_FILL_POOL);
    expect(r.colours).toHaveLength(11);
    expect(r.colours[0]).toBe('#00573F');   // the bank's lead colour leads
    r.colours.slice(0, 6).forEach((c) => expect(wcContrast(c)).toBeGreaterThanOrEqual(3));
    const byColour = Object.fromEntries(r.notes.map((n) => [n.colour, n]));
    expect(byColour['#C5A46D'].outcome).toBe('darkened');   // gold: kept as a fill, darkened for a line
    expect(byColour['#C5A46D'].alsoSlot).toBeGreaterThan(6);
    expect(byColour['#005A40'].outcome).toBe('tooClose');   // almost the lead green: anyone would confuse them
    expect(byColour['#005A40'].like).toBe('#00573F');
    expect(byColour['#A6192E'].outcome).toBe('shifted');    // red vs green only clash for colour-blind readers: kept, re-toned
    expect(wcContrast(byColour['#A6192E'].adjusted!)).toBeGreaterThanOrEqual(3);
    expect(byColour['#FFFFFF'].outcome).toBe('background'); // white is the card, not a chart colour
    expect(r.added.length).toBeGreaterThan(0);              // free slots completed
    const sep = wcSeparation(r.colours.slice(0, 6));
    expect(sep.value).toBeGreaterThanOrEqual(WC_SAME_COLOUR);
  });

  it('more colours than slots: the rest are reported, not silently dropped', () => {
    const many = WC_CHART_THEME_PRESETS[1].swatch.slice(0, 10).concat(['#123456', '#654321']);
    const r = wcArrangeBrand(many, WC_CHART_LINE_POOL, WC_CHART_FILL_POOL);
    expect(r.notes).toHaveLength(12);
    expect(r.notes.some((n) => n.outcome === 'notUsed' || n.outcome === 'tooClose')).toBe(true);
  });

  it('no usable colour at all still gives a complete palette from the themes', () => {
    const r = wcArrangeBrand(['not-a-colour'], WC_CHART_LINE_POOL, WC_CHART_FILL_POOL);
    expect(r.colours).toHaveLength(11);
    expect(r.added).toHaveLength(10);
  });
});
