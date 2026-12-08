/**
 * Chart colour checks and the bank-colour arranger (07-Dec-2026, chart colours feedback on the eMACH Insights demo).
 *
 * The design system's chart palette has 11 slots: 1-6 draw lines and markers, so they need 3:1 against the chart card
 * (WCAG 1.4.11); 7-10 are fill-only (the charts outline them); 11 is "Other". This module answers, for any palette:
 *  - is each colour readable on the card (contrast),
 *  - can people with colour-vision deficiency still tell the line colours apart (CIEDE2000 distance after simulating
 *    deuteranopia, protanopia and tritanopia with the Machado 2009 matrices at full severity),
 * and turns a bank's own colours, in any order and of any lightness, into a safe 11-slot palette, explaining each step.
 *
 * Pure functions, no DOM: used by the Chart colours screen and its tests; the server re-checks contrast on save.
 */

export type WcVision = 'normal' | 'deutan' | 'protan' | 'tritan';
export type WcSeparation = 'strong' | 'good' | 'limited';

export const WC_CHART_SLOTS = 11;
export const WC_CHART_MARK_SLOTS = 6;
export const WC_CHART_FILL_SLOTS = 4;
export const WC_MIN_MARK_CONTRAST = 3;
/** Under this CIEDE2000 distance (in any vision) two line colours read as the same series. */
export const WC_SAME_COLOUR = 8;
const WHITE = '#FFFFFF';
const OTHER = '#8A8F98';

// ------------------------------------------------------------------------------------------------ parsing

/** '#abc', 'abc', '#aabbcc' or 'aabbcc' → '#AABBCC'; anything else → null. */
export function wcNormaliseHex(s: string | null | undefined): string | null {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec((s ?? '').trim());
  if (!m) return null;
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return `#${h.toUpperCase()}`;
}

/**
 * Every colour in a pasted text or an uploaded file (CSS or SCSS variables, JSON, a brand sheet export, a list), in the
 * order written, duplicates removed: #RGB, #RRGGBB and rgb(r, g, b). At most `max`.
 */
export function wcParseColours(text: string, max = 20): string[] {
  const out: string[] = [];
  const re = /#([0-9a-f]{6}|[0-9a-f]{3})(?![0-9a-f])|rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/gi;
  for (const m of text.matchAll(re)) {
    const hex = m[1] ? wcNormaliseHex(m[1]) : rgbHex(+m[2], +m[3], +m[4]);
    if (hex && !out.includes(hex)) out.push(hex);
    if (out.length >= max) break;
  }
  return out;
}

function rgbHex(r: number, g: number, b: number): string | null {
  if ([r, g, b].some((v) => v > 255)) return null;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

// ------------------------------------------------------------------------------------------------ colour maths

type Rgb = [number, number, number];
type Lab = [number, number, number];

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function linearRgb(hex: string): Rgb {
  const h = wcNormaliseHex(hex) ?? '#000000';
  return [1, 3, 5].map((i) => toLinear(parseInt(h.slice(i, i + 2), 16) / 255)) as Rgb;
}

function hexOf(lin: Rgb): string {
  return `#${lin.map((c) => Math.round(Math.min(1, Math.max(0, fromLinear(Math.min(1, Math.max(0, c))))) * 255).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

function luminance(hex: string): number {
  const [r, g, b] = linearRgb(hex);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio. */
export function wcContrast(a: string, b: string = WHITE): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const MACHADO: Record<Exclude<WcVision, 'normal'>, number[][]> = {
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};

function simulateLinear(hex: string, vision: WcVision): Rgb {
  const v = linearRgb(hex);
  if (vision === 'normal') return v;
  const m = MACHADO[vision];
  return m.map((row) => Math.min(1, Math.max(0, row[0] * v[0] + row[1] * v[1] + row[2] * v[2]))) as Rgb;
}

/** How a colour looks to someone with the given colour vision (for the preview). */
export function wcSimulate(hex: string, vision: WcVision): string {
  return vision === 'normal' ? (wcNormaliseHex(hex) ?? hex) : hexOf(simulateLinear(hex, vision));
}

function labOf([r, g, b]: Rgb): Lab {
  const x = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

function linearFromLab([L, a, b]: Lab): Rgb | null {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const inv = (t: number) => (t ** 3 > 0.008856 ? t ** 3 : (t - 16 / 116) / 7.787);
  const X = inv(fx) * 0.95047, Y = inv(fy), Z = inv(fz) * 1.08883;
  const rgb: Rgb = [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.204 * Y + 1.057 * Z];
  return rgb.every((c) => c >= -0.001 && c <= 1.001) ? rgb : null;
}

const rad = (d: number) => (d * Math.PI) / 180;

/** CIEDE2000 colour difference. */
function deltaE00([L1, a1, b1]: Lab, [L2, a2, b2]: Lab): number {
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cb = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const h1 = ((Math.atan2(b1, a1p) * 180) / Math.PI + 360) % 360, h2 = ((Math.atan2(b2, a2p) * 180) / Math.PI + 360) % 360;
  const dL = L2 - L1, dC = C2p - C1p;
  let dh = h2 - h1;
  if (C1p * C2p === 0) dh = 0;
  else if (dh > 180) dh -= 360;
  else if (dh < -180) dh += 360;
  const dH = 2 * Math.sqrt(C1p * C2p) * Math.sin(rad(dh / 2));
  const Lb = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2;
  let hb = h1 + h2;
  if (C1p * C2p !== 0) hb = Math.abs(h1 - h2) <= 180 ? (h1 + h2) / 2 : h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2;
  const T = 1 - 0.17 * Math.cos(rad(hb - 30)) + 0.24 * Math.cos(rad(2 * hb)) + 0.32 * Math.cos(rad(3 * hb + 6)) - 0.2 * Math.cos(rad(4 * hb - 63));
  const SL = 1 + (0.015 * (Lb - 50) ** 2) / Math.sqrt(20 + (Lb - 50) ** 2), SC = 1 + 0.045 * Cbp, SH = 1 + 0.015 * Cbp * T;
  const RT = -2 * Math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7)) * Math.sin(rad(60 * Math.exp(-(((hb - 275) / 25) ** 2))));
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}

const VISIONS: WcVision[] = ['normal', 'deutan', 'protan', 'tritan'];

/** The smallest difference between two colours across normal vision and the three colour-vision deficiencies. */
export function wcDistance(a: string, b: string, visions: readonly WcVision[] = VISIONS): number {
  return Math.min(...visions.map((v) => deltaE00(labOf(simulateLinear(a, v)), labOf(simulateLinear(b, v)))));
}

/** The closest pair of line colours, in the worst vision: the palette's weakest point. */
export function wcSeparation(colours: readonly string[]): { value: number; pair: [number, number] | null; rating: WcSeparation } {
  let value = Infinity;
  let pair: [number, number] | null = null;
  for (let i = 0; i < colours.length; i++) {
    for (let j = i + 1; j < colours.length; j++) {
      const d = wcDistance(colours[i], colours[j]);
      if (d < value) [value, pair] = [d, [i, j]];
    }
  }
  if (!pair) value = 100;
  return { value, pair, rating: value >= 13 ? 'strong' : value >= WC_SAME_COLOUR ? 'good' : 'limited' };
}

/** The colour, darker at the same hue, until it reaches the contrast (lines and markers on the white card). */
export function wcDarkenTo(hex: string, target = WC_MIN_MARK_CONTRAST + 0.05): string {
  if (wcContrast(hex) >= target) return wcNormaliseHex(hex) ?? hex;
  const [L, a, b] = labOf(linearRgb(hex));
  for (let l = L; l >= 0; l -= 0.5) {
    for (let k = 1; k >= 0; k -= 0.05) {
      const rgb = linearFromLab([l, a * k, b * k]);
      if (!rgb) continue;
      const h = hexOf(rgb);
      if (wcContrast(h) >= target) return h;
      break;
    }
  }
  return '#000000';
}

// ------------------------------------------------------------------------------------------------ the arranger

/** A page background rather than a chart colour: almost white or almost black, with little colour. */
function isBackground(hex: string): boolean {
  const [L, a, b] = labOf(linearRgb(hex));
  return Math.hypot(a, b) < 8 && (L > 94 || L < 6);
}

/**
 * The same hue at another lightness that colour-blind readers can tell from every colour in `among`, still readable on
 * white and close to the original; null when there is none. For a brand colour that only clashes under colour-vision
 * deficiency (a red beside a green of the same depth), which is better shifted than dropped.
 */
function shiftApart(hex: string, among: readonly string[]): string | null {
  const [L, a, b] = labOf(linearRgb(hex));
  // smallest change first: lightness 2, -2, 4, -4 ... 24; at each, the most saturated version that can be displayed
  for (let m = 2; m <= 24; m += 2) {
    for (const step of [-m, m]) {
      for (let k = 1; k >= 0.6; k -= 0.1) {
        const rgb = linearFromLab([Math.min(100, Math.max(0, L + step)), a * k, b * k]);
        if (!rgb) continue;
        const h = hexOf(rgb);
        if (wcContrast(h) >= WC_MIN_MARK_CONTRAST && wcDistance(h, hex, ['normal']) <= 20 && among.every((x) => wcDistance(h, x) >= WC_SAME_COLOUR)) return h;
        break;
      }
    }
  }
  return null;
}

export type WcBrandOutcome = 'line' | 'darkened' | 'shifted' | 'fill' | 'tooClose' | 'background' | 'notUsed';

/** What happened to one of the bank's colours. */
export interface WcBrandNote {
  readonly colour: string;
  readonly outcome: WcBrandOutcome;
  /** 1-based slot it went to (line slots 1-6, fill slots 7-10). */
  readonly slot?: number;
  /** The darker colour used for lines, when the bank's colour was too light. */
  readonly adjusted?: string;
  /** 1-based slot of a second use (a light colour used as a fill and, darkened, as a line). */
  readonly alsoSlot?: number;
  /** For `tooClose`: the bank colour it could be mistaken for. */
  readonly like?: string;
}

export interface WcArrangedPalette {
  readonly colours: string[];
  readonly notes: WcBrandNote[];
  /** 1-based slots filled from the complement pool, not from the bank's colours. */
  readonly added: number[];
}

/**
 * The bank's colours, in its order, as an 11-slot palette:
 *  - a colour that reads on the card (3:1) takes the next line slot (1-6), the first one being the bank's lead colour;
 *  - a lighter colour takes a fill slot (7-10) as it is, and a darkened version of it a line slot if one is free;
 *  - a colour only colour-blind readers would confuse with one already placed is moved in lightness (same hue) until
 *    they can tell them apart; a colour anyone could mistake for one already placed is left out;
 *  - a page background (near-white or near-black, little colour) is not a chart colour and is skipped;
 *  - free slots are completed from `pool` (line slots) and `fillPool`, each time with the candidate furthest from
 *    everything already placed, so the result stays distinguishable for colour-blind readers.
 */
export function wcArrangeBrand(brand: readonly string[], pool: readonly string[], fillPool: readonly string[]): WcArrangedPalette {
  const lines: string[] = [];
  const fills: string[] = [];
  const notes: WcBrandNote[] = [];
  const nearest = (c: string, among: readonly string[], visions?: readonly WcVision[]) =>
    among.reduce<{ d: number; c: string | null }>((best, x) => {
      const d = wcDistance(c, x, visions);
      return d < best.d ? { d, c: x } : best;
    }, { d: Infinity, c: null });
  for (const raw of brand) {
    const c = wcNormaliseHex(raw);
    if (!c) continue;
    if (lines.length >= WC_CHART_MARK_SLOTS && fills.length >= WC_CHART_FILL_SLOTS) {
      notes.push({ colour: c, outcome: 'notUsed' });
      continue;
    }
    if (isBackground(c)) {
      notes.push({ colour: c, outcome: 'background' });
      continue;
    }
    if (wcContrast(c) >= WC_MIN_MARK_CONTRAST) {
      const near = nearest(c, lines);
      // distinct to typical eyes but not to colour-blind readers: move its lightness rather than lose a brand colour
      const shifted = near.d < WC_SAME_COLOUR && near.c && lines.length < WC_CHART_MARK_SLOTS && wcDistance(c, near.c, ['normal']) >= 2 * WC_SAME_COLOUR
        ? shiftApart(c, lines) : null;
      if (shifted) {
        lines.push(shifted);
        notes.push({ colour: c, outcome: 'shifted', adjusted: shifted, slot: lines.length, like: near.c ?? undefined });
      } else if (near.d < WC_SAME_COLOUR) notes.push({ colour: c, outcome: 'tooClose', like: near.c ?? undefined });
      else if (lines.length < WC_CHART_MARK_SLOTS) {
        lines.push(c);
        notes.push({ colour: c, outcome: 'line', slot: lines.length });
      } else if (fills.length < WC_CHART_FILL_SLOTS && nearest(c, fills, ['normal']).d >= 10) {
        fills.push(c);
        notes.push({ colour: c, outcome: 'fill', slot: WC_CHART_MARK_SLOTS + fills.length });
      } else notes.push({ colour: c, outcome: 'notUsed' });
      continue;
    }
    // too light for a line: a fill as it is, and darkened for a line slot when one is free and it stays distinct
    const asFill = fills.length < WC_CHART_FILL_SLOTS && nearest(c, fills, ['normal']).d >= 10;
    if (asFill) fills.push(c);
    const dark = wcDarkenTo(c);
    const darkNear = nearest(dark, lines);
    const asLine = lines.length < WC_CHART_MARK_SLOTS && darkNear.d >= WC_SAME_COLOUR;
    if (asLine) lines.push(dark);
    if (asLine) {
      notes.push({ colour: c, outcome: 'darkened', adjusted: dark, slot: lines.length, alsoSlot: asFill ? WC_CHART_MARK_SLOTS + fills.length : undefined });
    } else if (asFill) {
      notes.push({ colour: c, outcome: 'fill', slot: WC_CHART_MARK_SLOTS + fills.length });
    } else {
      notes.push({ colour: c, outcome: darkNear.d < WC_SAME_COLOUR ? 'tooClose' : 'notUsed', like: darkNear.d < WC_SAME_COLOUR ? (darkNear.c ?? undefined) : undefined });
    }
  }
  const added: number[] = [];
  const pick = (cands: readonly string[], against: () => string[], visions?: readonly WcVision[]) => {
    let best: string | null = null;
    let bestD = -1;
    for (const c of cands) {
      const n = wcNormaliseHex(c);
      if (!n || against().includes(n)) continue;
      const d = against().length ? nearest(n, against(), visions).d : 100;
      if (d > bestD) [best, bestD] = [n, d];
    }
    return best;
  };
  while (lines.length < WC_CHART_MARK_SLOTS) {
    const c = pick(pool.filter((x) => wcContrast(x) >= WC_MIN_MARK_CONTRAST), () => lines);
    if (!c) break;
    lines.push(c);
    added.push(lines.length);
  }
  while (fills.length < WC_CHART_FILL_SLOTS) {
    const c = pick(fillPool, () => [...fills, ...lines], ['normal']);
    if (!c) break;
    fills.push(c);
    added.push(WC_CHART_MARK_SLOTS + fills.length);
  }
  return { colours: [...lines, ...fills, OTHER], notes, added };
}
