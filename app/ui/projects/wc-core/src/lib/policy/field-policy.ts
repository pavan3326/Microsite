/**
 * Field policy (Deal Studio scaffold, 8 Dec 2026): what each field on a screen is for the signed-in person,
 * edit, read or hidden, decided by data and never by a persona check inside a component.
 *
 * A screen's policy is a data file (one per screen, generated from the scope pack). Each field lists a rule per
 * persona code:
 *   E          edit
 *   R          read
 *   H          hidden (also: any persona not listed)
 *   E owner    edit when the person owns the record in hand (a bid line's assigned owner), else read
 *   E holder   edit when the record waits on this person (the reviewer holding a sign-off), else read
 *   E own side edit when the record belongs to the person's own side (a deal room plan step: the bank's or ours), else read
 *
 * A person may hold several personas (roles at different scopes); the most open mode wins. A field the policy does
 * not name resolves to hidden, so a new field never appears by accident.
 *
 * The server applies the same policy to what it accepts and to what it sends: hidden fields are left out of a
 * response, and each record carries an `access` map (field -> edit | read; a field it does not list is hidden) already
 * resolved for this person on this record. When a record is on screen, that map is the authority
 * (`modesFromAccess`); the screen's policy file covers what exists before a record loads (a table's columns, an empty
 * form) and the unit tests.
 */
export type WcFieldRule = 'E' | 'R' | 'H' | 'E owner' | 'E holder' | 'E own side';
export type WcFieldMode = 'edit' | 'read' | 'hidden';

export interface WcFieldPolicyEntry {
  /** The API's attribute name, which the screen binds to (`answer`, `fit`, `costDays`). */
  readonly field: string;
  /** The API resource the attribute belongs to (`line`, `bid`, `sections`). */
  readonly resource?: string;
  readonly section: string;
  readonly label: string;
  /** Persona code -> rule. A persona not listed does not see the field. */
  readonly rules: Readonly<Record<string, WcFieldRule>>;
  readonly holds?: string;
  readonly input?: string;
  readonly dataType?: string;
  readonly values?: string;
  readonly mandatory?: string;
}

export interface WcScreenFieldPolicy {
  readonly screenId: string;
  readonly fields: readonly WcFieldPolicyEntry[];
}

/** Who is looking, and how they stand to the record in hand. */
export interface WcFieldContext {
  /** The persona codes the person holds in the role they act in. */
  readonly personas: readonly string[];
  /** The person is the record's assigned owner (turns `E owner` into edit). */
  readonly isOwner?: boolean;
  /** The record waits on this person (turns `E holder` into edit). */
  readonly isHolder?: boolean;
  /** The record belongs to the person's own side (turns `E own side` into edit). */
  readonly isOwnSide?: boolean;
}

const RANK: Record<WcFieldMode, number> = { hidden: 0, read: 1, edit: 2 };

/** One rule, for one context. */
export function ruleToMode(rule: WcFieldRule | undefined, ctx: Pick<WcFieldContext, 'isOwner' | 'isHolder' | 'isOwnSide'>): WcFieldMode {
  switch (rule) {
    case 'E':
      return 'edit';
    case 'R':
      return 'read';
    case 'E owner':
      return ctx.isOwner ? 'edit' : 'read';
    case 'E holder':
      return ctx.isHolder ? 'edit' : 'read';
    case 'E own side':
      return ctx.isOwnSide ? 'edit' : 'read';
    default:
      return 'hidden';
  }
}

/** The mode of one field. Unknown field or no matching persona: hidden. */
export function resolveFieldMode(policy: WcScreenFieldPolicy, field: string, ctx: WcFieldContext): WcFieldMode {
  const entry = policy.fields.find((f) => f.field === field);
  if (!entry) return 'hidden';
  let best: WcFieldMode = 'hidden';
  for (const persona of ctx.personas) {
    const mode = ruleToMode(entry.rules[persona], ctx);
    if (RANK[mode] > RANK[best]) best = mode;
  }
  return best;
}

/** Every field of the screen, resolved. */
export function resolveFieldModes(policy: WcScreenFieldPolicy, ctx: WcFieldContext): Record<string, WcFieldMode> {
  return Object.fromEntries(policy.fields.map((f) => [f.field, resolveFieldMode(policy, f.field, ctx)]));
}

/** The fields this person may change, in policy order. */
export function editableFields(policy: WcScreenFieldPolicy, ctx: WcFieldContext): string[] {
  return policy.fields.filter((f) => resolveFieldMode(policy, f.field, ctx) === 'edit').map((f) => f.field);
}

/**
 * Accept only what the person may change: splits an update into the accepted part and the rejected property names.
 * `fieldOf` maps a payload property to its policy field (default: the same name); a property mapped to null is
 * bookkeeping (a version number) and always accepted.
 */
export function pickEditable<T extends object>(
  policy: WcScreenFieldPolicy,
  ctx: WcFieldContext,
  patch: T,
  fieldOf: (property: string) => string | null = (p) => p,
): { accepted: Partial<T>; rejected: string[] } {
  const accepted: Partial<T> = {};
  const rejected: string[] = [];
  for (const [key, value] of Object.entries(patch)) {
    const field = fieldOf(key);
    if (field === null || resolveFieldMode(policy, field, ctx) === 'edit') (accepted as Record<string, unknown>)[key] = value;
    else rejected.push(key);
  }
  return { accepted, rejected };
}

/** A table's column set without the columns this person may not see. `fieldOf` maps a column to its policy field. */
export function visibleColumns<C>(policy: WcScreenFieldPolicy, ctx: WcFieldContext, columns: readonly C[], fieldOf: (column: C) => string | null): C[] {
  return columns.filter((c) => {
    const field = fieldOf(c);
    return field === null || resolveFieldMode(policy, field, ctx) !== 'hidden';
  });
}

/** A record's `access` map as the API sends it. A field it does not list is hidden. */
export type WcFieldAccessMap = Readonly<Record<string, 'edit' | 'read'>>;

/** The modes for a record from its `access` map, for every field the policy names (unlisted: hidden). */
export function modesFromAccess(policy: WcScreenFieldPolicy, access: WcFieldAccessMap): Record<string, WcFieldMode> {
  return Object.fromEntries(policy.fields.map((f) => [f.field, access[f.field] ?? 'hidden']));
}

/** Persona codes carried as capabilities (`persona.BID`), the way the session grants them. */
export function personasFromCapabilities(capabilities: Iterable<string>, prefix = 'persona.'): string[] {
  return [...capabilities].filter((c) => c.startsWith(prefix)).map((c) => c.slice(prefix.length));
}

/** The part of a form control the policy needs (an Angular `AbstractControl` fits). */
export interface WcPolicyControl {
  readonly enabled: boolean;
  enable(opts?: { emitEvent?: boolean }): void;
  disable(opts?: { emitEvent?: boolean }): void;
}

/**
 * Applies the modes to a form: an editable field's control is enabled, every other control disabled, so a disabled
 * control's value is left out of the form's value and never sent. `controlOf` finds the control for a field.
 */
export function applyFieldModes(modes: Readonly<Record<string, WcFieldMode>>, controlOf: (field: string) => WcPolicyControl | null | undefined): void {
  for (const [field, mode] of Object.entries(modes)) {
    const control = controlOf(field);
    if (!control) continue;
    if (mode === 'edit' && !control.enabled) control.enable({ emitEvent: false });
    if (mode !== 'edit' && control.enabled) control.disable({ emitEvent: false });
  }
}
