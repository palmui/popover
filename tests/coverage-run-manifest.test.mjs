import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { collectPassedCaptures } from '../scripts/coverage-run-manifest.mjs';

const attachment = path => ({ name: 'palmui-browser-coverage', path, contentType: 'application/json' });
const passed = path => ({ status: 'expected', expectedStatus: 'passed', results: [{ status: 'passed', attachments: [attachment(path)] }] });
const skipped = { status: 'skipped', expectedStatus: 'skipped', results: [{ status: 'skipped', attachments: [] }] };
const report = (tests, stats = { expected: tests.length, unexpected: 0, flaky: 0, skipped: 0 }) => ({
  stats, errors: [], suites: [{ title: 'suite', specs: [], suites: [{ title: 'nested', specs: tests.map((value, i) => ({ title: `case ${i}`, tests: [value] })) }] }],
});

test('all successful test cases, including nested suites, contribute one capture', () => {
  const run = report([passed('/tmp/first.json'), skipped, passed('/tmp/second.json')], { expected: 2, unexpected: 0, flaky: 0, skipped: 1 });
  run.suites.push({ title: 'other file', specs: [{ title: 'another case', tests: [passed('/tmp/third.json')] }] });
  run.stats.expected = 3;
  assert.deepEqual(collectPassedCaptures(run), { paths: ['/tmp/first.json', '/tmp/second.json', '/tmp/third.json'].map(path => resolve(path)), passed: 3, skipped: 1 });
});

test('a passing test without its own capture is a report failure', () => {
  const missing = passed('/tmp/missing.json'); missing.results[0].attachments = [{ name: 'screenshot', path: '/tmp/image.png' }];
  assert.throws(() => collectPassedCaptures(report([passed('/tmp/first.json'), missing])), /exactly one coverage attachment/);
});

test('duplicate captures cannot substitute for an unobserved test', () => {
  assert.throws(() => collectPassedCaptures(report([passed('/tmp/shared.json'), passed('/tmp/shared.json')])), /Duplicate coverage attachment/);
  const duplicate = passed('/tmp/first.json'); duplicate.results[0].attachments.push(attachment('/tmp/second.json'));
  assert.throws(() => collectPassedCaptures(report([duplicate])), /exactly one coverage attachment/);
});

test('non-file captures and unexpected or retried results are rejected', () => {
  const bodyOnly = passed('/tmp/first.json'); delete bodyOnly.results[0].attachments[0].path;
  assert.throws(() => collectPassedCaptures(report([bodyOnly])), /exactly one coverage attachment/);
  const retry = passed('/tmp/first.json'); retry.results.unshift({ status: 'failed', attachments: [] });
  assert.throws(() => collectPassedCaptures(report([retry])), /not a single successful attempt/);
  const repeatedSuccess = passed('/tmp/first.json'); repeatedSuccess.results.push({ status: 'passed', attachments: [attachment('/tmp/second.json')] });
  assert.throws(() => collectPassedCaptures(report([repeatedSuccess])), /not a single successful attempt/);
  const failure = passed('/tmp/first.json'); failure.status = 'unexpected';
  assert.throws(() => collectPassedCaptures(report([failure])), /not a single successful attempt/);
  const expectedFailure = passed('/tmp/first.json'); expectedFailure.expectedStatus = 'failed'; expectedFailure.results[0].status = 'failed';
  assert.throws(() => collectPassedCaptures(report([expectedFailure])), /not a single successful attempt/);
});

test('empty, truncated or inconsistent run reports cannot claim complete capture coverage', () => {
  assert.throws(() => collectPassedCaptures(report([])), /No successful coverage captures/);
  assert.throws(() => collectPassedCaptures(report([passed('/tmp/first.json')], { expected: 2, unexpected: 0, flaky: 0, skipped: 0 })), /inconsistent test totals/);
  assert.throws(() => collectPassedCaptures(report([passed('/tmp/first.json')], { expected: 1, unexpected: 0, flaky: 1, skipped: 0 })), /inconsistent test totals/);
  assert.throws(() => collectPassedCaptures({ ...report([passed('/tmp/first.json')]), errors: [{ message: 'worker failure' }] }), /Test run contains errors/);
});
