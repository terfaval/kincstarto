import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

// Exercise the actual TSX handlers with isolated hook state and mocked HTTP.
// This is not a React browser test and never contacts the app or Blob.
const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = readFileSync(new URL('../../src/app/admin/kiadasok/KclCloudCleanupPanel.tsx', import.meta.url), 'utf8');
const { outputText, diagnostics } = ts.transpileModule(source, {
  fileName: 'KclCloudCleanupPanel.tsx', reportDiagnostics: true,
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
});
assert.equal(diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0);
const sha = 'a'.repeat(64);
const row = { draftId: 'draft-fixture', sourcePath: 'fixture', state: 'ready', bytes: 42, detail: 'fixture' };
const inventory = { items: [], nextCursor: null, count: 1, bytes: 42, limits: { maxBytes: 1000, maxDrafts: 10 } };
const preview = { rows: [row], previewSha: sha };
const response = (body, ok = true) => ({ ok, json: async () => body });
const settle = () => new Promise(resolve => setImmediate(resolve));
function harness() {
  const state = [], calls = [], queue = [], downloads = [];
  let hook = 0;
  const React = {
    useState(initial) { const i = hook++; if (!(i in state)) state[i] = initial; return [state[i], value => { state[i] = typeof value === 'function' ? value(state[i]) : value; }]; },
    useRef(initial) { const i = hook++; if (!(i in state)) state[i] = { current: initial }; return state[i]; },
  };
  const jsx = (type, props) => ({ type, props });
  const exports = {};
  runInNewContext(outputText, { exports, Error, URLSearchParams, Blob,
    URL: { createObjectURL: () => 'blob:fixture', revokeObjectURL() {} },
    document: { createElement: () => ({ click() { downloads.push(this.download); }, remove() {} }), body: { append() {} } },
    window: { setTimeout() {} },
    require(name) {
      if (name === 'react') return React;
      if (name === 'react/jsx-runtime') return { jsx, jsxs: jsx, Fragment: Symbol('Fragment') };
      if (name.endsWith('.module.css')) return {};
      throw new Error(`Unexpected dependency ${name}`);
    },
    fetch: async (url, options) => {
      calls.push({ url, options });
      assert.ok(queue.length, `Unexpected request ${url}`);
      return queue.shift()();
    },
  });
  function render() { hook = 0; return exports.default({ mode: 'cloud' }); }
  function walk(node) { return Array.isArray(node) ? node.flatMap(walk) : node && typeof node === 'object' && node.props ? [node, ...walk(node.props.children)] : []; }
  function text(node) { return Array.isArray(node) ? node.map(text).join('') : node && typeof node === 'object' && node.props ? text(node.props.children) : typeof node === 'string' || typeof node === 'number' ? String(node) : ''; }
  const buttons = label => walk(render()).filter(n => n.type === 'button' && text(n) === label);
  function button(label) { const found = buttons(label); assert.equal(found.length, 1, label); return found[0]; }
  const refresh = 'Felhőleltár frissítése', review = 'Törlési előnézet', remove = 'Jóváhagyott felhőpéldányok ürítése';
  async function click(label) { const b = button(label); assert.equal(b.props.disabled ?? false, false, label); b.props.onClick(); await settle(); }
  async function selectProof() { const input = walk(render()).find(n => n.type === 'input' && n.props.type === 'file'); input.props.onChange({ target: { files: [{ size: 2, text: async () => '{}' }] } }); await settle(); }
  function confirm() { const inputs = walk(render()).filter(n => n.type === 'input' && n.props.type === 'checkbox'); assert.equal(inputs.length, 2); assert.ok(inputs.every(n => !n.props.checked)); for (const n of inputs) n.props.onChange({ target: { checked: true } }); }
  async function ready() { await selectProof(); assert.equal(button(review).props.disabled, true); queue.push(() => response(inventory)); await click(refresh); queue.push(() => response(preview)); await click(review); confirm(); }
  function blocked() { assert.equal(button(review).props.disabled, true); assert.equal(buttons(remove).length, 0); }
  return { calls, queue, downloads, render, text, buttons, button, click, selectProof, confirm, ready, blocked, refresh, review, remove };
}

for (const [label, failure] of [
  ['network failure', () => { throw new Error('network offline'); }],
  ['lost response body', () => ({ ok: true, json: async () => { throw new Error('body lost'); } })],
  ['server rejection', () => response({ error: 'conflict' }, false)],
  ['incomplete success response', () => response({})],
]) test(`${label} consumes approval; failed inventory cannot reopen the gate`, async () => {
  const h = harness(); await h.ready(); h.queue.push(failure); await h.click(h.remove);
  h.blocked(); assert.match(h.text(h.render()), /Az ürítés eredménye nem igazolt/);
  assert.equal(h.calls.at(-1).options.headers['X-KCL-Cleanup-Preview-Sha'], sha);
  h.queue.push(() => response({ error: 'unavailable' }, false)); await h.click(h.refresh); h.blocked();
  h.queue.push(() => response({})); await h.click(h.refresh); h.blocked();
  // Replacing a proof must not bypass the inventory gate.
  await h.selectProof(); h.blocked();
  h.queue.push(() => response(inventory)); await h.click(h.refresh);
  assert.equal(h.button(h.review).props.disabled, false);
  h.queue.push(() => response(preview)); await h.click(h.review);
  assert.equal(h.button(h.remove).props.disabled, true); h.confirm();
  assert.equal(h.button(h.remove).props.disabled, false);
});

test('new preview consumes old confirmations even on failed preview', async () => {
  const h = harness(); await h.ready();
  h.queue.push(() => response({ error: 'preview rejected' }, false)); await h.click(h.review);
  assert.equal(h.buttons(h.remove).length, 0);
  h.queue.push(() => response(preview)); await h.click(h.review);
  assert.equal(h.button(h.remove).props.disabled, true); h.confirm();
  h.queue.push(() => response(preview)); await h.click(h.review);
  assert.equal(h.button(h.remove).props.disabled, true);
});

for (const statuses of [['deleted_verified'], ['deleted_verified', 'uncertain']]) test(`receipt remains available after ${statuses.join('/')} and refresh`, async () => {
  const h = harness(); await h.ready();
  const receipt = { operationId: 'fixture-result', results: statuses.map((status, i) => ({ ...row, draftId: `fixture-${i}`, status })) };
  let resolve;
  h.queue.push(() => new Promise(r => { resolve = r; }));
  const oldClick = h.button(h.remove).props.onClick;
  oldClick(); oldClick(); // even a second invocation before rerender cannot send another delete
  await settle(); assert.equal(h.calls.filter(c => c.url.endsWith('cleanup=delete')).length, 1);
  h.blocked(); resolve(response({ receipt })); await settle();
  h.blocked(); assert.equal(h.downloads.length, 1);
  assert.match(h.text(h.render()), /Utolsó visszaigazolt ürítési válasz/);
  h.queue.push(() => response(inventory)); await h.click(h.refresh); await h.selectProof();
  h.queue.push(() => response(preview)); await h.click(h.review);
  assert.equal(h.button(h.remove).props.disabled, true);
  await h.click('Törlési nyugta letöltése'); assert.equal(h.downloads.length, 2);
});
