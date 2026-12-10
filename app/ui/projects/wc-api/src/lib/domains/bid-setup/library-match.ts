/**
 * The stand-in twin of the service's LibraryMatcher: matches an imported RFP line to the approved answer library, so a
 * new bid's lines arrive with a band (DS-BID-04/05). Same rules and the same default settings as the service's
 * dealstudio.matcher block, so the workbench reads the same bands with or without the service.
 *
 * Strong: a close, clear match to an approved answer for the bid's release, reviewed on time, that covers most of the
 * requirement. The line gets the answer as written and the default fit (Standard). Check: anything weaker that still
 * matches; the line gets the answer to read and fit stays for a person. No source: nothing matches.
 *
 * 10-Dec-2026: added with the service matcher.
 */
import type { MockStore } from '../../mock/mock-store';
import type { AnswerRow } from '../library/library.mock';
import { LIBRARY_ANSWERS } from '../library/library.seed';

export const MATCH_SETTINGS = { strong: 0.8, check: 0.6, margin: 0.1, cover: 0.75, defaultFit: 'STANDARD' as string | null };

export interface LibraryMatch {
  band: 'STRONG' | 'CHECK'; answerRef: string; answer: string; fit: string | null;
  source: { where: string; release: string | null; passage: string | null };
}

const STOP = new Set(('a an and are as at be by can do does for from has have how in into is it its of on or our shall should must will '
  + 'would that the their them there these this to we what when where which who with within you your any all each every also able '
  + 'ability system solution platform support provide allow enable including include bank vendor please describe confirm whether '
  + 'required requirement').split(' '));

/** Lower-cased content words with a light plural and tense fold. Mirrors LibraryMatcher.words. */
export function matchWords(text: string | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const w of (text ?? '').toLowerCase().replace(/'s/g, '').split(/[^a-z0-9]+/)) {
    if (w.length < 3 || STOP.has(w)) continue;
    let s = w;
    if (s.endsWith('ies') && s.length > 4) s = s.slice(0, -3) + 'y';
    else if (s.endsWith('ing') && s.length > 5) s = s.slice(0, -3);
    else if (s.endsWith('ed') && s.length > 4) s = s.slice(0, -2);
    else if (s.endsWith('es') && s.length > 4 && !s.endsWith('ses')) s = s.slice(0, -1);
    else if (s.endsWith('s') && !s.endsWith('ss') && s.length > 3) s = s.slice(0, -1);
    if (!STOP.has(s)) out.add(s);
  }
  return out;
}

/** Approved answers a bid in this business unit, product line and region may use, from the library stand-in's store. */
export function matchPool(store: MockStore, bu: string | null, productLine: string, region: string | null): AnswerRow[] {
  const all = store.getDoc<AnswerRow[]>('library.answers', () => LIBRARY_ANSWERS.map((a) => ({ ...a })));
  return all
    .filter((a) => a.status === 'APPROVED' && a.bu === bu && a.productLine === productLine && (a.region == null || a.region === region))
    .sort((x, y) => x.ref.localeCompare(y.ref));
}

export function matchLine(requirement: string, pool: readonly AnswerRow[], bidRelease: string | null, today: string): LibraryMatch | null {
  if (!pool.length || !requirement?.trim()) return null;
  const req = matchWords(requirement);
  const scored = pool
    .map((a) => ({ a, q: matchWords(a.question) }))
    .filter((x) => x.q.size >= 3)
    .map((x) => ({ a: x.a, s: [...x.q].filter((w) => req.has(w)).length / x.q.size }))
    .sort((x, y) => y.s - x.s || x.a.ref.localeCompare(y.a.ref));
  if (!scored.length || scored[0].s < MATCH_SETTINGS.check) return null;
  const best = scored[0];
  const a = best.a;
  const clear = scored.length < 2 || scored[1].s <= best.s - MATCH_SETTINGS.margin;
  const current = a.sourceRelease != null && a.sourceRelease === bidRelease;
  const reviewed = !a.reviewDue || a.reviewDue.slice(0, 10) >= today.slice(0, 10);
  const covers = matchWords(`${a.topic} ${a.question} ${a.answerText}`);
  const said = [...req].filter((w) => covers.has(w)).length;
  const covered = req.size === 0 || said / req.size >= MATCH_SETTINGS.cover;
  const strong = best.s >= MATCH_SETTINGS.strong && clear && current && reviewed && covered;
  return {
    band: strong ? 'STRONG' : 'CHECK', answerRef: a.ref, answer: a.answerText, fit: strong ? MATCH_SETTINGS.defaultFit : null,
    source: { where: `${a.topic} · library answer ${a.ref}`, release: a.sourceRelease, passage: a.sourceText },
  };
}
