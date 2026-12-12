import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, readdirSync, writeFileSync, rmSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const cli = fileURLToPath(new URL('../src/summary-compare.mjs', import.meta.url));
const bare = fileURLToPath(new URL('../fixtures/lifecycle-v09.jsonl', import.meta.url));
const wrapped = fileURLToPath(new URL('../examples/consumer-ci/websocket-v091.jsonl', import.meta.url));
const base = ['--before-capture', bare, '--after-format', 'websocket-frames',
  '--after-accept-v091', '--verify-chunks', '--compare-surface-targets', '--strict'];

function run(args) {
  const result = spawnSync(process.execPath, [cli, ...args], {encoding: 'utf8', timeout: 30000});
  if (result.error) throw result.error;
  return result;
}

function withDirectory(check) {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-summary-bundle-'));
  try { check(dir); } finally { rmSync(dir, {recursive: true, force: true}); }
}

function readBundle(dir) {
  assert.deepEqual(readdirSync(dir).sort(), ['comparison.json', 'comparison.md', 'comparison.xml']);
  return {
    json: JSON.parse(readFileSync(join(dir, 'comparison.json'), 'utf8')),
    markdown: readFileSync(join(dir, 'comparison.md'), 'utf8'),
    xml: readFileSync(join(dir, 'comparison.xml'), 'utf8'),
  };
}

test('one headless replay pair writes matching JSON, Markdown and JUnit evidence', () => withDirectory(dir => {
  const out = join(dir, 'reports');
  const result = run([...base, '--after-capture', wrapped, '--report-dir', out]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
  const bundle = readBundle(out);
  const control = run([...base, '--after-capture', wrapped]);
  assert.equal(control.status, 0, control.stderr);
  assert.deepEqual(bundle.json, JSON.parse(control.stdout));
  assert.equal(bundle.json.result, 'MATCH');
  assert.match(bundle.markdown, /MATCH/);
  assert.match(bundle.markdown, /Surface routing: compared/);
  assert.match(bundle.markdown, /Before: 5 events/);
  assert.match(bundle.xml, /tests="1" failures="0"/);
  assert.doesNotMatch(bundle.xml, /<failure/);
}));

test('strict drift writes all three artifacts without disclosing capture data', () => withDirectory(dir => {
  const candidate = join(dir, 'PRIVATE_CAPTURE.jsonl');
  const lines = readFileSync(wrapped, 'utf8').trimEnd().split('\n').map(JSON.parse);
  lines.splice(5, 0, {kind: 'a2ui', message: {version: 'v0.9.1',
    updateDataModel: {surfaceId: 'replay', path: '/title', value: 'PRIVATE_MODEL_VALUE'}}});
  writeFileSync(candidate, lines.map(line => JSON.stringify(line)).join('\n') + '\n');
  const out = join(dir, 'reports');
  const result = run([...base, '--after-capture', candidate, '--report-dir', out]);
  assert.equal(result.status, 1, result.stderr);
  const bundle = readBundle(out);
  assert.equal(bundle.json.result, 'DRIFT');
  assert.equal(bundle.json.afterEvents, 6);
  assert.match(bundle.markdown, /DRIFT/);
  assert.match(bundle.markdown, /stepAdded/);
  assert.match(bundle.xml, /tests="1" failures="1"/);
  assert.match(bundle.xml, /<failure message="Structural drift"/);
  assert.doesNotMatch(JSON.stringify(bundle) + result.stdout + result.stderr,
    /PRIVATE_CAPTURE|PRIVATE_MODEL_VALUE|Hello|captureSha256|__private|surfaceId/);
}));

test('coverage-only drift fails the JUnit assertion and explains the difference', () => withDirectory(dir => {
  const summary = {schemaVersion: 1, kind: 'a2ui-capture-safe-summary', protocol: 'v0.9',
    events: 1, chunksVerified: false, steps: [{index: 0, operation: 'deleteSurface',
      surfacePresent: false, componentCount: 0, actionCount: 0, actionsEmitted: 0}]};
  const before = join(dir, 'before.json');
  const after = join(dir, 'after.json');
  writeFileSync(before, JSON.stringify(summary));
  writeFileSync(after, JSON.stringify({...summary, chunksVerified: true}));
  const out = join(dir, 'reports');
  const result = run(['--before', before, '--after', after, '--report-dir', out, '--strict']);
  assert.equal(result.status, 1, result.stderr);
  const bundle = readBundle(out);
  assert.equal(bundle.json.changedSteps, 0);
  assert.equal(bundle.json.verificationCoverageChanged, true);
  assert.match(bundle.markdown, /Chunk-verification coverage changed: yes/);
  assert.match(bundle.xml, /tests="1" failures="1"/);
}));

test('invalid inputs and conflicting or existing output paths fail closed', () => withDirectory(dir => {
  const bad = join(dir, 'PRIVATE_CAPTURE.jsonl');
  writeFileSync(bad, '{"kind":"status","state":"PRIVATE_MODEL_VALUE"}\n');
  const out = join(dir, 'reports');
  let result = run([...base, '--after-capture', bad, '--report-dir', out]);
  assert.equal(result.status, 2, result.stderr);
  assert.equal(existsSync(out), false);
  assert.doesNotMatch(result.stderr, /PRIVATE_CAPTURE|PRIVATE_MODEL_VALUE/);
  const single = join(dir, 'single.json');
  result = run([...base, '--after-capture', wrapped, '--report-dir', out, '--out', single]);
  assert.equal(result.status, 2, result.stderr);
  assert.equal(existsSync(out), false);
  assert.equal(existsSync(single), false);
  writeFileSync(out, 'existing evidence');
  result = run([...base, '--after-capture', wrapped, '--report-dir', out]);
  assert.equal(result.status, 2, result.stderr);
  assert.equal(readFileSync(out, 'utf8'), 'existing evidence');
}));
