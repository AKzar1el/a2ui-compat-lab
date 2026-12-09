import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compareActionReports} from '../src/action-report-compare.mjs';

// Minimal synthetic saved action report; no SDK or browser dependency needed.
function savedReport() {
  const snapshot = {surfaceId: 'surface', exists: true,
    components: ['button'], data: null};
  const report = {
    schemaVersion: 1, protocol: 'v0.9', implementation: '@a2ui/web_core@0.15.0',
    fixtureSha256: 'a'.repeat(64), steps: 2, actionCount: 1, allMatch: true,
    chunkTrials: [{chunkSize: 1, chunks: 20, matches: true}],
    byteChunkTrials: [{chunkSizeBytes: 1, chunks: 24, matches: true}],
    trace: {protocol: 'v0.9', snapshots: [
      {...snapshot, index: 0, kind: 'message', actionCount: 0},
      {...snapshot, index: 1, kind: 'tap', componentId: 'button', actionCount: 1},
    ], actions: [{name: 'select', surfaceId: 'surface',
      sourceComponentId: 'button', context: {}}]},
  };
  report.unicodeFixtureSha256 = 'b'.repeat(64);
  report.unicodeTrace = structuredClone(report.trace);
  return report;
}

test('failed UTF-8 byte trials cannot contradict allMatch in either saved report', () => {
  const valid = savedReport();
  const invalid = structuredClone(valid);
  invalid.byteChunkTrials[0].matches = false;
  for (const [before, after] of [[valid, invalid], [invalid, valid], [invalid, invalid]]) {
    assert.throws(() => compareActionReports(before, after), /incomplete or inconsistent action evidence/);
  }
});

test('present byte trial evidence must be a nonempty list of passing trials', () => {
  for (const trials of [null, {}, [], [null], [{matches: 'true'}], Array(1)]) {
    const invalid = savedReport();
    invalid.byteChunkTrials = trials;
    assert.throws(() => compareActionReports(invalid, invalid), /incomplete or inconsistent action evidence/);
  }
});

test('passing byte trials and legacy reports without byte trials still compare', () => {
  const modern = savedReport();
  const legacy = structuredClone(modern);
  for (const field of ['byteChunkTrials', 'unicodeFixtureSha256', 'unicodeTrace'])
    delete legacy[field];
  assert.equal(compareActionReports(modern, structuredClone(modern)).ok, true);
  assert.equal(compareActionReports(legacy, structuredClone(legacy)).ok, true);
  assert.equal(compareActionReports(legacy, modern).ok, true);
  assert.equal(compareActionReports(legacy, modern).unicodeComparison, null);
});

test('chunk trials must describe distinct positive integer sizes and counts', () => {
  for (const [field, sizeKey] of [['chunkTrials', 'chunkSize'], ['byteChunkTrials', 'chunkSizeBytes']]) {
    const trial = {[sizeKey]: 1, chunks: 20, matches: true};
    for (const trials of [Array(1), [{matches: true}],
      [{...trial, [sizeKey]: 0}], [{...trial, [sizeKey]: 1.5}],
      [{...trial, [sizeKey]: Number.MAX_SAFE_INTEGER + 1}],
      [{...trial, chunks: 0}], [{...trial, chunks: '20'}],
      [{...trial, chunks: 2.5}], [trial, {...trial}]]) {
      const report = savedReport();
      report[field] = trials;
      assert.throws(() => compareActionReports(report, structuredClone(report)),
        /incomplete or inconsistent action evidence/, field);
    }
  }
});

test('chunk trial counts must be possible for one common input length', () => {
  for (const [field, sizeKey] of [['chunkTrials', 'chunkSize'], ['byteChunkTrials', 'chunkSizeBytes']]) {
    const report = savedReport();
    report[field] = [
      {[sizeKey]: 1, chunks: 20, matches: true},
      {[sizeKey]: 7, chunks: 3, matches: true},
      {[sizeKey]: 20, chunks: 1, matches: true},
    ];
    assert.equal(compareActionReports(report, structuredClone(report)).ok, true);
    report[field][1].chunks = 4;
    assert.throws(() => compareActionReports(report, structuredClone(report)),
      /incomplete or inconsistent action evidence/, field);
  }
});

test('Unicode-only action and state drift cannot produce an overall match', () => {
  const before = savedReport(), after = structuredClone(before);
  after.unicodeTrace.actions[0].context = {selection: 'PRIVATE_UNICODE_ACTION'};
  after.unicodeTrace.snapshots[1].data = {selection: 'PRIVATE_UNICODE_STATE'};
  const result = compareActionReports(before, after);
  assert.equal(result.ok, false);
  assert.equal(result.differingSteps, 0);
  assert.equal(result.differingActions, 0);
  assert.deepEqual(result.unicodeComparison.differences, [{index: 1, fields: ['data']}]);
  assert.deepEqual(result.unicodeComparison.changedActionIndices, [0]);
  assert.doesNotMatch(JSON.stringify(result), /PRIVATE_UNICODE_/);
});

test('partial, malformed and different Unicode evidence is refused', () => {
  const valid = savedReport();
  for (const edit of [
    r => { delete r.byteChunkTrials; },
    r => { delete r.unicodeTrace; },
    r => { delete r.unicodeFixtureSha256; },
    r => { r.unicodeFixtureSha256 = 'not-a-digest'; },
    r => { r.unicodeTrace.actions[0].sourceComponentId = 'wrong-target'; },
    r => { delete r.unicodeTrace.snapshots[0].data; },
  ]) {
    const invalid = structuredClone(valid);
    edit(invalid);
    assert.throws(() => compareActionReports(invalid, structuredClone(invalid)),
      /incomplete|inconsistent|malformed|disagrees/);
  }
  const other = structuredClone(valid);
  other.unicodeFixtureSha256 = 'c'.repeat(64);
  assert.throws(() => compareActionReports(valid, other), /different.*fixtures/i);
});
