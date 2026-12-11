import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdtempSync, readFileSync, writeFileSync, unlinkSync, rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
const fixtures = new URL('../examples/scan-migration/', import.meta.url);
const fixture = name => fileURLToPath(new URL(name + '.json', fixtures));
const run = (...args) => {
  const result = spawnSync(process.execPath, [cli, ...args], {encoding: 'utf8', timeout: 20000});
  if (result.error) throw result.error;
  assert.equal(result.signal, null);
  return result;
};
const compare = after => ['compare', '--before', fixture('before'), '--after', after];
const gate = after => [...compare(after), '--migration-gate', '--junit'];
const privateText = /DEMO_|PRIVATE-|[a-f0-9]{64}/;

test('JUnit pass represents the advisory gate, not exact parity or fixture count', () => {
  const result = run(...gate(fixture('after-improvement')));
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.match(result.stdout, /^<\?xml version="1.0" encoding="UTF-8"\?>\n/);
  assert.match(result.stdout, /<testsuites tests="1" failures="0" errors="0" skipped="0">/);
  assert.equal((result.stdout.match(/<testcase /g) ?? []).length, 1);
  assert.doesNotMatch(result.stdout, /<failure |<skipped |DEMO_|[a-f0-9]{64}/);
  assert.match(result.stdout, /<\/testsuite>\n<\/testsuites>\n$/);
});

test('JUnit failure includes aggregate blocker counts only and preserves exit 1', () => {
  const result = run(...gate(fixture('after-regression')));
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stderr, '');
  assert.match(result.stdout, /<testsuites tests="1" failures="1" errors="0" skipped="0">/);
  assert.match(result.stdout, /<failure message="Migration gate blocked">new-discrepancies: 1<\/failure>/);
  assert.equal((result.stdout.match(/<failure /g) ?? []).length, 1);
  assert.doesNotMatch(result.stdout, privateText);
});

test('JUnit requires the migration gate and rejects competing formats and other verbs', () => {
  const after = fixture('after-improvement');
  for (const args of [
    [...compare(after), '--junit'],
    [...gate(after), '--strict'],
    [...gate(after), '--json'],
    [...gate(after), '--markdown'],
    [...gate(after), '--junit'],
    ['doctor', '--junit'],
  ]) {
    const result = run(...args);
    assert.equal(result.status, 2, result.stderr);
    assert.equal(result.stdout, '');
  }
});

test('JUnit multiple blockers stay one failed gate; output is exclusive and malformed input emits no XML', () => {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-scan-junit-'));
  const input = join(dir, 'PRIVATE-input.json');
  const output = join(dir, 'PRIVATE-output.xml');
  const unused = join(dir, 'PRIVATE-unused.xml');
  try {
    const after = JSON.parse(readFileSync(fixture('after-regression'), 'utf8'));
    after.rows[0].fixtureSha256 = 'd'.repeat(64);
    writeFileSync(input, JSON.stringify(after));
    const result = run(...gate(input), '--out', output);
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stdout, /failures="1"/);
    assert.match(result.stdout, /fixture-definitions-changed: 1; new-discrepancies: 1/);
    assert.equal((result.stdout.match(/<failure /g) ?? []).length, 1);
    assert.doesNotMatch(result.stdout, privateText);
    assert.equal(readFileSync(output, 'utf8'), result.stdout);
    const collision = run(...gate(fixture('after-improvement')), '--out', output);
    assert.equal(collision.status, 2);
    assert.equal(collision.stdout, '');
    assert.equal(readFileSync(output, 'utf8'), result.stdout);
    assert.doesNotMatch(collision.stderr, privateText);
    writeFileSync(input, '{"PRIVATE-invalid":');
    const invalid = run(...gate(input), '--out', unused);
    assert.equal(invalid.status, 2);
    assert.equal(invalid.stdout, '');
    assert.equal(existsSync(unused), false);
    assert.doesNotMatch(invalid.stderr, privateText);
  } finally {
    for (const file of [input, output, unused]) if (existsSync(file)) unlinkSync(file);
    rmdirSync(dir);
  }
});
