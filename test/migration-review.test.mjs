import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compareScans} from '../src/compare.mjs';

const fingerprint = 'a'.repeat(64);

function row(id, referenceValid, webCoreValid, hash = fingerprint) {
  const result = {id, referenceValid, webCoreValid, divergent: referenceValid !== webCoreValid};
  if (hash !== null) result.fixtureSha256 = hash;
  return result;
}

function scan(rows, webCore = '0.15.0', reference = 'Ajv reference') {
  const divergenceIds = rows.filter(r => r.divergent).map(r => r.id).sort();
  return {reportVersion: 1, implementations: {webCore, reference},
    fixtureCount: rows.length, divergenceCount: divergenceIds.length, divergenceIds, rows};
}

test('migration review separates comparable SDK decision changes from confounded transitions', () => {
  const before = scan([
    row('toward', false, true), row('away', true, true),
    row('changed-input', false, true), row('legacy', false, true, null),
    row('missing-after', false, true), row('reference-only', false, true),
    row('both-decisions', false, true), row('stable', true, true),
    row('removed', false, true),
  ]);
  const after = scan([
    row('toward', false, false), row('away', true, false),
    row('changed-input', false, false, 'b'.repeat(64)), row('legacy', false, false, null),
    row('missing-after', false, false, null), row('reference-only', true, true),
    row('both-decisions', true, false), row('stable', true, true),
    row('added', false, true),
  ].reverse(), '0.16.0');
  const snapshots = structuredClone([before, after]);
  const result = compareScans(before, after);
  assert.deepEqual(result.migrationReview, {
    towardReference: ['toward'],
    awayFromReference: ['away'],
    needsEvidenceReview: [
      {id: 'both-decisions', reasons: ['reference-decision-changed']},
      {id: 'changed-input', reasons: ['fixture-fingerprint-changed']},
      {id: 'legacy', reasons: ['missing-fixture-fingerprint']},
      {id: 'missing-after', reasons: ['missing-fixture-fingerprint']},
      {id: 'reference-only', reasons: ['reference-decision-changed']},
    ],
  });
  assert.equal(result.ok, false);
  assert.deepEqual(result.addedFixtures, ['added']);
  assert.deepEqual(result.removedFixtures, ['removed']);
  assert.ok(result.resolved.includes('reference-only'));
  assert.deepEqual([before, after], snapshots);
  const reversed = compareScans(after, before);
  assert.deepEqual(reversed.migrationReview.towardReference, ['away']);
  assert.deepEqual(reversed.migrationReview.awayFromReference, ['toward']);
});

test('migration review accumulates reasons for reference drift and unchanged SDK labels', () => {
  const before = scan([row('changed', false, true, null), row('reference-only', false, true)]);
  const after = scan([row('changed', true, false), row('reference-only', true, true)],
    '0.15.0', 'Ajv changed');
  assert.deepEqual(compareScans(before, after).migrationReview, {
    towardReference: [], awayFromReference: [],
    needsEvidenceReview: [
      {id: 'changed', reasons: ['missing-fixture-fingerprint', 'reference-implementation-changed',
        'reference-decision-changed', 'sdk-label-unchanged']},
      {id: 'reference-only', reasons: ['reference-implementation-changed', 'reference-decision-changed']},
    ],
  });
  const sameLabel = compareScans(scan([row('sdk-only', false, true)]),
    scan([row('sdk-only', false, false)]));
  assert.deepEqual(sameLabel.migrationReview.needsEvidenceReview,
    [{id: 'sdk-only', reasons: ['sdk-label-unchanged']}]);
});

test('migration review keeps unchanged legacy scans and strict version drift semantics', () => {
  const before = scan([row('legacy', true, true, null)]);
  const empty = {towardReference: [], awayFromReference: [], needsEvidenceReview: []};
  const same = compareScans(before, structuredClone(before));
  assert.equal(same.ok, true);
  assert.deepEqual(same.migrationReview, empty);
  const versionOnly = compareScans(before, scan(before.rows, '0.16.0'));
  assert.equal(versionOnly.ok, false);
  assert.deepEqual(versionOnly.migrationReview, empty);
  const referenceOnly = compareScans(before, scan(before.rows, '0.15.0', 'Ajv changed'));
  assert.equal(referenceOnly.ok, false);
  assert.deepEqual(referenceOnly.migrationReview, empty);
});
