#!/usr/bin/env node
/**
 * The no-hard-coding gate (docs/dev/I18N_AND_REFERENCE_DATA.md §3).
 *
 *   node tools/i18n-check.mjs                      whole workspace, summary per area
 *   node tools/i18n-check.mjs <path> [--list]      one folder; --list prints every hit
 *   node tools/i18n-check.mjs --json               machine-readable totals (used by the tracker)
 *   node tools/i18n-check.mjs --app <app>          one application: its own folder plus the shared libraries,
 *                                                  checked against that application's bundles (or WC_APP=<app>)
 *
 * eMACH PMS, 6 Oct 2026: parameterised by application (was hard-coded to partner-portal). Without --app every
 * application is checked in turn, each against its own bundles. See docs/dev/TOOLS.md.
 *
 * Reports: (1) literal user-visible text in templates, (2) literal UI text in TypeScript,
 * (3) options arrays / label maps declared in code, (4) transloco keys used but missing from bundles.
 * Heuristic by design: it errs on reporting; mark a deliberate literal with `<!-- i18n-ok -->` (HTML)
 * or `// i18n-ok` (TS) on the same line, with the reason.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const args = process.argv.slice(2);
const listMode = args.includes('--list');
const jsonMode = args.includes('--json');
const appIdx = args.indexOf('--app');
const appArg = appIdx >= 0 ? args[appIdx + 1] : process.env.WC_APP;
const pathArg = args.find((a, i) => !a.startsWith('--') && i !== appIdx + 1);
const PROJECTS = path.join(ROOT, 'projects');
const LIBRARIES = ['wc-ui', 'wc-core', 'wc-api'];
const APPS = fs.readdirSync(PROJECTS).filter((d) => fs.existsSync(path.join(PROJECTS, d, 'public', 'i18n')));
if (!appArg && !pathArg && APPS.length > 1) {
  // No application named: check each one against its own bundles, and fail if any fails.
  const { spawnSync } = await import('node:child_process');
  let failed = 0;
  for (const app of APPS) {
    console.log(`
=== ${app}`);
    const r = spawnSync(process.execPath, [new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'), '--app', app, ...args], { stdio: 'inherit' });
    failed += r.status ? 1 : 0;
  }
  process.exit(failed ? 1 : 0);
}
const APP = appArg ?? APPS[0];
if (!APP || !fs.existsSync(path.join(PROJECTS, APP))) throw new Error(`Unknown application: ${appArg}`);
const I18N = path.join(PROJECTS, APP, 'public', 'i18n');
// Default scope: the application plus the shared libraries (other applications have their own bundles).
const targets = pathArg ? [path.resolve(ROOT, pathArg)] : [APP, ...LIBRARIES].map((d) => path.join(PROJECTS, d)).filter((d) => fs.existsSync(d));

const SKIP_DIR = /[\\/](node_modules|dist|\.angular|gallery|harness|testing)([\\/]|$)/;
const SKIP_FILE = /(\.spec|\.seed|\.seed\.generated|\.mock|\.testing|\.models|\.rules|\.engine|\.api|-api)\.ts$/;

function walk(dir, out = []) {
  if (SKIP_DIR.test(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(html|ts)$/.test(e.name) && !SKIP_FILE.test(e.name)) out.push(p);
  }
  return out;
}

const LETTERS = /[A-Za-z]{2,}/;
const UI_ATTRS = ['label', 'title', 'placeholder', 'description', 'aria-label', 'hint', 'emptyTitle', 'emptyText', 'body', 'heading', 'tooltip', 'matTooltip', 'confirmLabel', 'cancelLabel', 'actionLabel'];
const ATTR_RE = new RegExp(`\\s(${UI_ATTRS.join('|')})="([^"{}]*[A-Za-z]{2,}[^"{}]*)"`, 'g');
const TS_PROP_RE = /\b(label|title|message|body|description|placeholder|header|heading|hint|emptyText|emptyTitle|tooltip|text|detail|actionLabel|confirmLabel|cancelLabel|summary)\s*:\s*(['`])([A-Z][^'`]{2,})\2/g;
const TS_CALL_RE = /\.(show|success|error|warning|info|confirm|open)\(\s*(['`])([A-Z][^'`]{3,})\2/g;
const OPTIONS_RE = /\{\s*value\s*:\s*['`][^'`]+['`]\s*,\s*label\s*:\s*['`][A-Z]/g;
const KEY_RE = /['"]([a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9-]+)+)['"]\s*\|\s*transloco/g;
const KEY_CALL_RE = /\b(?:text|t)\.(?:get|translate)\(\s*['"]([a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9-]+)+)['"]/g;

function htmlHits(src) {
  const hits = [];
  const lines = src.split(/\r?\n/);
  lines.forEach((line, i) => {
    if (line.includes('i18n-ok')) return;
    let m;
    ATTR_RE.lastIndex = 0;
    while ((m = ATTR_RE.exec(line))) hits.push([i + 1, `${m[1]}="${m[2]}"`]);
    // Text nodes: text between tags that is not an interpolation or control-flow block.
    const stripped = line.replace(/\{\{(?:[^{}]|\{[^{}]*\})*\}\}/g, '').replace(/<[^>]*>/g, '\u0000').replace(/@(if|for|else|switch|case|default|empty|defer|placeholder|loading)\b[^{]*\{|\}/g, '\u0000');
    for (const chunk of stripped.split('\u0000')) {
      const s = chunk.trim();
      if (!s || !LETTERS.test(s)) continue;
      if (s.startsWith('<') || /^[\[(*#@]?[\w.-]+[\])]?\s*=/.test(s) || /^\/?>/.test(s)) continue; // tag / attribute split over lines
      if (/^[a-z][\w.]*$/.test(s) || /^[\w.$]+\(.*\)\s*[;{]?$/.test(s)) continue; // identifiers / calls left from bindings
      if (/^[a-z]\w*\s*(=|===|!==|&&|\|\|)/.test(s)) continue; // expressions split across lines
      hits.push([i + 1, s.slice(0, 80)]);
    }
    // Literal strings passed through a binding: [label]="'Save'".
    const BOUND = /\[([\w.-]+)\]="'([A-Z][^']{1,})'"/g;
    let b;
    while ((b = BOUND.exec(line))) if (UI_ATTRS.includes(b[1])) hits.push([i + 1, `[${b[1]}]="'${b[2]}'"`]);
  });
  return hits;
}

function tsHits(src) {
  const hits = [];
  src.split(/\r?\n/).forEach((line, i) => {
    if (line.includes('i18n-ok') || /^\s*(\/\/|\*|\/\*)/.test(line) || /\bimport\b|\bselector\b|\bconsole\./.test(line)) return;
    for (const re of [TS_PROP_RE, TS_CALL_RE]) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(line))) hits.push([i + 1, m[3].slice(0, 80)]);
    }
  });
  // Inline templates count as templates.
  const tpl = src.match(/template:\s*`([\s\S]*?)`/);
  if (tpl) for (const [ln, s] of htmlHits(tpl[1])) hits.push([ln, `(template) ${s}`]);
  return hits;
}

function optionHits(src) {
  const hits = [];
  src.split(/\r?\n/).forEach((line, i) => {
    OPTIONS_RE.lastIndex = 0;
    if (!line.includes('i18n-ok') && OPTIONS_RE.test(line)) hits.push([i + 1, line.trim().slice(0, 80)]);
  });
  return hits;
}

function loadBundleKeys() {
  const keys = new Set();
  const flatten = (obj, prefix) => {
    for (const [k, v] of Object.entries(obj)) {
      const key = prefix ? `${prefix}.${k}` : k;
      if (v && typeof v === 'object') flatten(v, key);
      else keys.add(key);
    }
  };
  if (!fs.existsSync(I18N)) return keys;
  for (const e of fs.readdirSync(I18N, { withFileTypes: true })) {
    if (e.isFile() && e.name === 'en-GB.json') flatten(JSON.parse(fs.readFileSync(path.join(I18N, e.name), 'utf8')), '');
    if (e.isDirectory()) {
      const f = path.join(I18N, e.name, 'en-GB.json');
      if (fs.existsSync(f)) flatten(JSON.parse(fs.readFileSync(f, 'utf8')), e.name);
    }
  }
  return keys;
}

const bundleKeys = loadBundleKeys();
const areaOf = (f) => {
  const rel = path.relative(path.join(ROOT, 'projects'), f).split(path.sep);
  if (rel[0] === APP && rel[3] === 'features') return `${APP}/features/${rel[4]}${rel[4] === 'client-record' ? '/' + rel[5] : ''}`;
  if (rel[0] === APP) return `${APP}/shell`;
  return rel[0];
};

const totals = {};
const detail = [];
for (const f of targets.flatMap((t) => walk(t))) {
  const src = fs.readFileSync(f, 'utf8');
  const text = f.endsWith('.html') ? htmlHits(src) : tsHits(src);
  const opts = f.endsWith('.ts') ? optionHits(src) : [];
  const missing = [];
  for (const re of [KEY_RE, KEY_CALL_RE]) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(src))) if (!bundleKeys.has(m[1])) missing.push(m[1]);
  }
  const a = areaOf(f);
  totals[a] ??= { text: 0, options: 0, missingKeys: 0, files: 0 };
  totals[a].text += text.length;
  totals[a].options += opts.length;
  totals[a].missingKeys += missing.length;
  totals[a].files += 1;
  if (listMode) {
    for (const [ln, s] of text) detail.push(`${path.relative(ROOT, f)}:${ln}  text     ${s}`);
    for (const [ln, s] of opts) detail.push(`${path.relative(ROOT, f)}:${ln}  options  ${s}`);
    for (const k of missing) detail.push(`${path.relative(ROOT, f)}  missing-key  ${k}`);
  }
}

// Bundle encoding: UTF-8 text read or written as Windows-1252 shows as "â€“", "Â·", "Ã©" (seen twice in migration).
const garbled = [];
(function scan(dir) {
  if (!fs.existsSync(dir)) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) scan(p);
    else if (e.name.endsWith('.json')) {
      const raw = fs.readFileSync(p);
      if (raw[0] === 0xef && raw[1] === 0xbb && raw[2] === 0xbf) garbled.push(`${path.relative(ROOT, p)}  BOM`);
      raw.toString('utf8').split('\n').forEach((l, i) => { if (/Ã|â€|Â[·£ ]/.test(l)) garbled.push(`${path.relative(ROOT, p)}:${i + 1}  ${l.trim().slice(0, 70)}`); });
    }
  }
})(I18N);

const sum = Object.values(totals).reduce((s, t) => ({ text: s.text + t.text, options: s.options + t.options, missingKeys: s.missingKeys + t.missingKeys }), { text: 0, options: 0, missingKeys: 0 });
if (jsonMode) {
  console.log(JSON.stringify({ totals, sum }, null, 1));
} else {
  if (listMode) console.log(detail.join('\n'));
  console.log('\narea'.padEnd(40) + 'text'.padStart(8) + 'options'.padStart(9) + 'missing'.padStart(9));
  for (const [a, t] of Object.entries(totals).sort()) console.log(a.padEnd(39) + String(t.text).padStart(8) + String(t.options).padStart(9) + String(t.missingKeys).padStart(9));
  console.log('TOTAL'.padEnd(39) + String(sum.text).padStart(8) + String(sum.options).padStart(9) + String(sum.missingKeys).padStart(9));
}
if (garbled.length) {
  console.log(`\nGARBLED BUNDLE TEXT (${garbled.length}) — fix the file encoding:`);
  for (const g of garbled.slice(0, 20)) console.log('  ' + g);
}
process.exitCode = sum.text + sum.options + sum.missingKeys + garbled.length > 0 ? 1 : 0;
