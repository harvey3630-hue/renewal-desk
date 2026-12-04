// Cross-checks manifest.yml against the code. Run from the project folder: node scripts/check-manifest.mjs
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { parse } from 'yaml';

const require = createRequire(import.meta.url);
const m = parse(readFileSync('manifest.yml', 'utf8'));
const mods = m.modules;
let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` - ${detail}` : ''}`);
  if (!ok) failures += 1;
};

// ---- actions <-> rovo:agent.actions <-> rovo:mcp.tools <-> functions <-> handler exports ----------------------------
const actionKeys = mods.action.map((a) => a.key);
const agent = mods['rovo:agent'][0];
const mcp = mods['rovo:mcp'][0];
check('exactly one rovo:mcp module (documented maximum)', mods['rovo:mcp'].length === 1);
for (const k of actionKeys) {
  check(`action "${k}" is listed in rovo:agent.actions`, agent.actions.includes(k));
  check(`action "${k}" is listed in rovo:mcp.tools`, mcp.tools.includes(k));
}
check('rovo:agent.actions has no key that is not an action', agent.actions.every((k) => actionKeys.includes(k)));
check('rovo:mcp.tools has no key that is not an action', mcp.tools.every((k) => actionKeys.includes(k)));
check('rovo:mcp.tools <= 50 entries', mcp.tools.length <= 50);

const fnByKey = new Map(mods.function.map((f) => [f.key, f]));
let indexExports = new Set();
try {
  const src = await import(pathToFileURL(resolve('src/index.js')).href);
  indexExports = new Set(Object.keys(src).filter((k) => typeof src[k] === 'function'));
  console.log(`info  src/index.js imported, function exports: ${[...indexExports].join(', ')}`);
} catch (e) {
  const text = readFileSync('src/index.js', 'utf8');
  indexExports = new Set([...text.matchAll(/export (?:const|async function|function) (\w+)/g)].map((x) => x[1]));
  console.log(`warn  could not import src/index.js (${e.message}); falling back to a source scan`);
}
const handlerOk = (key) => {
  const f = fnByKey.get(key);
  if (!f) return `no function module with key "${key}"`;
  const [file, exp] = f.handler.split('.');
  if (file !== 'index') return `handler ${f.handler} is not in src/index.js`;
  return indexExports.has(exp) ? '' : `handler ${f.handler} is not an exported function`;
};
for (const a of mods.action) {
  const problem = handlerOk(a.function);
  check(`action "${a.key}" -> function "${a.function}" -> exported handler`, problem === '', problem);
}
for (const [label, key] of [
  ['jira:globalPage resolver', mods['jira:globalPage'][0].resolver.function],
  ['scheduledTrigger function', mods.scheduledTrigger[0].function],
]) {
  const problem = handlerOk(key);
  check(`${label} "${key}" resolves to an exported handler`, problem === '', problem);
}
const usedFns = new Set([...mods.action.map((a) => a.function), mods['jira:globalPage'][0].resolver.function, mods.scheduledTrigger[0].function]);
check('every function module is referenced by something', [...fnByKey.keys()].every((k) => usedFns.has(k)));

// ---- limits from the manifest reference pages ------------------------------------------------------------------------
check('rovo:agent name <= 30 chars', agent.name.length <= 30, `${agent.name.length}`);
check('rovo:mcp name <= 30 chars', mcp.name.length <= 30, `${mcp.name.length}`);
check('agent has 3 conversationStarters', agent.conversationStarters.length === 3);
const keyRe = /^[a-zA-Z0-9_-]+$/;
const allKeys = [...mods.action, ...mods.function, agent, mcp, mods['jira:globalPage'][0], mods.scheduledTrigger[0]].map((x) => x.key);
check('all module keys match ^[a-zA-Z0-9_-]+$', allKeys.every((k) => keyRe.test(k)));
check('all module keys are unique', new Set(allKeys).size === allKeys.length);
check('action keys < 64 chars', actionKeys.every((k) => k.length < 64));
check('function keys <= 23 chars (validator rule)', mods.function.every((f) => f.key.length <= 23));
check('action descriptions <= 255 chars (validator rule)', mods.action.every((a) => a.description.trim().length <= 255));

const TYPES = ['string', 'integer', 'number', 'boolean'];
for (const a of mods.action) {
  const bad = [];
  if (!['GET', 'CREATE', 'UPDATE', 'DELETE', 'TRIGGER'].includes(a.actionVerb)) bad.push('actionVerb');
  for (const [name, i] of Object.entries(a.inputs ?? {})) {
    if (!TYPES.includes(i.type)) bad.push(`${name}.type`);
    if (typeof i.required !== 'boolean') bad.push(`${name}.required`);
    if (!i.title) bad.push(`${name}.title`);
    if (!i.description) bad.push(`${name}.description`);
  }
  check(`action "${a.key}" verb and inputs well-formed`, bad.length === 0, bad.join(', '));
}

// ---- app.rovo ---------------------------------------------------------------------------------------------------------
const rovo = m.app.rovo;
check('app.rovo present (required for rovo:mcp from 2027-01-05)', Boolean(rovo));
check('app.rovo.tag <= 8 chars', rovo.tag.length <= 8, `"${rovo.tag}" = ${rovo.tag.length}`);
check('app.rovo.description <= 100 chars', rovo.description.length <= 100, `${rovo.description.length}`);
const kw = rovo.keywords.join('').length;
check('app.rovo.keywords combined <= 50 chars', kw <= 50, `${kw}`);

// ---- permissions, resources, egress -----------------------------------------------------------------------------------
check('no external fetch declared (permissions.external absent)', !m.permissions.external);
check('scopes are the minimal set', JSON.stringify([...m.permissions.scopes].sort()) === JSON.stringify(['read:jira-work', 'storage:app', 'write:jira-work']), m.permissions.scopes.join(', '));
check('runtime is nodejs24.x', m.app.runtime.name === 'nodejs24.x');
for (const r of m.resources) check(`resource "${r.key}" path exists`, existsSync(r.path), r.path);

// ---- JSX parse-only ----------------------------------------------------------------------------------------------------
try {
  const { parse: babelParse } = require('@babel/parser');
  babelParse(readFileSync('src/frontend/index.jsx', 'utf8'), { sourceType: 'module', plugins: ['jsx'] });
  check('src/frontend/index.jsx parses as JSX', true);
} catch (e) {
  check('src/frontend/index.jsx parses as JSX', false, e.message);
}

console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
