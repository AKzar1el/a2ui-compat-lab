import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync, readdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const cli = fileURLToPath(new URL('../src/summary-compare.mjs', import.meta.url));
const bare = fileURLToPath(new URL('../fixtures/lifecycle-v09.jsonl', import.meta.url));
const wrapped = fileURLToPath(new URL('../examples/consumer-ci/websocket-v091.jsonl', import.meta.url));
const opts = ['--after-format', 'websocket-frames', '--after-accept-v091'];

function compare(args) {
  const result = spawnSync(process.execPath, [cli, ...args], {encoding: 'utf8', timeout: 30000});
  if (result.error) throw result.error;
  return result;
}

test('headless WebSocket server-frame comparison matches the bare SDK replay', () => {
  const result = compare(['--before-capture', bare, '--after-capture', wrapped, ...opts,
    '--verify-chunks', '--compare-surface-targets', '--strict']);
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.result, 'MATCH');
  assert.equal(report.beforeEvents, 5);
  assert.equal(report.afterEvents, 5);
  assert.equal(report.beforeChunksVerified, true);
  assert.equal(report.afterChunksVerified, true);
  assert.equal(report.surfaceTargetsCompared, true);
  assert.doesNotMatch(result.stdout, /Hello|First|surfaceId|captureSha256|__private/);
});

test('headless WebSocket structural drift is actionable and values stay private', () => {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-websocket-summary-'));
  try {
    const lines = readFileSync(wrapped, 'utf8').trimEnd().split('\n').map(JSON.parse);
    lines.splice(5, 0, {kind: 'a2ui', message: {version: 'v0.9.1',
      updateDataModel: {surfaceId: 'replay', path: '/title', value: 'PRIVATE_WEBSOCKET_VALUE'}}});
    const candidate = join(dir, 'PRIVATE_WEBSOCKET_CAPTURE.jsonl');
    writeFileSync(candidate, lines.map(line => JSON.stringify(line)).join('\n') + '\n');
    const result = compare(['--before-capture', wrapped, '--before-format', 'websocket-frames',
      '--before-accept-v091', '--after-capture', candidate, ...opts, '--strict']);
    assert.equal(result.status, 1, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.result, 'DRIFT');
    assert.equal(report.beforeEvents, 5);
    assert.equal(report.afterEvents, 6);
    assert.ok(report.differences.some(step => step.index === 4));
    assert.doesNotMatch(result.stdout + result.stderr, /PRIVATE_WEBSOCKET/);
    assert.deepEqual(readdirSync(dir), ['PRIVATE_WEBSOCKET_CAPTURE.jsonl']);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('headless WebSocket import rejects unaccepted versions and malformed server frames', () => {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-websocket-refusal-'));
  try {
    const candidate = join(dir, 'PRIVATE_WEBSOCKET_CAPTURE.jsonl');
    const out = join(dir, 'out.json');
    const baseArgs = ['--before-capture', bare, '--after-capture', candidate, ...opts, '--out', out];
    const rejected = [
      ['--before-capture', bare, '--after-capture', wrapped, '--after-format', 'websocket-frames', '--out', out],
      ['--before-capture', bare, '--after-capture', bare, '--after-accept-v091', '--out', out],
      ['--before-capture', bare, '--after', candidate, ...opts, '--out', out],
    ];
    for (const args of rejected) {
      const result = compare(args);
      assert.equal(result.status, 2, result.stderr);
      assert.equal(result.stdout, '');
    }
    for (const malformed of [
      '{"kind":"status","state":"idle"}\n',
      '{"kind":"action","message":{"value":"PRIVATE_WEBSOCKET_VALUE"}}\n',
      '{"kind":"status","kind":"status","state":"idle"}\n',
      '{"kind":"status","state":"PRIVATE_WEBSOCKET_VALUE"}\n',
      '{"kind":"a2ui","message":{"version":"v1.0","deleteSurface":{"surfaceId":"PRIVATE_WEBSOCKET_VALUE"}}}\n',
      '{"kind":"status","state":"idle"}',
    ]) {
      writeFileSync(candidate, malformed);
      const result = compare(baseArgs);
      assert.equal(result.status, 2, result.stderr);
      assert.equal(result.stdout, '');
      assert.doesNotMatch(result.stderr, /PRIVATE_WEBSOCKET/);
      assert.deepEqual(readdirSync(dir), ['PRIVATE_WEBSOCKET_CAPTURE.jsonl']);
    }
  } finally { rmSync(dir, {recursive: true, force: true}); }
});
