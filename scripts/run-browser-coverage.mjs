import { spawnSync } from 'node:child_process';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { summarizeBrowserCoverage } from './browser-coverage.mjs';
import { collectPassedCaptures } from './coverage-run-manifest.mjs';

const require = createRequire(import.meta.url);
const resultRoot = resolve('test-results/browser-coverage');
const outputRoot = resolve('coverage/browser');
await rm(outputRoot, { recursive: true, force: true });
await rm(resultRoot, { recursive: true, force: true });
const reportPath = resolve(resultRoot, 'run.json');
const cli = require.resolve('@playwright/test/cli');
const run = spawnSync(process.execPath, [
  // Let the same Playwright configuration discover the complete browser suite.
  cli, 'test', '--output=' + resultRoot, '--reporter=dot,json',
], {
  env: { ...process.env, PALMUI_BROWSER_COVERAGE: '1', PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath, PLAYWRIGHT_JSON_ONLY_FAILURES: 'false' },
  stdio: 'inherit',
});
if (run.error) throw run.error;
if (run.status !== 0) process.exit(run.status ?? 1);
const { paths, passed, skipped } = collectPassedCaptures(JSON.parse(await readFile(reportPath, 'utf8')));
const captures = await Promise.all(paths.map(async path => JSON.parse(await readFile(path, 'utf8'))));
const report = await summarizeBrowserCoverage(captures, resolve('dist'), outputRoot, { allowUnobserved: true });
report.testRun = { passed, skipped };
await writeFile(resolve(outputRoot, 'summary.json'), JSON.stringify(report, null, 2));
console.table(report.modules.map(row => ({ file: row.file, lines: row.lines.pct, functions: row.functions.pct, 'V8 blocks': row.v8Blocks.pct })));
if (report.unobservedModules.length) console.log('UNOBSERVED_MODULES ' + JSON.stringify(report.unobservedModules));
console.log('BROWSER_COVERAGE ' + JSON.stringify(report));
