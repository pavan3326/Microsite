/**
 * Reference data (value lists) — contracts/reference-data.yaml. Workstream WS-02.
 *
 * A list item's `code` is what the contracts carry and the backend validates; everything a user sees
 * (`label`, `order`, `active`, effective dates) is data, so renaming, reordering or retiring a value is
 * a data change, not a release. Labels are returned in the request's `Accept-Language`.
 */
export interface ReferenceItem {
  code: string;
  label: string;
  order: number;
  active: boolean;
  /** ISO date the value becomes selectable; absent = always. */
  effectiveFrom?: string;
  /** ISO date after which the value is no longer offered for new entries; existing records still display it. */
  effectiveTo?: string;
  /** For dependent lists (e.g. sub-type within type). */
  parentCode?: string;
}

export interface ReferenceList {
  listId: string;
  items: ReferenceItem[];
}

export interface ReferenceListsResponse {
  lists: ReferenceList[];
  /** Changes whenever any requested list changes; the UI cache is keyed on it. */
  version: string;
}
