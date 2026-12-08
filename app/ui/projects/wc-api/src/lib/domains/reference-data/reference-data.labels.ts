/**
 * Display labels for codes whose label differs from the code (seed data, hand-maintained).
 *
 * `reference-data.seed.generated.ts` is regenerated from the contracts with label = code. Where a screen needs
 * different wording for a code, the wording goes here (one file per area under `labels/`, merged below, so
 * parallel work never edits the same file). In production these are rows in the reference-data store,
 * maintained without a release.
 *
 * eMACH PMS, 6 Oct 2026: the WealthConnect UK area label files were removed with the UK domains.
 * eMACH Insights, 25 Nov 2026: the PMS desk labels were removed with the pms-desk domain. Insights areas add
 * their own `labels/<area>.labels.ts` and list them in `mergeLabels(...)`.
 */

/** Merged per value, so two areas may label different codes of the same list; a clash on one code is a defect. */
export function mergeLabels(...parts: Readonly<Record<string, Readonly<Record<string, string>>>>[]): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  for (const part of parts) {
    for (const [listId, labels] of Object.entries(part)) {
      out[listId] ??= {};
      for (const [code, label] of Object.entries(labels)) {
        if (out[listId][code] !== undefined && out[listId][code] !== label) {
          throw new Error(`Reference label clash: ${listId}.${code} is "${out[listId][code]}" and "${label}"`);
        }
        out[listId][code] = label;
      }
    }
  }
  return out;
}

export const REFERENCE_LABELS: Readonly<Record<string, Readonly<Record<string, string>>>> = mergeLabels();
