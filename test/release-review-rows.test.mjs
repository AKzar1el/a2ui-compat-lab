import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {reviewReleaseReport} from '../src/release-review.mjs';

const cli = fileURLToPath(new URL('../src/release-review.mjs', import.meta.url));
const fixture = name => fileURLToPath(new URL('../examples/release-review/' + name + '.json', import.meta.url));
const load = name => JSON.parse(readFileSync(fixture(name), 'utf8'));
const invoke = (name, ...flags) => spawnSync(process.execPath, [cli, '--input', fixture(name), ...flags],
  {encoding: 'utf8', timeout: 30000});

test('opt-in review rows locate only nonmatching outcomes without copying private data', () => {
  const report = load('mixed');
  const normal = reviewReleaseReport(report);
  const detailed = reviewReleaseReport(report, {includeReviewRows: true});
  const expected = report.rows.flatMap((row, index) => {
    if (row.matchesExpectation) return [];
    if (row.observed === 'resolves') return [{row: index + 1, outcome: 'improved',
      reason: 'new-resolution', action: 'review-baseline-improvement'}];
    if (row.observed === 'ERESOLVE') return [{row: index + 1, outcome: 'regressed',
      reason: 'dependency-conflict', action: 'investigate-peer-conflict'}];
    return [{row: index + 1, outcome: 'inconclusive', reason: 'registry-or-network',
      action: 'check-registry-before-retry'}];
  });
  assert.equal(Object.hasOwn(normal, 'reviewRows'), false);
  assert.deepEqual(detailed.reviewRows, expected);
  assert.deepEqual({...detailed, reviewRows: undefined}, {...normal, reviewRows: undefined});
  assert.deepEqual(reviewReleaseReport(load('matching'), {includeReviewRows: true}).reviewRows, []);
  assert.doesNotMatch(JSON.stringify(detailed), /demo-|@a2ui|9[0-3]\.0\.0|ENETUNREACH/);
});

test('opt-in CLI preserves strict, advisory and invalid-evidence exit contracts', () => {
  const result = invoke('mixed', '--strict', '--review-rows');
  assert.equal(result.status, 1, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), reviewReleaseReport(load('mixed'), {includeReviewRows: true}));
  const advisory = invoke('mixed', '--review-rows');
  assert.equal(advisory.status, 0, advisory.stderr);
  assert.equal(advisory.stdout, result.stdout);
  const matching = invoke('matching', '--review-rows', '--strict');
  assert.equal(matching.status, 0, matching.stderr);
  assert.deepEqual(JSON.parse(matching.stdout).reviewRows, []);
  for (const invalid of [invoke('missing-report', '--review-rows'),
    invoke('mixed', '--review-rows', '--review-rows'), invoke('mixed', '--review-rows', '--unknown')]) {
    assert.equal(invalid.status, 2);
    assert.equal(invalid.stdout, '');
  }
});

test('every inconclusive reason maps to a fixed action without trusting recorded nextAction', () => {
  const cases = [
    ['infrastructure-error', 'timeout', 'retry-when-runner-ready'],
    ['infrastructure-error', 'interrupted', 'retry-when-runner-ready'],
    ['infrastructure-error', 'runner-failure', 'check-runner-health'],
    ['infrastructure-error', 'unknown-runner-state', 'check-runner-health'],
    ['infrastructure-error', 'contradictory-runner-state', 'check-runner-health'],
    ['infrastructure-error', 'invalid-resolution-evidence', 'verify-lockfile-evidence'],
    ['infrastructure-error', 'registry-or-network', 'check-registry-before-retry'],
    ['install-error', 'ambiguous-npm-error', 'inspect-npm-error'],
    ['install-error', 'other-npm-error', 'inspect-npm-error'],
  ];
  const sample = load('mixed').rows[0];
  const rows = cases.map(([observed, failureKind], index) => ({
    ...sample, id: 'secret-' + index, observed, failureKind, matchesExpectation: false,
    nextAction: 'private untrusted instruction',
  }));
  const result = reviewReleaseReport({reportVersion: 1, kind: 'published-package-resolution', rows, ok: false},
    {includeReviewRows: true});
  assert.deepEqual(result.reviewRows, cases.map(([, reason, action], index) => ({
    row: index + 1, outcome: 'inconclusive', reason, action,
  })));
  assert.doesNotMatch(JSON.stringify(result), /secret-|private untrusted instruction/);
});
