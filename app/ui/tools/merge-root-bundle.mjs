#!/usr/bin/env node
/**
 * Builds an application's root UI-text bundle `projects/<app>/public/i18n/en-GB.json` from its fragments in
 * `public/i18n/_root/` (common, wc, val, nav-<area>). One fragment per owner, so parallel work never edits
 * the same file. Fails on a key defined twice.
 *
 *   node tools/merge-root-bundle.mjs                    every application that has public/i18n/_root
 *   node tools/merge-root-bundle.mjs --app studio one application (or WC_APP=studio)
 *
 * Runs before build, serve and test (package.json scripts). eMACH PMS, 6 Oct 2026: parameterised by
 * application (was hard-coded to partner-portal). See docs/dev/TOOLS.md.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');
const PROJECTS = path.join(ROOT, 'projects');
const argv = process.argv.slice(2);
const appArg = argv.includes('--app') ? argv[argv.indexOf('--app') + 1] : process.env.WC_APP;
const apps = appArg
  ? [appArg]
  : fs.readdirSync(PROJECTS).filter((d) => fs.existsSync(path.join(PROJECTS, d, 'public', 'i18n', '_root')));
if (!apps.length) throw new Error('No application with public/i18n/_root found under projects/.');

function merge(into, from, trail, file) {
  for (const [k, v] of Object.entries(from)) {
    const at = trail ? `${trail}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if (into[k] !== undefined && (typeof into[k] !== 'object' || into[k] === null)) throw new Error(`${at} defined twice (${file})`);
      into[k] ??= {};
      merge(into[k], v, at, file);
    } else {
      if (into[k] !== undefined) throw new Error(`${at} defined twice (${file})`);
      into[k] = v;
    }
  }
}

for (const app of apps) {
  const DIR = path.join(PROJECTS, app, 'public', 'i18n');
  const FRAG = path.join(DIR, '_root');
  if (!fs.existsSync(FRAG)) throw new Error(`${app}: no fragments folder ${path.relative(ROOT, FRAG)}`);
  const out = {};
  const files = fs.readdirSync(FRAG).filter((n) => n.endsWith('.json')).sort();
  for (const f of files) {
    merge(out, JSON.parse(fs.readFileSync(path.join(FRAG, f), 'utf8').replace(/^﻿/, '')), '', `${app}/${f}`);
  }
  fs.writeFileSync(path.join(DIR, 'en-GB.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(`i18n root bundle (${app}): ${files.length} fragments merged`);
  // A second UI language (Insights, 26 Nov 2026: Arabic) keeps its fragments in `_root/<lang>/`, one per en-GB fragment,
  // merged to `public/i18n/<lang>.json`. A key missing in the language falls back to English at run time.
  for (const lang of fs.readdirSync(FRAG, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)) {
    const lout = {};
    const lfiles = fs.readdirSync(path.join(FRAG, lang)).filter((n) => n.endsWith('.json')).sort();
    for (const f of lfiles) merge(lout, JSON.parse(fs.readFileSync(path.join(FRAG, lang, f), 'utf8').replace(/^﻿/, '')), '', `${app}/${lang}/${f}`);
    fs.writeFileSync(path.join(DIR, `${lang}.json`), JSON.stringify(lout, null, 2) + '\n');
    console.log(`i18n root bundle (${app}, ${lang}): ${lfiles.length} fragments merged`);
  }
}
