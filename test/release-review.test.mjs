import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtempSync, writeFileSync, readFileSync, rmSync, truncateSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {reviewReleaseReport} from '../src/release-review.mjs';

const cli = fileURLToPath(new URL('../src/release-review.mjs', import.meta.url));
const row = (id, expected, observed, failureKind) => ({id, expected, observed, failureKind,
  packages: {'@a2ui/react': '0.14.0', '@a2ui/web_core': '0.14.0', 'private-package': '1.2.3'},
  matchesExpectation: expected === observed, diagnostic: ['private-registry.example'],
  nextAction: 'private-action'});
const report = (...rows) => ({reportVersion: 1, kind: 'published-package-resolution',
  rows, ok: rows.every(r => r.matchesExpectation)});
const match = () => report(row('private-id', 'resolves', 'resolves', null),
  row('known-conflict', 'ERESOLVE', 'ERESOLVE', 'dependency-conflict'));
const mixed = () => report(row('private-id', 'resolves', 'resolves', null),
  row('improved', 'ERESOLVE', 'resolves', null),
  row('regressed', 'resolves', 'ERESOLVE', 'dependency-conflict'),
  row('network', 'ERESOLVE', 'infrastructure-error', 'registry-or-network'),
  row('install', 'resolves', 'install-error', 'other-npm-error'));

function withInput(contents, run) {
  const root = mkdtempSync(join(tmpdir(), 'a2ui-release-review-test-'));
  const path = join(root, 'private-path.json');
  try {
    writeFileSync(path, contents);
    run(path);
  } finally { rmSync(root, {recursive: true, force: true}); }
}
const invoke = (path, ...args) => spawnSync(process.execPath, [cli, '--input', path, ...args], {encoding: 'utf8'});

test('distinguishes matches, improvements, regressions and inconclusive outcomes', () => {
  const result = reviewReleaseReport(mixed());
  assert.deepEqual([result.caseCount, result.matched, result.improved, result.regressed, result.inconclusive, result.ok],
    [5, 1, 1, 1, 2, false]);
  assert.equal(result.inconclusiveReasons['registry-or-network'], 1);
  assert.equal(result.inconclusiveReasons['other-npm-error'], 1);
  assert.equal(reviewReleaseReport(match()).ok, true);
});

test('rejects invalid case metadata and inconsistent recorded verdicts', () => {
  const bad = [{...match(), kind: 'other'}, report(), report(...match().rows, match().rows[0]),
    {...match(), ok: false}, report({...match().rows[0], matchesExpectation: false}),
    report({...match().rows[0], failureKind: 'timeout'}),
    report({...match().rows[0], observed: 'install-error', matchesExpectation: false, failureKind: 'timeout'}),
    report({...match().rows[0], observed: ['infrastructure-error'], matchesExpectation: false, failureKind: 'timeout'}),
    report({...match().rows[0], packages: {'@a2ui/react': '0.14.0'}})];
  for (const value of bad) assert.throws(() => reviewReleaseReport(value));
});

test('CLI returns 0/1 for review results, suppresses identifiers and preserves input', () => {
  for (const [value, status] of [[match(), 0], [mixed(), 1]]) {
    const input = JSON.stringify(value);
    withInput(input, path => {
      const result = invoke(path, '--strict');
      assert.equal(result.status, status, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), reviewReleaseReport(value));
      assert.equal(result.stderr, '');
      assert.doesNotMatch(result.stdout, /private-|known-conflict|@a2ui|1\.2\.3/);
      assert.equal(readFileSync(path, 'utf8'), input);
      assert.equal(invoke(path).status, 0);
    });
  }
});

test('CLI rejects ambiguous, invalid, oversized evidence and invalid arguments without leaking contents', () => {
  for (const input of ['{"private-key":1,"private-key":2}', '{"private-secret":',
    Buffer.from([0xff]), '\ufeff' + JSON.stringify(match()), JSON.stringify(match()).replace('"ok":true', '"ok":true,"ok":true')]) {
    withInput(input, path => {
      const result = invoke(path, '--strict');
      assert.equal(result.status, 2);
      assert.equal(result.stdout, '');
      assert.doesNotMatch(result.stderr, /private-/);
    });
  }
  withInput('{}', path => {
    assert.equal(invoke(path, '--bogus').status, 2);
    truncateSync(path, 8 * 1024 * 1024 + 1);
    assert.equal(invoke(path).status, 2);
  });
});

test('rejects contradictory definitive runner telemetry in archived evidence', () => {
  const clean = {exitCode: 0, signal: null, errorCode: null, npmErrorCode: null};
  const success = {...match().rows[0], ...clean};
  const conflict = {...match().rows[1], ...clean, exitCode: 1, npmErrorCode: 'ERESOLVE'};
  assert.equal(reviewReleaseReport(report(success, conflict)).ok, true);
  assert.equal(reviewReleaseReport(report({...conflict, npmErrorCode: null})).ok, true);
  assert.equal(reviewReleaseReport(match()).ok, true); // classification-only legacy input

  const invalid = [
    {...success, exitCode: 1},
    {...success, npmErrorCode: 'ENETUNREACH'},
    {...success, signal: 'SIGTERM'},
    {...success, errorCode: 'ETIMEDOUT'},
    {...success, exitCode: null},
    {...success, exitCode: '0'},
    {...conflict, exitCode: 0},
    {...conflict, npmErrorCode: 'E403'},
    {...conflict, signal: 'SIGTERM'},
    {...conflict, errorCode: 'ETIMEDOUT'},
    {...conflict, exitCode: -1},
    {...match().rows[0], exitCode: 0},
  ];
  for (const value of invalid) {
    assert.throws(() => reviewReleaseReport(report(value)), /Inconsistent release report runner evidence/);
  }
  withInput(JSON.stringify(report({...success, npmErrorCode: 'PRIVATE_SENTINEL'})), path => {
    const result = invoke(path, '--strict', '--review-rows');
    assert.equal(result.status, 2, result.stderr);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /Inconsistent release report runner evidence/);
    assert.doesNotMatch(result.stderr, /PRIVATE_SENTINEL|private-path/);
  });
});
