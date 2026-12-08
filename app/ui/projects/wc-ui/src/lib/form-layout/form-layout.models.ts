/** Completion state of a form section, shown in the navigator (08 §2). */
export type WcFormSectionState = 'not-started' | 'in-progress' | 'complete' | 'error';

/** One navigator entry. The section itself is the `wc-form-section` with the same `sectionId`. */
export interface WcFormNavItem {
  id: string;
  /** A text key or the feature's own text. */
  label: string;
  state: WcFormSectionState;
  /** Marked "Optional" in the navigator until it is complete. */
  optional?: boolean;
}

/**
 * The layout band, measured on the layout's own width (not the viewport), so a docked rail or side
 * panel is accounted for: `wide` = navigator · form · summary; `medium` = navigator as a chip row
 * above form · summary; `narrow` = one column, summary as a collapsible card above the action bar.
 */
export type WcFormLayoutMode = 'wide' | 'medium' | 'narrow';

/** Minimum layout widths (px) for each band. */
export const WC_FORM_LAYOUT_BANDS = { wide: 1040, medium: 860 } as const;

/**
 * Works out a section's navigator state from its controls (a helper for features).
 * `error` once any control is invalid and has been touched (or the form submitted); `complete` when
 * every control is valid and at least one holds a value (or `requireValue` is false); `in-progress`
 * when something is entered; otherwise `not-started` (touching an empty field does not start it).
 */
export function wcSectionState(
  controls: readonly { invalid: boolean; touched: boolean; value: unknown }[],
  opts: { submitted?: boolean; requireValue?: boolean } = {},
): WcFormSectionState {
  const filled = (v: unknown) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && v.length === 0);
  if (controls.some((c) => c.invalid && (c.touched || opts.submitted))) {
    return 'error';
  }
  const anyValue = controls.some((c) => filled(c.value));
  if (controls.every((c) => !c.invalid) && (anyValue || opts.requireValue === false)) {
    return 'complete';
  }
  return anyValue ? 'in-progress' : 'not-started';
}
