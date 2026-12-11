/**
 * The client-name check (the service's NameCheck), shared by the stand-in and the promote screen so the button and the
 * service agree on what counts as a name (code review 9 Dec 2026). A bank is found by its full name and, when that is
 * distinctive, by its short name ("Northgate Mutual Bank" as "Northgate"); a short name that is an ordinary word is not.
 */

const ENDING = /\s+(private bank|mutual bank|trust bank|merchant bank|cooperative bank|co-operative bank|building society|bank plc|bank|wealth|plc|limited|ltd|group)$/i;

/** Short names that are ordinary words, never looked for on their own (as the service's NameCheck.COMMON). */
export const COMMON_SHORT: ReadonlySet<string> = new Set(('standard national global first united international commercial'
  + ' general central royal private capital city state union federal investment investments asset assets trust mutual'
  + ' premier prime pacific eastern western northern southern islamic community savings security secure digital direct'
  + ' summit alliance heritage').split(' '));

export function nameForms(name: string | null | undefined): string[] {
  if (!name || !name.trim()) return [];
  const full = name.trim().replace(/\s+/g, ' ');
  let short = full;
  for (let m = ENDING.exec(short); m; m = ENDING.exec(short)) short = short.slice(0, m.index).trim();
  const out = [full];
  if (short !== full && short.replace(/[^\p{L}]/gu, '').length >= 4 && !COMMON_SHORT.has(short.toLowerCase())) out.push(short);
  return out;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const patternOf = (form: string, global = false) =>
  new RegExp(`(?<![\\p{L}\\p{N}])${form.toLowerCase().split(' ').map(escapeRe).join('\\s+')}(?![\\p{L}\\p{N}])`, global ? 'giu' : 'iu');

export function findNames(textIn: string | null | undefined, known: readonly string[]): string[] {
  if (!textIn || !textIn.trim()) return [];
  const out: string[] = [];
  for (const name of known) {
    if (nameForms(name).some((f) => patternOf(f).test(textIn)) && !out.includes(name.trim())) out.push(name.trim());
  }
  return out;
}

export function scrubNames(textIn: string | null, known: readonly string[]): string | null {
  if (textIn === null) return null;
  const forms = known.flatMap((n) => nameForms(n));
  forms.sort((a, b) => b.length - a.length);
  let out = textIn;
  for (const f of forms) {
    const before = out;
    out = before.replace(patternOf(f, true), (...args: unknown[]) => {
      const at = args[args.length - 2] as number;
      let i = at - 1;
      while (i >= 0 && /\s/.test(before[i])) i--;
      return i < 0 || '.!?:'.includes(before[i]) ? 'The bank' : 'the bank';
    });
  }
  return out.split("the bank's bank").join('the bank').split("The bank's bank").join('The bank');
}
