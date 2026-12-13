import { spawnSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import ts from 'typescript';

// A reproducible mutation slice for the pure public geometry functions.
// This is not a full-package mutation score: DOM modules are not included.
const source = await readFile('dist/geometry.js', 'utf8');
const file = ts.createSourceFile('geometry.js', source, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS);
const tests = ['geometry.test.mjs', 'geometry-contract.test.mjs', 'visibility-contract.test.mjs', 'geometry-boundaries.test.mjs'];
const variants = [];
const operators = { '===': '!==', '!==': '===', '>': '>=', '>=': '>', '<': '<=', '<=': '<', '&&': '||', '||': '&&', '+': '-', '-': '+', '*': '/', '/': '*', '??': '||' };
function add(node, replacement, operator) {
  const start = node.getStart(file), end = node.getEnd(), before = source.slice(start, end);
  if (before === replacement) return;
  variants.push({ id: variants.length + 1, operator, line: file.getLineAndCharacterOfPosition(start).line + 1, start, end, before, replacement });
}
function visit(node) {
  if (ts.isBinaryExpression(node)) {
    const op = node.operatorToken.getText(file);
    if (Object.hasOwn(operators, op)) add(node.operatorToken, operators[op], 'operator:' + op);
  }
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken) add(node, node.operand.getText(file), 'remove-not');
  if (ts.isConditionalExpression(node)) {
    add(node, node.whenTrue.getText(file), 'always-true-arm');
    add(node, node.whenFalse.getText(file), 'always-false-arm');
  }
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && node.expression.expression.getText(file) === 'Math') {
    const names = { min: 'max', max: 'min', ceil: 'floor' }, name = node.expression.name.text;
    if (Object.hasOwn(names, name)) add(node.expression.name, names[name], 'math:' + name);
  }
  if (node.kind === ts.SyntaxKind.TrueKeyword) add(node, 'false', 'boolean');
  if (node.kind === ts.SyntaxKind.FalseKeyword) add(node, 'true', 'boolean');
  ts.forEachChild(node, visit);
}
visit(file);

// Never mutate the working tree or the package's actual compiled output.
const root = await mkdtemp(join(tmpdir(), 'palm-geometry-mutation-'));
const results = [];
try {
  await mkdir(join(root, 'dist'));
  await mkdir(join(root, 'tests'));
  await writeFile(join(root, 'package.json'), '{"type":"module"}\n');
  await writeFile(join(root, 'dist', 'index.js'), "export * from './geometry.js';\n");
  for (const test of tests) await copyFile(join('tests', test), join(root, 'tests', test));
  const target = join(root, 'dist', 'geometry.js');
  function run() {
    return spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...tests.map(test => join('tests', test))], { cwd: root, encoding: 'utf8', timeout: 15_000 });
  }
  await writeFile(target, source);
  const baseline = run();
  if (baseline.status !== 0 || baseline.error) throw new Error('Unmutated geometry failed: ' + (baseline.stdout || baseline.stderr || baseline.error));
  for (const variant of variants) {
    await writeFile(target, source.slice(0, variant.start) + variant.replacement + source.slice(variant.end));
    const result = run(), stdout = result.stdout ?? '';
    const failures = stdout.split('\n').filter(line => line.startsWith('not ok '));
    const status = result.error || result.signal ? 'error' : result.status === 0 ? 'survived' :
      failures.length && /AssertionError/.test(stdout) ? 'killed' :
      failures.length && /name: '(?:TypeError|RangeError|ReferenceError)'/.test(stdout) ? 'runtime_failure' : 'error';
    results.push({ ...variant, status, failures, diagnostic: status === 'error' || status === 'runtime_failure' ? stdout + (result.stderr ?? '') : undefined });
  }
} finally { await rm(root, { recursive: true, force: true }); }
const counts = Object.fromEntries(['killed', 'runtime_failure', 'survived', 'error'].map(status => [status, results.filter(result => result.status === status).length]));
const output = resolve('coverage/mutation');
await mkdir(output, { recursive: true });
await writeFile(join(output, 'geometry.json'), JSON.stringify({ scope: 'compiled geometry.js only', node: process.version, typescript: ts.version, tests, total: variants.length, counts, results }, null, 2));
console.log('GEOMETRY_MUTATION ' + JSON.stringify({ total: variants.length, ...counts }));
if (counts.error) process.exitCode = 1;
