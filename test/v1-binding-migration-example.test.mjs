import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import * as v1 from '@a2ui/web_core/v1_0';
import {parseCapture} from '../src/v1-text-binding-preflight.mjs';

const cli = fileURLToPath(new URL('../src/v1-text-binding-preflight.mjs', import.meta.url));
const captures = new URL('../examples/v1-binding-migration/', import.meta.url);
const scopes = ['--include-input-values', '--include-event-context'];
function invoke(name, ...args) {
  const result = spawnSync(process.execPath, [
    cli, '--input', fileURLToPath(new URL(name + '.jsonl', captures)), ...args,
  ], {encoding: 'utf8', timeout: 30000, maxBuffer: 128 * 1024});
  if (result.error) throw result.error;
  assert.equal(result.stderr, '');
  assert.doesNotMatch(result.stdout, /DEMO_|demoName|demoEmail|demo@example\.invalid|formatString/);
  return result;
}

test('public v1 migration capture demonstrates optional scope coverage', () => {
  const narrow = invoke('before', '--strict');
  assert.equal(narrow.status, 1);
  assert.equal(JSON.parse(narrow.stdout).candidateCount, 2);
  const review = invoke('before', '--strict', ...scopes);
  assert.equal(review.status, 1);
  const report = JSON.parse(review.stdout);
  assert.equal(report.schemaVersion, 3);
  assert.equal(report.candidateCount, 4);
  assert.equal(report.textCandidateCount, 2);
  assert.equal(report.inputValueCandidateCount, 1);
  assert.equal(report.eventContextCandidateCount, 1);
  assert.deepEqual(report.candidateLocations, [
    {lineNumber: 2, componentIndex: 1, kind: 'path'},
    {lineNumber: 2, componentIndex: 2, kind: 'call'},
    {lineNumber: 2, componentIndex: 3, kind: 'inputValuePath'},
    {lineNumber: 2, componentIndex: 4, kind: 'buttonEventContextPath'},
  ]);
  assert.equal(report.candidateLocationsOmitted, 0);
});

test('public migrated capture has no advisory candidates with the same scopes', () => {
  const review = invoke('after', '--strict', ...scopes);
  assert.equal(review.status, 0);
  const report = JSON.parse(review.stdout);
  assert.equal(report.candidateCount, 0);
  assert.equal(report.textComponents, 3);
  assert.equal(report.inputValueComponents, 1);
  assert.equal(report.buttonEventContexts, 1);
  assert.deepEqual(report.candidateLocations, []);
});

test('public capture review produces actionable privacy-reduced Markdown', () => {
  const before = invoke('before', '--strict', ...scopes, '--markdown');
  assert.equal(before.status, 1);
  assert.match(before.stdout, /REVIEW REQUIRED/);
  assert.match(before.stdout, /Total candidate occurrences: 4/);
  assert.match(before.stdout, /Input value: review path -> @path/);
  assert.match(before.stdout, /Button event context: review nested path -> @path/);
  const after = invoke('after', '--strict', ...scopes, '--markdown');
  assert.equal(after.status, 0);
  assert.match(after.stdout, /NO CANDIDATES DETECTED/);
  assert.match(after.stdout, /Total candidate occurrences: 0/);
});

test('published v1 SDK resolves the migrated capture and dispatches its nested context', async () => {
  for (const name of ['before', 'after']) {
    const migrated = name === 'after';
    const messages = parseCapture(readFileSync(new URL(name + '.jsonl', captures)));
    const emitted = [];
    const processor = new v1.MessageProcessor([v1.basicCatalog],
      action => emitted.push(action), {validationConfig: v1.STRICT_VALIDATION});
    try {
      processor.processMessages(messages);
      const state = processor.model.getSurface('DEMO_SURFACE');
      const context = new v1.DataContext(state, '/');
      const value = (id, property) => context.resolveDynamicValue(
        state.componentsModel.get(id).properties[property]);
      assert.deepEqual(value('DEMO_NAME', 'text'),
        migrated ? 'DEMO_ADA' : {path: '/demoName'});
      assert.deepEqual(value('DEMO_GREETING', 'text'), migrated ? 'Hello DEMO_ADA' :
        {call: 'formatString', args: {value: 'Hello ${/demoName}'}});
      assert.deepEqual(value('DEMO_FIELD', 'value'),
        migrated ? 'demo@example.invalid' : {path: '/demoEmail'});
      const binder = new v1.GenericBinder(new v1.ComponentContext(state, 'DEMO_SEND'),
        v1.basicCatalog.components.get('Button').schema);
      try { await binder.snapshot.action(); } finally { binder.dispose(); }
      assert.equal(emitted.length, 1);
      assert.equal(emitted[0].name, 'DEMO_SUBMIT');
      assert.deepEqual(emitted[0].context.payload.recipient,
        migrated ? 'demo@example.invalid' : {path: '/demoEmail'});
    } finally {
      processor.model.dispose();
      processor.dispose();
    }
  }
});
