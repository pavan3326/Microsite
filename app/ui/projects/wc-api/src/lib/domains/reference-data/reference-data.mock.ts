import { wcApiBasePath } from '@wc/core';
import { notFound, ok, validation } from '../../mock/mock-helpers';
import { MockStore } from '../../mock/mock-store';
import { MockHandler } from '../../mock/mock-types';
import { ReferenceItem, ReferenceList } from './reference-data.models';
import { REFERENCE_LABELS } from './reference-data.labels';
import { GENERATED_REFERENCE_LISTS } from './reference-data.seed.generated';

/** Maintained changes to lists (label, order, active, effective dates), persisted in the mock store. */
const LIST_OVERRIDES = 'reference-data.overrides';
/** Firm-level UI text overrides by `<lang>/<scope>` (WS-01). Empty by default: the shipped bundles apply. */
const TEXT_OVERRIDES = 'ui-text.overrides';

type ListOverrides = Record<string, Record<string, Partial<ReferenceItem>>>;
type TextOverrides = Record<string, Record<string, string>>;

/** The base lists by id, with the maintained labels applied. */
function indexLists(lists: readonly ReferenceList[]): ReadonlyMap<string, ReferenceList> {
  return new Map(
    lists.map((l) => {
      const labels = REFERENCE_LABELS[l.listId];
      return [l.listId, labels ? { ...l, items: l.items.map((i) => ({ ...i, label: labels[i.code] ?? i.label })) } : l];
    }),
  );
}

/** Edits made to any list (I-16, OD-21): the content tag changes on EVERY edit, a second edit of the same list included. */
const LIST_REVISION = 'reference-data.revision';

function listVersion(store: MockStore): string {
  return String(store.getDoc<{ edits: number }>(LIST_REVISION, () => ({ edits: 0 })).edits + 1);
}

/** A list with its maintained overrides applied, ordered; inactive items are kept (records may still show them). */
export function referenceList(store: MockStore, listId: string, byId: ReadonlyMap<string, ReferenceList> = DEFAULT_LISTS): ReferenceList | null {
  const base = byId.get(listId);
  if (!base) return null;
  const ov = store.getDoc<ListOverrides>(LIST_OVERRIDES, () => ({}))[listId] ?? {};
  const items = base.items.map((i) => ({ ...i, ...(ov[i.code] ?? {}) })).sort((a, b) => a.order - b.order);
  return { listId, items };
}

const DEFAULT_LISTS = indexLists(GENERATED_REFERENCE_LISTS);

/**
 * The reference-data and UI-text handlers over a given set of lists. An application's mock runtime registers
 * `referenceDataMockHandlers` (the lists generated from the contracts); specs pass their own lists.
 * Paths sit under `apiBasePath`, by default the market's in force when this is called (D-003).
 */
export function referenceDataMockHandlersFor(lists: readonly ReferenceList[], apiBasePath: string = wcApiBasePath()): MockHandler[] {
  const BASE = `${apiBasePath}/reference-data`;
  const UI_TEXT = `${apiBasePath}/ui-text`;
  const byId = indexLists(lists);
  const listOf = (store: MockStore, id: string) => referenceList(store, id, byId);
  return [
  {
    method: 'GET',
    path: `${BASE}/lists`,
    operationId: 'getReferenceLists',
    handle: (req, ctx) => {
      const ids = (req.query.get('ids') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      if (!ids.length) return validation([{ field: 'ids', code: 'RD-01', message: 'Name at least one list.' }]);
      const lists = ids.map((id) => listOf(ctx.store, id)).filter((l): l is ReferenceList => !!l);
      return ok({ lists, version: listVersion(ctx.store) });
    },
  },
  {
    method: 'GET',
    path: `${BASE}/lists/:listId`,
    operationId: 'getReferenceList',
    handle: (req, ctx) => listOf(ctx.store, req.params['listId']) ?? notFound('List'),
  },
  {
    method: 'PATCH',
    path: `${BASE}/lists/:listId/items/:code`,
    operationId: 'updateReferenceItem',
    handle: (req, ctx) => {
      const list = listOf(ctx.store, req.params['listId']);
      if (!list || !list.items.some((i) => i.code === req.params['code'])) return notFound('List value');
      const body = (req.body ?? {}) as Partial<ReferenceItem>;
      if (body.label !== undefined && !String(body.label).trim()) {
        return validation([{ field: 'label', code: 'RD-02', message: 'Enter a label.' }]);
      }
      const all = ctx.store.getDoc<ListOverrides>(LIST_OVERRIDES, () => ({}));
      const { label, order, active, effectiveFrom, effectiveTo } = body;
      const patch = Object.fromEntries(
        Object.entries({ label, order, active, effectiveFrom, effectiveTo }).filter(([, v]) => v !== undefined),
      );
      all[list.listId] = { ...(all[list.listId] ?? {}), [req.params['code']]: { ...(all[list.listId]?.[req.params['code']] ?? {}), ...patch } };
      ctx.store.setDoc(LIST_OVERRIDES, all);
      const rev = ctx.store.getDoc<{ edits: number }>(LIST_REVISION, () => ({ edits: 0 }));
      ctx.store.setDoc(LIST_REVISION, { edits: rev.edits + 1 });
      return ok(listOf(ctx.store, list.listId));
    },
  },
  {
    method: 'GET',
    path: `${UI_TEXT}/:lang/:scope`,
    operationId: 'getUiTextOverrides',
    handle: (req, ctx) => ok(ctx.store.getDoc<TextOverrides>(TEXT_OVERRIDES, () => ({}))[`${req.params['lang']}/${req.params['scope']}`] ?? {}),
  },
  {
    method: 'PUT',
    path: `${UI_TEXT}/:lang/:scope`,
    operationId: 'putUiTextOverrides',
    handle: (req, ctx) => {
      const all = ctx.store.getDoc<TextOverrides>(TEXT_OVERRIDES, () => ({}));
      all[`${req.params['lang']}/${req.params['scope']}`] = (req.body ?? {}) as Record<string, string>;
      ctx.store.setDoc(TEXT_OVERRIDES, all);
      return ok(all[`${req.params['lang']}/${req.params['scope']}`]);
    },
  },
];
}

/**
 * The handlers over the lists generated from the contracts (`tools/gen-reference-data.py`), under the market
 * in force when this module is first loaded. A runtime that sets its market later calls
 * `referenceDataMockHandlersFor(GENERATED_REFERENCE_LISTS, apiBasePath)` instead.
 */
export const referenceDataMockHandlers: MockHandler[] = referenceDataMockHandlersFor(GENERATED_REFERENCE_LISTS);
