// Offline validation of manifest.yml with the official validator that ships inside @forge/cli (@forge/manifest).
// It is the same schema `forge lint` uses for its manifest step, but it needs no login.
// Run from the project folder: node scripts/validate-manifest.mjs
//
// Pass 1 validates manifest.yml as written.
// Pass 2 validates a copy WITHOUT app.rovo. Reason: the Forge docs require app.rovo (enforced from 2027-01-05), but the
// @forge/manifest schema published on 2026-12-04 (13.9.1) does not know the property yet and reports it as "additional
// property". Pass 2 shows that nothing else is wrong.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { parse, stringify } from 'yaml';

const require = createRequire(import.meta.url);
// Optional argument: path of another @forge/manifest install to compare against (for example the "next" channel).
const manifest = require(process.argv[2] ?? '@forge/manifest');

async function run(label, file, basic = false) {
  const result = await manifest.validate(basic, file);
  const errors = result.errors ?? [];
  console.log(`${label}: success=${result.success}, issues=${errors.length}`);
  for (const e of errors) console.log(`  - [${e.level ?? 'error'}] ${e.message}${e.reference ? ` (see ${e.reference})` : ''}`);
  return result.success;
}

const ok1 = await run('pass 1 (manifest.yml as written)', 'manifest.yml');
await run('pass 0 (basic schema, app-level fields only)', 'manifest.yml', true);

const copy = parse(readFileSync('manifest.yml', 'utf8'));
delete copy.app.rovo;
const tmp = '.manifest-without-app-rovo.tmp.yml'; // must sit next to src/ so handlers and resources resolve
writeFileSync(tmp, stringify(copy));
let ok2;
try {
  ok2 = await run('pass 2 (copy without app.rovo)', tmp);
} finally {
  rmSync(tmp, { force: true });
}
process.exit(ok2 ? 0 : 1);
void ok1;
