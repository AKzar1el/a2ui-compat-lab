import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const cli = fileURLToPath(new URL('../src/v1-text-binding-preflight.mjs', import.meta.url));
const captures = new URL('../examples/v1-binding-migration/', import.meta.url);
const fixture = name => fileURLToPath(new URL(name + '.jsonl', captures));
const allScopes = ['--include-input-values', '--include-event-context'];
function invoke(input, ...args) {
  const result = spawnSync(process.execPath, [cli, '--input', input, ...args], {
    encoding: 'utf8', timeout: 20000, maxBuffer: 128 * 1024,
  });
  if (result.error) throw result.error;
  assert.equal(result.signal, null);
  return result;
}
function assertPrivate(output) {
  assert.doesNotMatch(output, /DEMO_|demoName|demoEmail|demo@example\.invalid|formatString|PRIVATE-/);
}

test('JUnit all-scope review identifies three failed scopes, not four failed tests', () => {
  const result = invoke(fixture('before'), '--strict', '--junit', ...allScopes);
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stderr, '');
  assert.match(result.stdout, /^<\?xml version="1.0" encoding="UTF-8"\?>\n/);
  assert.match(result.stdout, /<testsuites tests="3" failures="3" errors="0" skipped="0">/);
  assert.match(result.stdout, /name="Text\.text"><failure message="Review required">2 possible/);
  assert.match(result.stdout, /name="Input values"><failure message="Review required">1 possible/);
  assert.match(result.stdout, /name="Button event context"><failure message="Review required">1 possible/);
  assert.equal((result.stdout.match(/<testcase /g) ?? []).length, 3);
  assert.equal((result.stdout.match(/<failure /g) ?? []).length, 3);
  assert.match(result.stdout, /<\/testsuite>\n<\/testsuites>\n$/);
  assertPrivate(result.stdout);
});

test('migrated fixture passes all three selected JUnit scopes', () => {
  const result = invoke(fixture('after'), '--strict', '--junit', ...allScopes);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.match(result.stdout, /<testsuites tests="3" failures="0" errors="0" skipped="0">/);
  assert.doesNotMatch(result.stdout, /<failure |<skipped /);
  assertPrivate(result.stdout);
});

test('uninspected scopes are skipped, not falsely marked passing', () => {
  for (const [flags, failures, skipped] of [
    [[], 1, 2],
    [['--include-input-values'], 2, 1],
    [['--include-event-context'], 2, 1],
  ]) {
    const result = invoke(fixture('before'), '--strict', '--junit', ...flags);
    assert.equal(result.status, 1, result.stderr);
    assert.ok(result.stdout.includes('tests="3" failures="' + failures +
      '" errors="0" skipped="' + skipped + '"'));
    assert.equal((result.stdout.match(/<skipped /g) ?? []).length, skipped);
    assert.match(result.stdout, /name="Text\.text"><failure message="Review required">2 possible/);
    assertPrivate(result.stdout);
  }
  const clean = invoke(fixture('after'), '--strict', '--junit');
  assert.equal(clean.status, 0, clean.stderr);
  assert.match(clean.stdout, /<testsuites tests="3" failures="0" errors="0" skipped="2">/);
});

test('JUnit requires strict mode and excludes competing or repeated format flags', () => {
  for (const flags of [
    ['--junit'], ['--strict', '--junit', '--markdown'],
    ['--strict', '--markdown', '--junit'], ['--strict', '--junit', '--junit'],
  ]) {
    const result = invoke(fixture('after'), ...flags);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /Usage:/);
    assertPrivate(result.stderr);
  }
});

test('JUnit output is exclusive, and invalid input emits no misleading test report', () => {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-v1-junit-'));
  const input = join(dir, 'PRIVATE-CAPTURE.jsonl');
  const output = join(dir, 'PRIVATE-REPORT.xml');
  try {
    const result = invoke(fixture('before'), '--strict', '--junit', ...allScopes, '--out', output);
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stdout, '');
    const report = readFileSync(output, 'utf8');
    assert.match(report, /<testsuites tests="3" failures="3" errors="0" skipped="0">/);
    assertPrivate(report);
    const collision = invoke(fixture('after'), '--strict', '--junit', '--out', output);
    assert.equal(collision.status, 2);
    assert.equal(readFileSync(output, 'utf8'), report);
    assertPrivate(collision.stderr);
    writeFileSync(input, 'PRIVATE-invalid\n');
    const invalid = invoke(input, '--strict', '--junit');
    assert.equal(invalid.status, 2);
    assert.equal(invalid.stdout, '');
    assertPrivate(invalid.stderr);
  } finally {
    for (const file of [input, output]) if (existsSync(file)) unlinkSync(file);
    rmdirSync(dir);
  }
});
