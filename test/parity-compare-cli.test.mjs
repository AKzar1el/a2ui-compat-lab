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
  assert.equal(run(...flags, '--migration-gate').status, 0);
  assert.equal(run(...flags, '--migration-gate', '--strict').status, 2);
  assert.equal(run(...flags, '--migration-gate', '--markdown', '--json').status, 2);
  assert.equal(run(...flags, '--migration-gate', '--junit', '--markdown').status, 2);
  assert.equal(run(...flags, '--junit').status, 2);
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

test('compare-parity migration gate blocks new divergence with private aggregate diagnostics', t => {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-parity-gate-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const before = join(dir, 'before.json'), after = join(dir, 'after.json'), out = join(dir, 'gate.json');
  writeFileSync(before, JSON.stringify(report(true)));
  writeFileSync(after, JSON.stringify(report(false, '0.16.0')));
  const flags = ['--before', before, '--after', after, '--migration-gate'];
  const human = run(...flags);
  assert.equal(human.status, 1, human.stderr);
  assert.match(human.stdout, /Migration gate: BLOCKED/);
  assert.match(human.stdout, /new-cross-sdk-disagreements: 1/);
  assert.ok(!human.stdout.includes(id) && !human.stdout.includes(digest) && !human.stdout.includes(dir));
  const result = run(...flags, '--json', '--out', out);
  assert.equal(result.status, 1, result.stderr);
  const review = JSON.parse(result.stdout);
  assert.deepEqual(readFileSync(out, 'utf8') && JSON.parse(readFileSync(out, 'utf8')), review);
  assert.deepEqual(review.migrationGate, {ok: false, blockers: [
    {reason: 'new-cross-sdk-disagreements', count: 1},
    {reason: 'web-core-away-from-reference', count: 1},
  ]});
  assert.equal(run(...flags, '--out', out).status, 2);
  const invalidOut = join(dir, 'invalid.json');
  writeFileSync(after, JSON.stringify(report(false)).replace('"reportVersion":1', '"reportVersion":1,"reportVersion":1'));
  assert.equal(run(...flags, '--out', invalidOut).status, 2);
  assert.equal(existsSync(invalidOut), false);
});

test('compare-parity exposes privacy-reduced Markdown and CI JUnit migration reports', t => {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-parity-formats-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const before = join(dir, 'before.json'), after = join(dir, 'after.json');
  writeFileSync(before, JSON.stringify(report(false)));
  writeFileSync(after, JSON.stringify(report(true, 'private-sdk-label')));
  const flags = ['--before', before, '--after', after];
  const md = join(dir, 'gate.md'), xml = join(dir, 'gate.xml');
  const safe = result => {
    for (const secret of [id, digest, 'private-sdk-label', dir])
      assert.ok(!result.stdout.includes(secret), 'unexpected input evidence in output');
  };
  const pass = run(...flags, '--migration-gate', '--markdown', '--out', md);
  assert.equal(pass.status, 0, pass.stderr);
  assert.match(pass.stdout, /Migration gate: PASS/);
  assert.match(pass.stdout, /Resolved disagreements \| 1/);
  assert.equal(readFileSync(md, 'utf8'), pass.stdout);
  safe(pass);
  const strict = run(...flags, '--strict', '--markdown');
  assert.equal(strict.status, 1, strict.stderr);
  assert.match(strict.stdout, /DRIFT/);
  assert.ok(!strict.stdout.includes('Migration gate:'));
  safe(strict);
  const junit = run(...flags, '--migration-gate', '--junit', '--out', xml);
  assert.equal(junit.status, 0, junit.stderr);
  assert.match(junit.stdout, /name="A2UI cross-SDK parity migration"/);
  assert.match(junit.stdout, /tests="1" failures="0" errors="0" skipped="0"/);
  assert.ok(!junit.stdout.includes('<failure'));
  assert.equal(readFileSync(xml, 'utf8'), junit.stdout);
  safe(junit);
  assert.equal(run(...flags, '--migration-gate', '--junit', '--out', xml).status, 2);
  assert.equal(readFileSync(xml, 'utf8'), junit.stdout);
  writeFileSync(before, JSON.stringify(report(true)));
  writeFileSync(after, JSON.stringify(report(false, 'private-sdk-label')));
  for (const format of ['--markdown', '--junit']) {
    const blocked = run(...flags, '--migration-gate', format);
    assert.equal(blocked.status, 1, blocked.stderr);
    assert.match(blocked.stdout, /new-cross-sdk-disagreements/);
    assert.match(blocked.stdout, /web-core-away-from-reference/);
    if (format === '--junit') {
      assert.match(blocked.stdout, /tests="1" failures="1"/);
      assert.match(blocked.stdout, /<failure message="Migration gate blocked">/);
    } else assert.match(blocked.stdout, /Migration gate: BLOCKED/);
    safe(blocked);
  }
  writeFileSync(after, '{"reportVersion":1,"reportVersion":1}');
  const invalidOut = join(dir, 'invalid.xml');
  const invalid = run(...flags, '--migration-gate', '--junit', '--out', invalidOut);
  assert.equal(invalid.status, 2);
  assert.equal(existsSync(invalidOut), false);
  assert.equal(invalid.stdout, '');
});
