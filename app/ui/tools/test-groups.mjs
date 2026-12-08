#!/usr/bin/env node
/**
 * Lead test gate for an app: runs the spec files in groups, one process per group, one group at a time.
 *
 * Why: the Angular unit-test builder runs every spec file of a single `ng test` in one shared context. Run all at once,
 * feature specs can leave shared state behind and exhaust memory (seen in the PMS UI, 7 Oct 2026: 36 failures in a full
 * run, none when the same files run in groups). Each feature builder runs its own group; this runs them all.
 *
 *   node tools/test-groups.mjs --app studio            # every group
 *   node tools/test-groups.mjs --app studio --only libraries,app
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const app = opt('app') ?? 'studio';
const only = opt('only')?.split(',');
const src = `projects/${app}/src`;

const groups = [
  ['libraries', [`${src}/libraries.spec.ts`]],
  ['app', [`${src}/app/**/*.spec.ts`, `!${src}/app/features/**`]],
];
const featuresDir = join(src, 'app', 'features');
for (const d of existsSync(featuresDir) ? readdirSync(featuresDir, { withFileTypes: true }) : []) {
  if (d.isDirectory()) groups.push([d.name, [`${src}/app/features/${d.name}/**/*.spec.ts`]]);
}

// Guard (26 Oct 2026): every spec file at the app's src root must belong to a group. Feature folders are picked up
// above; root files are listed by hand, and three of them sat outside every group unnoticed. Fail loudly instead.
const listed = new Set(groups.flatMap(([, ps]) => ps));
const orphans = readdirSync(src).filter((f) => f.endsWith('.spec.ts') && !listed.has(`${src}/${f}`));
if (orphans.length) {
  console.error(`FAIL  root spec file(s) in no group: ${orphans.join(', ')} — add them to a group in tools/test-groups.mjs`);
  process.exit(1);
}

function hasSpec(dir) {
  if (!existsSync(dir)) return false;
  return readdirSync(dir, { withFileTypes: true }).some((e) => (e.isDirectory() ? hasSpec(join(dir, e.name)) : e.name.endsWith('.spec.ts')));
}

const results = [];
for (const [name, patterns] of groups) {
  if (only && !only.includes(name)) continue;
  const dir = patterns[0].replace(/\/\*\*.*$/, '');
  if (dir !== patterns[0] && !hasSpec(dir)) { console.log(`SKIP  ${name.padEnd(12)} no specs yet`); continue; }
  const include = patterns.filter((p) => !p.startsWith('!')).flatMap((p) => ['--include', p]);
  const exclude = patterns.filter((p) => p.startsWith('!')).flatMap((p) => ['--exclude', p.slice(1)]);
  const started = Date.now();
  const run = spawnSync('npx', ['ng', 'test', app, '--watch=false', ...include, ...exclude], { encoding: 'utf8', shell: true });
  const out = `${run.stdout ?? ''}${run.stderr ?? ''}`;
  const tests = out.match(/Tests\s+(.*)\n/)?.[1]?.trim() ?? 'no summary';
  const failed = out.split('\n').filter((l) => /^\s+×/.test(l)).map((l) => l.trim());
  results.push({ name, ok: run.status === 0, tests, secs: Math.round((Date.now() - started) / 1000), failed });
  console.log(`${run.status === 0 ? 'PASS' : 'FAIL'}  ${name.padEnd(12)} ${tests}  (${Math.round((Date.now() - started) / 1000)} s)`);
  for (const f of failed) console.log(`      ${f}`);
  if (run.status !== 0 && failed.length === 0) console.log(out.split('\n').slice(-25).join('\n'));
}
const bad = results.filter((r) => !r.ok);
console.log(bad.length ? `\n${bad.length} group(s) failed: ${bad.map((r) => r.name).join(', ')}` : '\nAll groups passed.');
process.exit(bad.length ? 1 : 0);
