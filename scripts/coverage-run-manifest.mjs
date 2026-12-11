import { resolve } from 'node:path';

/** A successful coverage run must account for each passing test separately. */
export function collectPassedCaptures(report) {
  const paths = [], seen = new Set();
  let skipped = 0;
  if (report.errors?.length) throw new Error('Test run contains errors');
  function visit(suite) {
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests) {
        if (test.status === 'skipped') { skipped++; continue; }
        const result = test.results[0];
        if (test.status !== 'expected' || test.expectedStatus !== 'passed' || test.results.length !== 1 || result?.status !== 'passed') {
          throw new Error('Coverage test is not a single successful attempt: ' + spec.title);
        }
        const captures = (result.attachments ?? []).filter(entry => entry.name === 'palmui-browser-coverage');
        if (captures.length !== 1 || typeof captures[0].path !== 'string' || !captures[0].path) {
          throw new Error('Expected exactly one coverage attachment: ' + spec.title);
        }
        const path = resolve(captures[0].path);
        if (seen.has(path)) throw new Error('Duplicate coverage attachment: ' + path);
        seen.add(path); paths.push(path);
      }
    }
    for (const child of suite.suites ?? []) visit(child);
  }
  for (const suite of report.suites) visit(suite);
  if (!paths.length) throw new Error('No successful coverage captures');
  if (paths.length !== report.stats.expected || skipped !== report.stats.skipped || report.stats.unexpected !== 0 || report.stats.flaky !== 0) {
    throw new Error('Coverage run has inconsistent test totals');
  }
  return { paths, passed: paths.length, skipped };
}
