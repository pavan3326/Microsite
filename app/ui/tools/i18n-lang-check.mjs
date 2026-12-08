#!/usr/bin/env node
/**
 * Coverage of a second UI language against the en-GB bundles (eMACH Insights, 26 Nov 2026: Arabic).
 *
 *   node tools/i18n-lang-check.mjs --app studio --lang ar           coverage summary per bundle
 *   node tools/i18n-lang-check.mjs --app studio --lang ar --list    every missing / broken key
 *   node tools/i18n-lang-check.mjs --app studio --lang ar --strict  exit 1 on a broken placeholder or missing key
 *
 * Compares, per bundle: the root fragments `public/i18n/_root/<f>.json` with `public/i18n/_root/<lang>/<f>.json`, and
 * every scope `public/i18n/<scope>/en-GB.json` with `public/i18n/<scope>/<lang>.json`. Reports keys missing in the
 * language (they fall back to English at run time), extra keys, `{{param}}` placeholders that differ (a defect: the
 * value would not be inserted) and values still identical to the English text (untranslated, unless the text is a
 * brand, code or symbol that stays as it is).
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const args = process.argv.slice(2);
const arg = (n, d) => (args.includes(n) ? args[args.indexOf(n) + 1] : d);
const APP = arg('--app', 'studio');
const LANG = arg('--lang', 'ar');
const LIST = args.includes('--list');
const STRICT = args.includes('--strict');
const DIR = path.join(ROOT, 'projects', APP, 'public', 'i18n');

const read = (f) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8').replace(/^﻿/, '')) : null);
function flat(o, p = '', out = {}) {
  for (const [k, v] of Object.entries(o ?? {})) {
    const key = p ? `${p}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) flat(v, key, out);
    else out[key] = v;
  }
  return out;
}
const params = (s) => [...String(s).matchAll(/{{\s*([^}]+?)\s*}}/g)].map((m) => m[1]).sort().join(',');
// Text that stays the same in any language: no letters, a code, a currency, a brand or a single symbol.
const invariant = (s) => !/[A-Za-z]{2}/.test(s.replace(/{{[^}]*}}/g, '')) || /^(eMACH|ARX|AED|USD|INR|ISO|CSV|PDF|Excel|XIRR|TWRR|CIF|PAN|CKYC|KYC|FATCA|NNM|AUM|SQL|Cr|L|K|M|B|bps|pts|n\/a|OK|English|Highcharts)( [A-Za-z]+)?$/.test(s.trim());

const pairs = [];
for (const f of fs.readdirSync(path.join(DIR, '_root')).filter((n) => n.endsWith('.json')).sort()) {
  pairs.push([`_root/${f}`, path.join(DIR, '_root', f), path.join(DIR, '_root', LANG, f)]);
}
for (const d of fs.readdirSync(DIR, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name !== '_root')) {
  pairs.push([d.name, path.join(DIR, d.name, 'en-GB.json'), path.join(DIR, d.name, `${LANG}.json`)]);
}

let total = 0, translated = 0, missingAll = 0, brokenAll = 0;
const rows = [];
for (const [name, enFile, lFile] of pairs) {
  const en = flat(read(enFile));
  const lo = read(lFile);
  const l = flat(lo);
  const keys = Object.keys(en).filter((k) => typeof en[k] === 'string');
  const missing = keys.filter((k) => typeof l[k] !== 'string');
  const extra = Object.keys(l).filter((k) => !(k in en));
  const broken = keys.filter((k) => typeof l[k] === 'string' && params(l[k]) !== params(en[k]));
  const same = keys.filter((k) => typeof l[k] === 'string' && l[k] === en[k] && !invariant(en[k]));
  const done = keys.length - missing.length - same.length;
  total += keys.length;
  translated += done;
  missingAll += missing.length;
  brokenAll += broken.length;
  rows.push({ name, keys: keys.length, done, missing: missing.length, extra: extra.length, broken: broken.length, same: same.length, file: lo ? 'yes' : 'no' });
  if (LIST) {
    for (const k of missing) console.log(`  MISSING ${name}: ${k}`);
    for (const k of broken) console.log(`  PLACEHOLDER ${name}: ${k}  en=${params(en[k])}  ${LANG}=${params(l[k])}`);
    for (const k of extra) console.log(`  EXTRA ${name}: ${k}`);
    for (const k of same) console.log(`  SAME-AS-EN ${name}: ${k} = ${en[k]}`);
  }
}
console.log(`UI language ${LANG} (${APP}) — coverage against en-GB`);
console.log('bundle'.padEnd(34), 'keys'.padStart(6), 'done'.padStart(6), 'missing'.padStart(8), 'same'.padStart(6), 'broken'.padStart(7), 'extra'.padStart(6));
for (const r of rows) console.log(r.name.padEnd(34), String(r.keys).padStart(6), String(r.done).padStart(6), String(r.missing).padStart(8), String(r.same).padStart(6), String(r.broken).padStart(7), String(r.extra).padStart(6), r.file === 'no' ? '  (no file)' : '');
console.log(`TOTAL ${translated}/${total} translated (${total ? ((100 * translated) / total).toFixed(1) : '0'}%), ${missingAll} missing, ${brokenAll} broken placeholders`);
process.exit(STRICT && (missingAll || brokenAll) ? 1 : 0);
