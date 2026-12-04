// Experiment: run the Forge CLI's own webpack bundler on src/index.js without logging in (what `forge deploy` does before upload).
// Output goes to the folder named by TEMP/TMP (set it to a scratch folder before running).
// Run from the project folder: node scripts/try-bundle.mjs
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const nested = (pkg) => pathToFileURL(resolve(`node_modules/@forge/cli/node_modules/@forge/${pkg}/out/index.js`)).href;
const bundler = await import(nested('bundler'));
const shared = await import(nested('cli-shared'));

const logger = new Proxy({}, { get: () => (...a) => console.log('[logger]', ...a) });
// The real provider downloads the Forge runtime wrapper; a stub is enough to see whether our code bundles.
const stubScript = { script: '/* stub */', source: 'stub', version: '0' };
const wrapperProvider = { getNodeRuntimeWrapper: async () => stubScript, getNodeRuntimeLoader: async () => stubScript };
const configReader = new shared.ConfigFile(new shared.FileSystemReader(), new shared.FileSystemWriter());
const nodeBundler = bundler.getNodeBundler(logger, wrapperProvider, configReader);

const result = await nodeBundler.bundle({
  appDirectory: process.cwd(),
  entryPoints: bundler.getEntryPoints([{ module: 'index', func: 'listUpcomingRenewals' }]),
});
console.log('bundle output dir:', result.outputDir);
console.log('metadata:', JSON.stringify({ ...result.metadata, dependencies: [...(result.metadata?.dependencies ?? [])], sdkImports: [...(result.metadata?.sdkImports ?? [])] }));
