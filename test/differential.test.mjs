import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluate, checkBaseline, getBaseline, getCases} from '../src/differential.mjs';
import {fixtureFingerprint} from '../src/fixture-fingerprint.mjs';
import {createHash} from 'node:crypto';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

const report = evaluate();
const check = checkBaseline(report);

test('local fixture and baseline readers reject lossy JSON before normalization', () => {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-local-evidence-'));
  try {
    const file = join(dir, 'candidate.json');
    for (const [read, wrap] of [
      [getCases, value => `[["candidate",{},${value}]]`],
      [getBaseline, value => `{"cases":1,"metadata":${value}}`],
    ]) {
      for (const value of ['{"private-marker":1,"private-marker":2}',
        '{"x":1,"\\u0078":2}', '1e400', '1e-400', '-0',
        '['.repeat(257) + '0' + ']'.repeat(257)]) {
        writeFileSync(file, wrap(value));
        assert.throws(() => read(file), error => /invalid.*JSON/i.test(error.message) &&
          !error.message.includes('private-marker'));
      }
      const badUtf8 = Buffer.from(wrap('"x"'));
      badUtf8[badUtf8.indexOf(0x78)] = 0xff;
      writeFileSync(file, badUtf8);
      assert.throws(() => read(file), /invalid.*JSON/i);
      writeFileSync(file, '\uFEFF' + wrap('0'));
      assert.throws(() => read(file), /invalid.*JSON/i);
      const valid = wrap('{"first":{"x":0},"second":{"x":5e-324},"text":"-0"}');
      writeFileSync(file, valid);
      assert.deepEqual(read(file), JSON.parse(valid));
    }
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('25 real published A2UI SDK fixtures retain their pinned baseline', () => {
  assert.equal(getCases().length, 25);
  assert.equal(report.fixtureCount, 25);
  assert.equal(report.divergenceCount, 9);
  assert.equal(check.ok, true, JSON.stringify(check));
});

test('additional cross-SDK divergences were reproduced rather than simulated', () => {
  const expected = getBaseline().additionalDisagreements;
  const actual = report.rows.filter(row => row.divergent && row.category === 'additional').map(row => row.id);
  assert.deepEqual(actual.sort(), [...expected].sort());
  const falseAccepts = actual.filter(id => id !== 'new_patternProperties_valid');
  for (const id of falseAccepts) {
    const row = report.rows.find(r => r.id === id);
    assert.equal(row.referenceValid, false, id);
    assert.equal(row.webCoreValid, true, id);
  }
  const rejectedValid = report.rows.find(row => row.id === 'new_patternProperties_valid');
  assert.equal(rejectedValid.referenceValid, true);
  assert.equal(rejectedValid.webCoreValid, false);
});

test('format-dependent differences do not contaminate normative results', () => {
  for (const id of getBaseline().formatDependentExcluded) {
    const row = report.rows.find(x => x.id === id);
    assert.ok(row);
    assert.equal(row.divergent, false, id + ' should not assert formats without enabling their vocabulary');
  }
});

test('reordering fixtures does not change divergence classification', () => {
  const reversed = evaluate([...getCases()].reverse());
  assert.deepEqual(reversed.divergenceIds, report.divergenceIds);
  assert.equal(checkBaseline(reversed).ok, true);
});

test('scan producer rejects ambiguous and duplicate custom fixture identities before evaluation', () => {
  const [, schema, value] = getCases()[0];
  for (const id of ['', '  ', ' leading', 'trailing ', '\nline', 'tab\t', '\u00a0name', 'name\u2029']) {
    assert.throws(() => evaluate([[id, schema, value]]), /Fixture names must be unique/);
  }
  assert.throws(() => evaluate([['same', schema, value], ['same', schema, value]]), /Fixture names must be unique/);
  const custom = evaluate([['meaningful fixture name', schema, value]]);
  assert.equal(custom.rows[0].id, 'meaningful fixture name');
});

test('scan producer rejects an empty fixture suite instead of emitting unreadable evidence', () => {
  assert.throws(() => evaluate([]), /at least one fixture/);
});

test('fixture fingerprint refuses inputs that cannot round-trip through JSON without data loss', () => {
  const sparse = new Array(1);
  const cyclic = {};
  cyclic.self = cyclic;
  for (const value of [undefined, Infinity, -Infinity, NaN, -0, 1n, sparse,
    {nested: undefined}, [undefined], new Date(0), cyclic]) {
    assert.throws(() => fixtureFingerprint({}, value), /lossless JSON/);
  }
  assert.throws(() => fixtureFingerprint({type: 'object', default: undefined}, {}), /lossless JSON/);
  assert.throws(() => evaluate([['invalid-value', {}, Infinity]]), /lossless JSON/);
  const schema = {type: 'object', properties: {a: {type: 'array'}}};
  const value = {a: [null, true, 12.5, 'text', {b: false}]};
  const expected = createHash('sha256').update(JSON.stringify([schema, value]), 'utf8').digest('hex');
  assert.equal(fixtureFingerprint(schema, value), expected);
});

test('baseline detects changed fixture inputs even when every decision and ID agrees', () => {
  const cases = getCases();
  const id = 'new_format_email';
  const changedCase = cases.find(row => row[0] === id);
  changedCase[2] = {email: 'another invalid email'};
  const changed = evaluate(cases);
  assert.deepEqual(changed.divergenceIds, report.divergenceIds);
  assert.deepEqual(changed.rows.map(({referenceValid, webCoreValid}) => [referenceValid, webCoreValid]),
    report.rows.map(({referenceValid, webCoreValid}) => [referenceValid, webCoreValid]));
  assert.match(report.rows.find(row => row.id === id).fixtureSha256, /^[0-9a-f]{64}$/);
  const result = checkBaseline(changed);
  assert.equal(result.ok, false);
  assert.deepEqual(result.fixtureDefinitionMismatches, [id]);
  assert.deepEqual(check.fixtureDefinitionMismatches, []);
  const missing = structuredClone(report);
  delete missing.rows.find(row => row.id === id).fixtureSha256;
  assert.deepEqual(checkBaseline(missing).fixtureDefinitionMismatches, [id]);
});

test('baseline detects replaced control fixtures even when counts and disagreements match', () => {
  const changed = structuredClone(report);
  const control = changed.rows.find(row => row.category === 'control' && !row.divergent);
  const missing = control.id;
  control.id = 'unexpected_control';
  assert.equal(changed.fixtureCount, report.fixtureCount);
  assert.deepEqual(changed.divergenceIds, report.divergenceIds);
  const result = checkBaseline(changed);
  assert.equal(result.ok, false);
  assert.deepEqual(result.missingFixtures, [missing]);
  assert.deepEqual(result.unexpectedFixtures, ['unexpected_control']);
  assert.deepEqual(result.newlyObserved, []);
  assert.deepEqual(result.resolvedSinceBaseline, []);
  assert.deepEqual(checkBaseline(report).missingFixtures, []);
  assert.deepEqual(checkBaseline(report).unexpectedFixtures, []);
});

test('baseline rejects internally inconsistent evidence before comparing observations', () => {
  const changed = structuredClone(report);
  const discrepancy = changed.rows.find(row => row.divergent);
  discrepancy.webCoreValid = discrepancy.referenceValid;
  assert.throws(() => checkBaseline(changed), /malformed or duplicate fixture/);
  assert.throws(() => checkBaseline({...report, divergenceCount: 0}), /inconsistent/);
  const duplicate = structuredClone(report);
  duplicate.rows[1].id = duplicate.rows[0].id;
  assert.throws(() => checkBaseline(duplicate), /duplicate fixture/);
});

test('baseline detects reference validator version and configuration drift', () => {
  for (const reference of [
    'Ajv 8.19.0 / JSON Schema Draft 2020-12, format assertions off',
    'Ajv 8.20.0 / JSON Schema Draft 2020-12, format assertions on',
  ]) {
    const changed = structuredClone(report);
    changed.implementations.reference = reference;
    const result = checkBaseline(changed);
    assert.equal(result.ok, false, reference);
    assert.equal(result.expectedReferenceImplementation, report.implementations.reference);
    assert.equal(result.observedReferenceImplementation, reference);
    assert.deepEqual(result.newlyObserved, []);
    assert.deepEqual(result.resolvedSinceBaseline, []);
  }
  assert.equal(check.expectedReferenceImplementation, report.implementations.reference);
  assert.equal(check.observedReferenceImplementation, report.implementations.reference);
});

test('baseline detects fixture category drift even with unchanged decisions and IDs', () => {
  const changed = structuredClone(report);
  const reported = changed.rows.find(row => row.category === 'reported-upstream');
  const additional = changed.rows.find(row => row.category === 'additional');
  const format = changed.rows.find(row => row.category === 'format-opt-in');
  const control = changed.rows.find(row => row.category === 'control');
  reported.category = 'additional';
  additional.category = 'reported-upstream';
  delete format.category;
  control.category = 'unknown';
  const result = checkBaseline(changed);
  assert.equal(result.ok, false);
  assert.deepEqual(result.categoryMismatches, [reported.id, additional.id, format.id, control.id].sort());
  assert.deepEqual(result.newlyObserved, []);
  assert.deepEqual(result.resolvedSinceBaseline, []);
  assert.deepEqual(check.categoryMismatches, []);
});

test('baseline rejects ambiguous or unknown fixture category declarations', () => {
  const baseline = getBaseline();
  const formatId = baseline.formatDependentExcluded[0];
  const reportedId = baseline.knownUpstreamDisagreements[0];
  for (const formatDependentExcluded of [
    [...baseline.formatDependentExcluded, formatId],
    [...baseline.formatDependentExcluded, reportedId],
    [...baseline.formatDependentExcluded, 'nonexistent_fixture'],
    [...baseline.formatDependentExcluded, ' invalid_id'],
    formatId,
    null,
  ]) {
    assert.throws(() => checkBaseline(report, {...baseline, formatDependentExcluded}),
      /Invalid baseline fixture category/);
  }
  assert.equal(checkBaseline(report, baseline).ok, true);
});
