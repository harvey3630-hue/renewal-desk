// Runs the code linter that `forge lint` uses (@forge/lint, bundled inside @forge/cli) WITHOUT logging in.
// `forge lint` itself refuses to start without a login; this script calls the same lint() function the CLI calls
// (see node_modules/@forge/cli/node_modules/@forge/bundler/out/lint.js) with client-side mode and a stub for the feature-flag service.
// Run from the project folder: node scripts/lint-offline.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'yaml';

const lintEntry = resolve('node_modules/@forge/cli/node_modules/@forge/lint/out/index.js');
const { lint, reportLintResults } = await import(pathToFileURL(lintEntry).href);

const files = readdirSync('src', { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile())
  .map((d) => join('src', d.parentPath ? d.parentPath.replace(/^.*?src[\\/]?/, '') : '', d.name).replace(/\\/g, '/'));

const manifest = parse(readFileSync('manifest.yml', 'utf8'));
const statsig = new Proxy({}, { get: (_t, prop) => (prop === 'getDeprecatedRuntimes' ? async () => [] : async () => false) });
const logger = { info: (...a) => console.log(...a) };

const results = await lint(files.map((f) => `./${f}`), manifest, 'development', logger, statsig, { linter: { mode: 'client-side' } });
const problems = results.reduce((n, r) => n + r.size(), 0);
if (problems > 0) reportLintResults(logger, results);
console.log(`files linted: ${files.length}; lint results with problems: ${problems}`);
process.exit(problems > 0 ? 1 : 0);
