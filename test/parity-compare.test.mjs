import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compareParityReports} from '../src/parity-compare.mjs';

const digest = 'a'.repeat(64);
const row = (id, pythonCoreValid, webCoreValid, referenceValid = true, fixtureSha256 = digest) => ({
  id, fixtureSha256, pythonCoreValid, webCoreValid, referenceValid,
  pythonMatchesReference: pythonCoreValid === referenceValid,
  pythonDiffersFromWebCore: pythonCoreValid !== webCoreValid,
});
const report = (rows, overrides = {}) => ({reportVersion: 1, sourceScanSha256: digest,
  pythonCoreVersion: '0.5.0', webCoreVersion: '0.15.0', referenceImplementation: 'Ajv 8 / Draft 2020-12',
  baselineMatches: rows.every(r => r.pythonMatchesReference), cases: rows.length, rows,
  crossSdkDisagreements: rows.filter(r => r.pythonDiffersFromWebCore).map(r => r.id),
  pythonReferenceMismatches: rows.filter(r => !r.pythonMatchesReference).map(r => r.id), ...overrides});

test('archived cross-SDK changes distinguish agreement from correctness', () => {
  const before = report([row('resolved', true, false), row('new', true, true),
    row('persistent', false, true), row('jointly-wrong', true, true)]);
  const after = report([row('resolved', true, true), row('new', false, true),
    row('persistent', false, true), row('jointly-wrong', false, false)],
  {pythonCoreVersion: '0.6.0', webCoreVersion: '0.16.0'});
  const comparison = compareParityReports(before, after);
  assert.deepEqual(comparison.crossSdk, {resolved: ['resolved'], newlyObserved: ['new'],
    persistent: ['persistent'], directionChanged: [], stableAgreement: ['jointly-wrong']});
  assert.deepEqual(comparison.python.awayFromReference, ['jointly-wrong', 'new']);
  assert.deepEqual(comparison.webCore, {towardReference: ['resolved'], awayFromReference: ['jointly-wrong']});
  assert.equal(comparison.comparableFixtures, 4);
  assert.equal(comparison.ok, false);
});

test('same SDK labels, changed fixture or reference evidence require review', () => {
  const before = report([row('label', true, true), row('definition', true, true),
    row('reference', true, true), row('removed', true, true)]);
  const after = report([row('label', false, true), row('definition', true, false, true, 'b'.repeat(64)),
    row('reference', true, true, false), row('added', true, true)]);
  const result = compareParityReports(before, after);
  assert.deepEqual(result.needsEvidenceReview, [
    {id: 'definition', reasons: ['fixture-fingerprint-changed', 'web-core-label-unchanged']},
    {id: 'label', reasons: ['python-label-unchanged']},
    {id: 'reference', reasons: ['reference-decision-changed']},
  ]);
  assert.deepEqual(result.addedFixtures, ['added']);
  assert.deepEqual(result.removedFixtures, ['removed']);
  assert.equal(result.comparableFixtures, 0);
  assert.deepEqual(result.crossSdk.newlyObserved, []);
  assert.equal(result.ok, false);
  const changedReference = compareParityReports(before, {...before, referenceImplementation: 'Another validator'});
  assert.equal(changedReference.comparableFixtures, 0);
  assert.equal(changedReference.needsEvidenceReview.length, 4);
});

test('exact match ignores source artifact byte differences but not provenance label or baseline drift', () => {
  const before = report([row('a', true, false), row('b', false, false)]);
  const same = compareParityReports(before, {...before, sourceScanSha256: 'b'.repeat(64)});
  assert.equal(same.ok, true);
  assert.deepEqual(same.crossSdk.persistent, ['a']);
  assert.deepEqual(same.crossSdk.stableAgreement, ['b']);
  assert.equal(compareParityReports(before, {...before, pythonCoreVersion: '0.6.0'}).ok, false);
  const baseline = report([row('control', true, true)]);
  assert.equal(compareParityReports(baseline, {...baseline, baselineMatches: false}).ok, false);
});

test('inconsistent or incomplete archived evidence cannot establish a comparison', () => {
  const valid = report([row('a', true, false)]);
  const invalid = [
    {...valid, sourceScanSha256: 'bad'}, {...valid, sourceScanSha256: digest + '\n'}, {...valid, cases: 0},
    {...valid, crossSdkDisagreements: []}, {...valid, pythonReferenceMismatches: ['a']},
    {...valid, rows: [{...valid.rows[0], pythonMatchesReference: false}]},
    {...valid, rows: [{...valid.rows[0], fixtureSha256: undefined}]},
    report([row('a', true, false), row('a', false, true)]),
    report([row('a', false, true)], {baselineMatches: true}),
  ];
  for (const malformed of invalid) assert.throws(() => compareParityReports(valid, malformed), /After parity report/);
});

test('a persistent disagreement that reverses direction is not stable', () => {
  const before = report([row('flip', false, true)]);
  const after = report([row('flip', true, false)], {pythonCoreVersion: '0.6.0', webCoreVersion: '0.16.0'});
  const result = compareParityReports(before, after);
  assert.deepEqual(result.crossSdk.directionChanged, ['flip']);
  assert.deepEqual(result.crossSdk.persistent, []);
  assert.deepEqual(result.python.towardReference, ['flip']);
  assert.deepEqual(result.webCore.awayFromReference, ['flip']);
});

test('parity migration gate allows version-only changes and resolved disagreements', () => {
  const before = report([row('resolved', true, false), row('persistent', true, false),
    row('control', true, true)]);
  const after = report([row('resolved', true, true), row('persistent', true, false),
    row('control', true, true)], {webCoreVersion: '0.16.0', baselineMatches: false});
  const result = compareParityReports(before, after, {migrationGate: true});
  assert.equal(result.ok, false);
  assert.deepEqual(result.migrationGate, {ok: true, blockers: []});
  assert.equal(result.baselineVerdictChanged, true);
  assert.equal(Object.hasOwn(compareParityReports(before, after), 'migrationGate'), false);
  assert.deepEqual(compareParityReports(before, {...before, pythonCoreVersion: '0.6.0'},
    {migrationGate: true}).migrationGate, {ok: true, blockers: []});
});

test('parity migration gate blocks jointly wrong agreement and new or reversed disagreements', () => {
  const before = report([row('joint', true, true), row('new', true, true), row('flip', true, false)]);
  const after = report([row('joint', false, false), row('new', true, false), row('flip', false, true)],
    {pythonCoreVersion: '0.6.0', webCoreVersion: '0.16.0'});
  const result = compareParityReports(before, after, {migrationGate: true});
  assert.deepEqual(result.crossSdk.stableAgreement, ['joint']);
  assert.deepEqual(result.migrationGate, {ok: false, blockers: [
    {reason: 'new-cross-sdk-disagreements', count: 1},
    {reason: 'cross-sdk-direction-changed', count: 1},
    {reason: 'python-away-from-reference', count: 2},
    {reason: 'web-core-away-from-reference', count: 2},
  ]});
});

test('parity migration gate blocks missing comparable evidence and reference changes', () => {
  const before = report([row('definition', true, true), row('reference', true, true), row('removed', true, true)]);
  const after = report([row('definition', true, true, true, 'b'.repeat(64)),
    row('reference', true, true, false), row('added', true, true)],
  {referenceImplementation: 'Different reference'});
  const result = compareParityReports(before, after, {migrationGate: true});
  assert.equal(result.comparableFixtures, 0);
  assert.deepEqual(result.migrationGate, {ok: false, blockers: [
    {reason: 'fixture-set-changed', count: 2},
    {reason: 'reference-implementation-changed', count: 1},
    {reason: 'decision-evidence-needs-review', count: 2},
  ]});
  const sameLabel = report([row('definition', true, false), row('reference', true, true), row('removed', true, true)]);
  assert.deepEqual(compareParityReports(before, sameLabel, {migrationGate: true}).migrationGate,
    {ok: false, blockers: [{reason: 'decision-evidence-needs-review', count: 1}]});
});

test('parity migration gate requires a matched starting baseline even when observations are unchanged', () => {
  const before = report([row('control', true, true)], {baselineMatches: false});
  const result = compareParityReports(before, before, {migrationGate: true});
  assert.equal(result.ok, true);
  assert.deepEqual(result.migrationGate, {ok: false, blockers: [{reason: 'before-baseline-mismatch', count: 1}]});
});
