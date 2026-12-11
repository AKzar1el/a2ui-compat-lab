import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
const id = 'private-fixture-id';
const digest = 'a'.repeat(64);
const report = (webCoreValid, webCoreVersion = '0.15.0') => ({
  reportVersion: 1, sourceScanSha256: digest, pythonCoreVersion: '0.5.0',
  webCoreVersion, referenceImplementation: 'Ajv 8 / Draft 2020-12', cases: 1,
  baselineMatches: true, crossSdkDisagreements: webCoreValid ? [] : [id],
  pythonReferenceMismatches: [], rows: [{id, fixtureSha256: digest,
    pythonCoreValid: true, webCoreValid, referenceValid: true,
    pythonMatchesReference: true, pythonDiffersFromWebCore: !webCoreValid}],
});
const run = (...args) => spawnSync(process.execPath, [cli, 'compare-parity', ...args],
  {encoding: 'utf8', timeout: 30000});

test('compare-parity CLI reports exact byte digests, drift and safe output', t => {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-parity-compare-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const before = join(dir, 'before.json'), after = join(dir, 'after.json'), out = join(dir, 'review.json');
  writeFileSync(before, JSON.stringify(report(false)));
  writeFileSync(after, JSON.stringify(report(true, '0.16.0')));
  const flags = ['--before', before, '--after', after];
  const result = run(...flags, '--strict', '--json', '--out', out);
  assert.equal(result.status, 1, result.stderr);
  const comparison = JSON.parse(result.stdout);
  assert.deepEqual(JSON.parse(readFileSync(out, 'utf8')), comparison);
  assert.deepEqual(comparison.crossSdk.resolved, [id]);
  assert.deepEqual(comparison.webCore.towardReference, [id]);
  assert.equal(comparison.beforeParitySha256, createHash('sha256').update(readFileSync(before)).digest('hex'));
  assert.equal(comparison.afterParitySha256, createHash('sha256').update(readFileSync(after)).digest('hex'));
  const human = run(...flags);
  assert.equal(human.status, 0, human.stderr);
  assert.match(human.stdout, /comparable; DRIFT/);
  assert.ok(!human.stdout.includes(id) && !human.stdout.includes(digest));
  assert.equal(run('--before', before, '--after', before, '--strict').status, 0);
  assert.equal(run(...flags, '--out', before).status, 2);
  assert.deepEqual(JSON.parse(readFileSync(before, 'utf8')), report(false));
  assert.equal(run(...flags, '--migration-gate').status, 2);
});

test('compare-parity rejects invalid byte evidence without publishing output', t => {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-parity-invalid-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const before = join(dir, 'before.json'), after = join(dir, 'after.json'), out = join(dir, 'review.json');
  writeFileSync(before, JSON.stringify(report(false)));
  writeFileSync(after, JSON.stringify(report(true)).replace('"reportVersion":1', '"reportVersion":1,"reportVersion":1'));
  const result = run('--before', before, '--after', after, '--out', out);
  assert.equal(result.status, 2);
  assert.equal(existsSync(out), false);
  assert.ok(!result.stderr.includes(after) && !result.stderr.includes(id));
});
