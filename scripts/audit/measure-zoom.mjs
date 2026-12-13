import { createServer } from 'node:http';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { platform, release, arch } from 'node:os';

// Diagnostic only. This does not replace or disable a Palm UI test, assert
// acceptance, or exercise a proposed production implementation.
const require = createRequire(resolve(process.cwd(), 'package.json'));
const { chromium, firefox, webkit } = require('@playwright/test');
const playwrightVersion = require('@playwright/test/package.json').version;
const args = process.argv.slice(2);
if (args.length && (args.length !== 2 || args[0] !== '--output')) {
  throw new Error('Usage: node measure-zoom.mjs [--output REPORT.json]');
}
const output = resolve(args[1] ?? 'audit-results/zoom-measurement-diagnostic.json');
const server = createServer((request, response) => {
  if (!['/ordinary', '/frame-blocked'].includes(request.url)) {
    response.writeHead(404).end();
    return;
  }
  const csp = request.url === '/frame-blocked'
    ? "default-src 'self'; frame-src 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src 'none'"
    : "default-src 'self'; frame-src 'self'; script-src 'none'; style-src 'unsafe-inline'; img-src 'none'";
  response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': csp });
  response.end('<!doctype html><meta charset="utf-8"><title>Zoom measurement diagnostic</title><style>body{margin:0}</style><body></body>');
});

async function probePage({ policy }) {
  const violations = [];
  const onViolation = event => violations.push({
    directive: event.effectiveDirective, blockedURI: event.blockedURI,
    disposition: event.disposition,
  });
  document.addEventListener('securitypolicyviolation', onViolation);
  const nextFrame = () => new Promise(resolve => requestAnimationFrame(() => resolve()));
  const number = value => Number.isFinite(value) ? value : null;
  const readDpr = frame => {
    try { return { value: number(frame.contentWindow?.devicePixelRatio), error: null }; }
    catch (error) { return { value: null, error: String(error) }; }
  };
  function node(parent, zoom = 1) {
    const element = document.createElement('div');
    element.style.cssText = 'display:block;width:80px;height:40px;box-sizing:border-box;margin:0;padding:0;border:0;zoom:' + zoom;
    parent.append(element);
    return element;
  }
  function createFixture(kind) {
    const sandbox = document.createElement('section');
    document.body.append(sandbox);
    const host = node(sandbox, kind === 'ordinary-control' ? 1 : 2);
    let wrapper = host;
    let panel;
    if (kind === 'ordinary-control') {
      panel = node(host, 2);
    } else {
      const tree = host.attachShadow({ mode: 'closed' });
      wrapper = node(tree, kind === 'fractional-closed-slot' ? 1.3 : 1.5);
      const slot = document.createElement('slot');
      wrapper.append(slot);
      panel = node(host, kind === 'fractional-closed-slot' ? 0.7 : 0.5);
      if (kind === 'hidden-transform-closed-slot') {
        wrapper.style.transform = 'translate(13px, 17px) rotate(11deg) scale(2)';
        panel.style.transform = 'scale(1.5)';
      }
      if (kind === 'fractional-closed-slot') host.style.marginLeft = '13.125px';
    }
    const content = node(panel, kind === 'ordinary-control' ? 0.5 : kind === 'fractional-closed-slot' ? 1.1 : 2);
    const expected = kind === 'ordinary-control' ? { panel: 2, content: 1 }
      : kind === 'fractional-closed-slot' ? { panel: 1.82, content: 2.002 }
      : { panel: 1.5, content: 3 };
    return { sandbox, host, wrapper, panel, content, expected };
  }
  function imagePositionSignal(element) {
    const carrier = document.createElement('span');
    carrier.style.cssText = 'all:initial;display:block;position:relative;width:0;height:0;margin:0;padding:0;border:0;overflow:hidden;visibility:hidden;pointer-events:none;contain:layout size paint style;zoom:1;transform:none';
    const images = [0, 1].map(() => {
      const img = document.createElement('img');
      img.alt = '';
      img.style.cssText = 'all:initial;display:block;position:absolute;left:0;top:0;width:1px;height:1px;margin:0;padding:0;border:0;zoom:1;transform:none';
      carrier.append(img);
      return img;
    });
    const started = performance.now();
    element.append(carrier);
    try {
      return {
        method: 'HTMLImageElement.x difference; each x is a WebIDL long',
        observations: [64, 1024, 65536].map(spacing => {
          images[1].style.left = spacing + 'px';
          const x0 = images[0].x;
          const x1 = images[1].x;
          return { spacing, x0, x1, difference: x1 - x0, ratio: (x1 - x0) / spacing };
        }),
        elapsedMs: performance.now() - started,
      };
    } finally { carrier.remove(); }
  }
  function createFrame(element) {
    const frame = document.createElement('iframe');
    frame.title = 'Temporary zoom measurement';
    frame.tabIndex = -1;
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'all:initial;display:block;position:absolute;left:0;top:0;width:1px;height:1px;margin:0;padding:0;border:0;visibility:hidden;pointer-events:none;zoom:1;transform:none';
    let loads = 0;
    const onLoad = () => { loads += 1; };
    frame.addEventListener('load', onLoad);
    const started = performance.now();
    element.append(frame);
    return {
      frame, started,
      loads: () => loads,
      remove() { frame.removeEventListener('load', onLoad); frame.remove(); },
    };
  }
  function frameDprSignal(element) {
    const referenceDpr = window.devicePixelRatio;
    const item = createFrame(element);
    try {
      const immediate = readDpr(item.frame);
      const rectangle = item.frame.getBoundingClientRect();
      const afterLayoutRead = readDpr(item.frame);
      return {
        method: 'about:blank child window DPR / owner window DPR', referenceDpr,
        immediate, immediateRatio: immediate.value === null ? null : immediate.value / referenceDpr,
        afterLayoutRead, afterLayoutRatio: afterLayoutRead.value === null ? null : afterLayoutRead.value / referenceDpr,
        frameRectangle: { width: rectangle.width, height: rectangle.height },
        synchronousLoadEvents: item.loads(), elapsedMs: performance.now() - item.started,
      };
    } finally { item.remove(); }
  }
  function describe(element) {
    const rectangle = element.getBoundingClientRect();
    return {
      width: rectangle.width, height: rectangle.height,
      offsetWidth: element.offsetWidth, offsetHeight: element.offsetHeight,
      ownComputedZoom: getComputedStyle(element).zoom,
      nativeCurrentCSSZoom: number(element.currentCSSZoom),
      assignedSlot: element.assignedSlot?.tagName ?? null,
      offsetParent: element.offsetParent?.tagName ?? null,
    };
  }
  async function dynamicFrameSignal(fixture) {
    const panelFrame = createFrame(fixture.panel);
    const contentFrame = createFrame(fixture.content);
    const dpr = window.devicePixelRatio;
    const read = () => ({ panel: readDpr(panelFrame.frame), content: readDpr(contentFrame.frame), referenceDpr: dpr });
    const rows = [];
    try {
      rows.push({ phase: 'created-immediate', expected: { panel: 1.5, content: 3 }, observation: read() });
      void fixture.panel.getBoundingClientRect();
      rows.push({ phase: 'created-after-layout-read', expected: { panel: 1.5, content: 3 }, observation: read() });
      fixture.wrapper.style.zoom = '2';
      rows.push({ phase: 'wrapper-changed-immediate', expected: { panel: 2, content: 4 }, observation: read() });
      void fixture.panel.getBoundingClientRect();
      rows.push({ phase: 'wrapper-changed-after-layout-read', expected: { panel: 2, content: 4 }, observation: read() });
      fixture.panel.style.zoom = '0.25';
      rows.push({ phase: 'panel-changed-immediate', expected: { panel: 1, content: 2 }, observation: read() });
      void fixture.panel.getBoundingClientRect();
      rows.push({ phase: 'panel-changed-after-layout-read', expected: { panel: 1, content: 2 }, observation: read() });
      await nextFrame();
      rows.push({ phase: 'panel-changed-after-animation-frame-ASYNC', expected: { panel: 1, content: 2 }, observation: read() });
      return { rows, loadEvents: { panel: panelFrame.loads(), content: contentFrame.loads() } };
    } finally { panelFrame.remove(); contentFrame.remove(); }
  }
  const cases = [];
  const pageFramesBefore = window.frames.length;
  const started = performance.now();
  try {
    for (const kind of ['ordinary-control', 'closed-slot', 'hidden-transform-closed-slot', 'fractional-closed-slot']) {
      const fixture = createFixture(kind);
      const before = {
        frames: window.frames.length, panelChildren: fixture.panel.childNodes.length,
        contentChildren: fixture.content.childNodes.length,
        activeElement: document.activeElement,
        panel: describe(fixture.panel), content: describe(fixture.content),
      };
      const mutationCounts = { childList: 0, attributes: 0, added: 0, removed: 0 };
      const consume = records => {
        for (const record of records) {
          mutationCounts[record.type] += 1;
          mutationCounts.added += record.addedNodes.length;
          mutationCounts.removed += record.removedNodes.length;
        }
      };
      const observer = new MutationObserver(consume);
      observer.observe(fixture.panel, { subtree: true, childList: true, attributes: true });
      try {
        const row = { kind, expectedFactors: fixture.expected, originalGeometry: { panel: before.panel, content: before.content }, candidates: {} };
        for (const name of ['panel', 'content']) {
          row.candidates[name] = {
            imagePositions: imagePositionSignal(fixture[name]),
            childFrameDpr: frameDprSignal(fixture[name]),
          };
        }
        const afterSync = {
          frames: window.frames.length, panelChildren: fixture.panel.childNodes.length,
          contentChildren: fixture.content.childNodes.length,
          activeElementPreserved: document.activeElement === before.activeElement,
          panel: describe(fixture.panel), content: describe(fixture.content),
        };
        row.cleanupAfterSynchronousProbes = {
          beforeFrames: before.frames, afterFrames: afterSync.frames,
          panelChildCountPreserved: before.panelChildren === afterSync.panelChildren,
          contentChildCountPreserved: before.contentChildren === afterSync.contentChildren,
          activeElementPreserved: afterSync.activeElementPreserved,
          panelGeometry: afterSync.panel, contentGeometry: afterSync.content,
        };
        if (kind === 'closed-slot') row.dynamicFrameDpr = await dynamicFrameSignal(fixture);
        consume(observer.takeRecords());
        row.observableMutationCounts = mutationCounts;
        row.framesAfterDynamicCleanup = window.frames.length;
        cases.push(row);
      } catch (error) {
        cases.push({ kind, error: String(error), stack: error.stack });
      } finally { observer.disconnect(); fixture.sandbox.remove(); }
    }
    await nextFrame();
    await nextFrame();
    return {
      policy, userAgent: navigator.userAgent, ownerDevicePixelRatio: window.devicePixelRatio,
      nativeCurrentCSSZoomInPrototype: 'currentCSSZoom' in Element.prototype,
      cases, securityPolicyViolations: violations,
      cleanup: { pageFramesBefore, pageFramesAfter: window.frames.length, bodyChildElements: document.body.childElementCount },
      diagnosticElapsedMs: performance.now() - started,
      limits: [
        'Measurements are observations, not acceptance assertions or a proposed implementation.',
        'Image coordinates are integers; ratios at finite spacing do not prove exact arbitrary zoom.',
        'Transient nodes are observable even when child counts and frames return to baseline.',
        'The animation-frame result is asynchronous and cannot satisfy the existing synchronous helper by itself.',
        'CSP observations cover these declared policies only. Timings are not controlled performance measurements.',
      ],
    };
  } finally { document.removeEventListener('securitypolicyviolation', onViolation); }
}

const report = {
  kind: 'platform-measurement-investigation', startedAt: new Date().toISOString(),
  sourceSha: process.env.GITHUB_SHA ?? null,
  node: process.version, playwright: playwrightVersion,
  os: { platform: platform(), release: release(), arch: arch() },
  normalEngineConfiguration: true, engines: [],
};
let serverStarted = false;
try {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  serverStarted = true;
  const baseURL = `http://127.0.0.1:${server.address().port}`;
  for (const [name, type] of Object.entries({ chromium, firefox, webkit })) {
    let browser;
    const engine = { name, version: null, runs: [] };
    try {
      browser = await type.launch({ headless: true });
      engine.version = browser.version();
      for (const policy of ['ordinary', 'frame-blocked']) {
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
        try {
          const page = await context.newPage();
          const frameEvents = { attached: 0, detached: 0, navigated: 0 };
          for (const [event, key] of [['frameattached', 'attached'], ['framedetached', 'detached'], ['framenavigated', 'navigated']]) {
            page.on(event, () => { frameEvents[key] += 1; });
          }
          const response = await page.goto(`${baseURL}/${policy}`);
          let evaluationDeadline;
          const result = await Promise.race([
            page.evaluate(probePage, { policy }),
            new Promise((_, reject) => {
              evaluationDeadline = setTimeout(() => reject(new Error('Diagnostic page exceeded 30 seconds')), 30_000);
            }),
          ]).finally(() => clearTimeout(evaluationDeadline));
          engine.runs.push({ ...result, cspHeader: response.headers()['content-security-policy'], frameEvents });
        } finally { await context.close(); }
      }
    } catch (error) {
      engine.error = String(error);
      engine.stack = error.stack;
      process.exitCode = 1;
    } finally {
      if (browser) await browser.close();
      report.engines.push(engine);
    }
  }
} finally {
  if (serverStarted) await new Promise(resolve => server.close(resolve));
  report.finishedAt = new Date().toISOString();
  report.complete = report.engines.length === 3 && report.engines.every(engine => !engine.error
    && engine.runs.length === 2 && engine.runs.every(run => run.cases.length === 4
      && run.cases.every(row => !row.error)));
  if (!report.complete) process.exitCode = 1;
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({ output, complete: report.complete, engines: report.engines.map(({ name, version, error }) => ({ name, version, error })) }));
}
