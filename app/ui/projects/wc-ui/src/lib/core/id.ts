let counter = 0;

/** A document-unique id for label/description wiring, e.g. `wc-field-12`. */
export function wcUniqueId(prefix: string): string {
  counter += 1;
  return `${prefix}-${counter}`;
}
