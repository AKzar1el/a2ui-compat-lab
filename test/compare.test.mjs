import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {compareScans} from '../src/compare.mjs';
import {evaluate, checkBaseline} from '../src/differential.mjs';

function scan(decisions, version = '0.15.0') {
  const rows = decisions.map(([id, referenceValid, webCoreValid]) => ({
    id, referenceValid, webCoreValid, divergent: referenceValid !== webCoreValid,
  }));
  const divergenceIds = rows.filter(row => row.divergent).map(row => row.id).sort();
  return {reportVersion: 1, implementations: {webCore: version, reference: 'Ajv format assertions off'},
    fixtureCount: rows.length, divergenceCount: divergenceIds.length, divergenceIds, rows};
}

test('comparison records fixes, regressions, reference drift and direction flips separately', () => {
  const before = scan([
    ['persist', false, true], ['fixed', false, true], ['regression', false, false],
    ['flipped', false, true], ['control', true, true], ['stable', true, true],
  ]);
  const after = scan([
    ['stable', true, true], ['control', false, false], ['flipped', true, false],
    ['regression', false, true], ['fixed', false, false], ['persist', false, true],
  ], '0.16.0');
  const result = compareScans(before, after);
  assert.equal(result.ok, false);
  assert.equal(result.comparedFixtures, 6);
  assert.deepEqual(result.resolved, ['fixed']);
  assert.deepEqual(result.newlyObserved, ['regression']);
  assert.deepEqual(result.persistent, ['persist']);
  assert.deepEqual(result.directionChanged, ['flipped']);
  assert.deepEqual(result.referenceChanged, ['control', 'flipped']);
  assert.deepEqual(result.decisionChanged, ['control', 'fixed', 'flipped', 'regression']);
  assert.equal(result.stableControls, 1);
  assert.equal(result.after.webCore, '0.16.0');
  assert.deepEqual(result.addedFixtures, []);
});

test('fixture additions/removals are reviewable rather than silently treated as fixes', () => {
  const result = compareScans(scan([['removed', false, true], ['shared', true, true]]),
    scan([['added', false, true], ['shared', true, true]]));
  assert.deepEqual(result.removedFixtures, ['removed']);
  assert.deepEqual(result.addedFixtures, ['added']);
  assert.deepEqual(result.resolved, []);
  assert.deepEqual(result.newlyObserved, []);
  assert.equal(result.ok, false);
});

test('scan comparison detects category drift independently of validator decisions', () => {
  const before = scan([['b', false, true], ['a', true, true], ['legacy', true, true]]);
  before.rows[0].category = 'reported-upstream';
  before.rows[1].category = 'control';
  const after = structuredClone(before);
  after.rows[0].category = 'additional';
  delete after.rows[1].category;
  after.rows.reverse();
  const changed = compareScans(before, after);
  assert.equal(changed.ok, false);
  assert.deepEqual(changed.categoryChanged, ['a', 'b']);
  assert.deepEqual(changed.directionChanged, []);
  assert.deepEqual(changed.decisionChanged, []);
  assert.deepEqual(compareScans(after, before).categoryChanged, ['a', 'b']);
  const unchanged = compareScans(before, structuredClone(before));
  assert.equal(unchanged.ok, true);
  assert.deepEqual(unchanged.categoryChanged, []);
});

test('comparison rejects malformed supplied categories but accepts legacy reports without labels', () => {
  const legacy = scan([['stable', true, true]]);
  assert.equal(compareScans(legacy, structuredClone(legacy)).ok, true);
  for (const category of ['unknown', '', null, 1, {}]) {
    const invalid = structuredClone(legacy);
    invalid.rows[0].category = category;
    assert.throws(() => compareScans(invalid, legacy), /invalid fixture category/);
    assert.throws(() => compareScans(legacy, invalid), /invalid fixture category/);
  }
});

test('comparison flags fixture fingerprint drift independently of decisions', () => {
  const before = scan([['b', false, true], ['a', true, true], ['legacy', true, true]]);
  before.rows[0].fixtureSha256 = 'a'.repeat(64);
  before.rows[1].fixtureSha256 = 'b'.repeat(64);
  const after = structuredClone(before);
  after.rows[0].fixtureSha256 = 'c'.repeat(64);
  delete after.rows[1].fixtureSha256;
  after.rows.reverse();
  const result = compareScans(before, after);
  assert.equal(result.ok, false);
  assert.deepEqual(result.fixtureDefinitionChanged, ['a', 'b']);
  assert.deepEqual(result.decisionChanged, []);
  assert.deepEqual(compareScans(after, before).fixtureDefinitionChanged, ['a', 'b']);
  assert.equal(compareScans(before, structuredClone(before)).ok, true);
  for (const fingerprint of ['', null, 1, 'A'.repeat(64), 'a'.repeat(63), 'a'.repeat(64) + '\n']) {
    const invalid = structuredClone(before);
    invalid.rows[0].fixtureSha256 = fingerprint;
    assert.throws(() => compareScans(invalid, before), /invalid fixture fingerprint/);
    assert.throws(() => compareScans(before, invalid), /invalid fixture fingerprint/);
  }
});

test('malformed, contradictory and duplicate reports fail closed', () => {
  const valid = scan([['one', false, true]]);
  assert.throws(() => compareScans({...valid, divergenceCount: 0}, valid), /inconsistent/);
  assert.throws(() => compareScans({...valid, divergenceIds: []}, valid), /inconsistent/);
  assert.throws(() => compareScans({...valid, rows: [...valid.rows, valid.rows[0]], fixtureCount: 2}, valid), /duplicate/);
  assert.throws(() => compareScans({...valid, rows: [{...valid.rows[0], divergent: false}]}, valid), /malformed/);
  assert.throws(() => compareScans({...valid, reportVersion: 2}, valid), /version-1/);
});

test('comparison rejects ambiguous fixture identifiers without normalizing evidence', () => {
  const valid = scan([['meaningful fixture name', false, true]]);
  assert.equal(compareScans(valid, structuredClone(valid)).ok, true);
  for (const id of ['', '   ', ' leading', 'trailing ', '\nline', 'tab\t', '\u00a0name', 'name\u2029']) {
    const invalid = scan([[id, false, true]]);
    assert.throws(() => compareScans(invalid, valid), /malformed or duplicate fixture/);
    assert.throws(() => compareScans(valid, invalid), /malformed or duplicate fixture/);
    assert.throws(() => compareScans(invalid, invalid), /malformed or duplicate fixture/);
  }
});

test('saved scan comparison rejects malformed fixture identities before writing evidence', () => {
  const root = mkdtempSync(join(tmpdir(), 'a2ui-compare-fixture-id-'));
  const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  try {
    const input = join(root, 'input.json'), output = join(root, 'comparison.json');
    const original = JSON.stringify(scan([[' PRIVATE-FIXTURE-MARKER ', false, true]]));
    writeFileSync(input, original);
    const run = spawnSync(process.execPath,
      [cli, 'compare', '--before', input, '--after', input, '--strict', '--json', '--out', output],
      {encoding: 'utf8', timeout: 20000});
    assert.equal(run.status, 2, run.stderr);
    assert.equal(run.stdout, '');
    assert.match(run.stderr, /malformed or duplicate fixture/);
    assert.doesNotMatch(run.stderr, /PRIVATE-FIXTURE-MARKER/);
    assert.throws(() => readFileSync(output), {code: 'ENOENT'});
    assert.equal(readFileSync(input, 'utf8'), original);
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});

test('scan comparison rejects ambiguous implementation provenance rather than false-green parity', () => {
  const valid = scan([['stable', true, true]]);
  for (const field of ['webCore', 'reference']) {
    for (const value of ['', '   ', ' leading', 'trailing ', 'sdk\nversion',
      'sdk\tversion', 'sdk\u001b[0m', 'sdk\u202eversion', 'sdk\u2028version']) {
      const missing = structuredClone(valid);
      missing.implementations[field] = value;
      assert.throws(() => compareScans(missing, valid), /implementation provenance/);
      assert.throws(() => compareScans(valid, missing), /implementation provenance/);
      assert.throws(() => compareScans(missing, missing), /implementation provenance/);
    }
  }
  assert.equal(compareScans(valid, structuredClone(valid)).ok, true);
});

test('comparison exports only validated implementation provenance, not caller metadata', () => {
  const before = scan([['stable', true, true]]);
  const after = structuredClone(before);
  before.implementations.localDiagnostics = {note: 'PRIVATE-BEFORE-METADATA'};
  after.implementations.localDiagnostics = {note: 'PRIVATE-AFTER-METADATA'};
  const result = compareScans(before, after);
  assert.equal(result.ok, true);
  const expected = {webCore: '0.15.0', reference: 'Ajv format assertions off'};
  assert.deepEqual(result.before, expected);
  assert.deepEqual(result.after, expected);
  before.implementations.webCore = '0.16.0';
  assert.deepEqual(result.before, expected);
});

test('saved scan comparison does not republish unknown provenance metadata', () => {
  const root = mkdtempSync(join(tmpdir(), 'a2ui-compare-provenance-'));
  const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  try {
    const report = scan([['stable', true, true]]);
    report.implementations.localDiagnostics = {note: 'PRIVATE-DIAGNOSTIC-MARKER'};
    const input = join(root, 'input.json'), output = join(root, 'comparison.json');
    const original = JSON.stringify(report);
    writeFileSync(input, original);
    const run = spawnSync(process.execPath,
      [cli, 'compare', '--before', input, '--after', input, '--strict', '--json', '--out', output],
      {encoding: 'utf8', timeout: 20000});
    assert.equal(run.status, 0, run.stderr);
    assert.doesNotMatch(run.stdout, /PRIVATE-DIAGNOSTIC-MARKER|localDiagnostics/);
    assert.doesNotMatch(readFileSync(output, 'utf8'), /PRIVATE-DIAGNOSTIC-MARKER|localDiagnostics/);
    assert.deepEqual(JSON.parse(run.stdout).before,
      {webCore: '0.15.0', reference: 'Ajv format assertions off'});
    assert.equal(readFileSync(input, 'utf8'), original);
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});

test('changing the reference validator configuration is not silently treated as parity', () => {
  const before = scan([['a', true, true]]);
  const after = structuredClone(before);
  after.implementations.reference = 'Ajv with format assertions enabled';
  const result = compareScans(before, after);
  assert.equal(result.ok, false);
  assert.equal(result.referenceImplementationChanged, true);
});

test('scan comparison flags SDK version drift even when every fixture decision agrees', () => {
  const before = scan([['stable', true, true]]);
  const after = scan([['stable', true, true]], '0.16.0');
  const result = compareScans(before, after);
  assert.equal(result.ok, false);
  assert.equal(result.webCoreImplementationChanged, true);
  assert.deepEqual(result.newlyObserved, []);
  assert.deepEqual(result.resolved, []);

  const unchanged = compareScans(before, structuredClone(before));
  assert.equal(unchanged.ok, true);
  assert.equal(unchanged.webCoreImplementationChanged, false);
});

test('scan baseline fails if SDK installation disagrees with the pinned version', () => {
  const report = evaluate();
  assert.equal(report.implementations.webCore, '0.15.0');
  assert.match(report.implementations.reference, /^Ajv 8\.20\.0 \/ JSON Schema Draft 2020-12, format assertions off$/);
  const mismatched = structuredClone(report);
  mismatched.implementations.webCore = '0.16.0';
  const check = checkBaseline(mismatched);
  assert.equal(check.ok, false);
  assert.equal(check.expectedWebCoreVersion, '0.15.0');
  assert.equal(check.observedWebCoreVersion, '0.16.0');
});

test('comparison CLI bounds report size and redacts malformed JSON in either input', () => {
  const root = mkdtempSync(join(tmpdir(), 'a2ui-compare-private-'));
  const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  try {
    const valid = join(root, 'valid.json');
    const invalid = join(root, 'invalid.json');
    const huge = join(root, 'huge.json');
    writeFileSync(valid, JSON.stringify(scan([['ok', true, true]])));
    writeFileSync(invalid, '{"secret":LEAK1234_PRIVATE_SCAN}\n');
    writeFileSync(huge, Buffer.alloc(8 * 1024 * 1024 + 1, 0x20));
    for (const flag of ['--before', '--after']) {
      const args = flag === '--before'
        ? ['--before', invalid, '--after', valid]
        : ['--before', valid, '--after', invalid];
      const bad = spawnSync(process.execPath, [cli, 'compare', ...args, '--strict'], {
        encoding: 'utf8', timeout: 20000,
      });
      assert.equal(bad.status, 2, bad.stderr);
      assert.match(bad.stderr, /Comparison JSON is invalid; input contents omitted/);
      assert.doesNotMatch(bad.stderr, /LEAK1234|PRIVATE_SCAN/);
      assert.equal(bad.stdout, '');
    }
    const oversized = spawnSync(process.execPath, [cli, 'compare', '--before', huge, '--after', valid], {
      encoding: 'utf8', timeout: 20000,
    });
    assert.equal(oversized.status, 2, oversized.stderr);
    assert.match(oversized.stderr, /regular JSON file of 1 byte to 8 MiB/);
    assert.equal(oversized.stdout, '');
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});

test('comparison CLI is offline, deterministic, and strict on observed drift', () => {
  const root = mkdtempSync(join(tmpdir(), 'a2ui-compare-'));
  const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  try {
    const before = scan([['a', false, true], ['b', false, false]]);
    const after = scan([['a', false, false], ['b', false, false]], '0.16.0');
    const prev = join(root, 'before.json'), next = join(root, 'after.json');
    writeFileSync(prev, JSON.stringify(before));
    writeFileSync(next, JSON.stringify(after));
    const good = spawnSync(process.execPath, [cli, 'compare', '--before', prev, '--after', prev, '--strict', '--json'], {encoding: 'utf8', timeout: 20000});
    assert.equal(good.status, 0, good.stderr);
    assert.equal(JSON.parse(good.stdout).ok, true);
    const drift = spawnSync(process.execPath, [cli, 'compare', '--before', prev, '--after', next, '--strict', '--json'], {encoding: 'utf8', timeout: 20000});
    assert.equal(drift.status, 1, drift.stderr);
    assert.deepEqual(JSON.parse(drift.stdout).resolved, ['a']);
    const categoryOnly = structuredClone(before);
    categoryOnly.rows[0].category = 'reported-upstream';
    const categoryPath = join(root, 'category.json');
    writeFileSync(categoryPath, JSON.stringify(categoryOnly));
    const categoryArgs = [cli, 'compare', '--before', prev, '--after', categoryPath, '--strict'];
    const categoryJson = spawnSync(process.execPath, [...categoryArgs, '--json'], {encoding: 'utf8', timeout: 20000});
    assert.equal(categoryJson.status, 1, categoryJson.stderr);
    assert.deepEqual(JSON.parse(categoryJson.stdout).categoryChanged, ['a']);
    const categoryText = spawnSync(process.execPath, categoryArgs, {encoding: 'utf8', timeout: 20000});
    assert.equal(categoryText.status, 1, categoryText.stderr);
    assert.match(categoryText.stdout, /categoryChanged: a/);
    const fingerprintOnly = structuredClone(before);
    fingerprintOnly.rows[0].fixtureSha256 = 'a'.repeat(64);
    const fingerprintPath = join(root, 'fingerprint.json');
    writeFileSync(fingerprintPath, JSON.stringify(fingerprintOnly));
    const fingerprintArgs = [cli, 'compare', '--before', prev, '--after', fingerprintPath, '--strict'];
    const fingerprintJson = spawnSync(process.execPath, [...fingerprintArgs, '--json'], {encoding: 'utf8', timeout: 20000});
    assert.equal(fingerprintJson.status, 1, fingerprintJson.stderr);
    assert.deepEqual(JSON.parse(fingerprintJson.stdout).fixtureDefinitionChanged, ['a']);
    const fingerprintText = spawnSync(process.execPath, fingerprintArgs, {encoding: 'utf8', timeout: 20000});
    assert.equal(fingerprintText.status, 1, fingerprintText.stderr);
    assert.match(fingerprintText.stdout, /fixtureDefinitionChanged: a/);
    const bad = spawnSync(process.execPath, [cli, 'compare', '--before', prev, '--strict'], {encoding: 'utf8', timeout: 20000});
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /requires --before FILE and --after FILE/);
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});


test('scan comparison refuses byte-corrupted but syntactically valid UTF-8 in either report', () => {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-scan-utf8-'));
  const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  try {
    const report = scan([['one', true, true]]);
    const good = join(dir, 'good.json');
    const corrupt = join(dir, 'corrupt.json');
    writeFileSync(good, JSON.stringify(report));
    const bytes = Buffer.from(JSON.stringify({
      ...report,
      implementations: {...report.implementations, reference: 'PRIVATE_SCAN_UTF8_MARKER'},
    }));
    const index = bytes.indexOf(Buffer.from('PRIVATE_SCAN_UTF8_MARKER'));
    assert.ok(index > 0);
    bytes[index] = 0xff;
    writeFileSync(corrupt, bytes);
    for (const [before, after] of [[corrupt, good], [good, corrupt], [corrupt, corrupt]]) {
      const result = spawnSync(process.execPath,
        [cli, 'compare', '--before', before, '--after', after, '--strict', '--json'],
        {encoding: 'utf8', timeout: 20000});
      assert.equal(result.status, 2, result.stderr);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /Comparison JSON contains invalid UTF-8/);
      assert.doesNotMatch(result.stderr, /RIVATE_SCAN_UTF8_MARKER/);
    }
  } finally { rmSync(dir, {recursive: true, force: true}); }
});


test('comparison output protects source reports and prior evidence from overwrite', () => {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-compare-no-clobber-'));
  const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  try {
    const before = join(dir, 'before.json');
    const after = join(dir, 'after.json');
    const existing = join(dir, 'prior-comparison.json');
    const fresh = join(dir, 'new-comparison.json');
    writeFileSync(before, JSON.stringify(scan([['one', true, true]])));
    writeFileSync(after, JSON.stringify(scan([['one', true, true]])));
    writeFileSync(existing, 'PRIOR_PRIVATE_EVIDENCE');

    const invoke = output => spawnSync(process.execPath,
      [cli, 'compare', '--before', before, '--after', after,
        '--strict', '--json', '--out', output],
      {encoding: 'utf8', timeout: 20000});

    for (const occupied of [before, after, existing]) {
      const original = readFileSync(occupied);
      const result = invoke(occupied);
      assert.equal(result.status, 2, result.stderr);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /Comparison output already exists/);
      assert.doesNotMatch(result.stderr, /PRIOR_PRIVATE_EVIDENCE/);
      assert.deepEqual(readFileSync(occupied), original,
        'Existing inputs and prior outputs must remain byte-for-byte unchanged');
    }

    const success = invoke(fresh);
    assert.equal(success.status, 0, success.stderr);
    assert.equal(JSON.parse(readFileSync(fresh, 'utf8')).ok, true);
    const originalResult = readFileSync(fresh);
    const repeated = invoke(fresh);
    assert.equal(repeated.status, 2, repeated.stderr);
    assert.equal(repeated.stdout, '');
    assert.deepEqual(readFileSync(fresh), originalResult);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('scan comparison rejects empty fixture reports instead of false-green parity', () => {
  const empty = scan([]);
  const valid = scan([['stable', true, true]]);
  assert.throws(() => compareScans(empty, structuredClone(empty)), /at least one fixture/);
  assert.throws(() => compareScans(empty, valid), /at least one fixture/);
  assert.throws(() => compareScans(valid, empty), /at least one fixture/);
  assert.equal(compareScans(valid, structuredClone(valid)).ok, true);
});

test('comparison rejects duplicate JSON members in either source without leaking evidence', () => {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-compare-duplicate-'));
  const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  try {
    const report = scan([['one', true, true], ['two', true, true]]);
    const valid = join(dir, 'valid.json'), invalid = join(dir, 'invalid.json');
    const output = join(dir, 'comparison.json');
    const json = JSON.stringify(report);
    writeFileSync(valid, json);
    const variants = [
      json.replace('"reportVersion":1', '"reportVersion":2,"reportVersion":1'),
      json.replace('"webCore":"0.15.0"', '"webCore":"PRIVATE_DUPLICATE","web\\u0043ore":"0.15.0"'),
      json.replace('"referenceValid":true', '"referenceValid":true,"referenceValid":true'),
      json.replace('"rows":', '"extra":[{"nested":{"x":1,"x":2}}],"rows":'),
    ];
    for (const [index, raw] of variants.entries()) {
      assert.notEqual(raw, json);
      writeFileSync(invalid, raw);
      const inputs = index % 2 ? [valid, invalid] : [invalid, valid];
      const result = spawnSync(process.execPath, [cli, 'compare',
        '--before', inputs[0], '--after', inputs[1], '--strict', '--json', '--out', output],
      {encoding: 'utf8', timeout: 20000});
      assert.equal(result.status, 2, result.stderr);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /duplicate object members/);
      assert.doesNotMatch(result.stderr, /PRIVATE_DUPLICATE/);
      assert.throws(() => readFileSync(output), {code: 'ENOENT'});
      assert.equal(readFileSync(invalid, 'utf8'), raw);
    }
    // Repeated names in separate objects and JSON-like text inside strings are valid.
    const clean = JSON.stringify({...report, extra: ['{"x":1,"x":2}', {x: 1}, {x: 2}]});
    writeFileSync(invalid, clean);
    const accepted = spawnSync(process.execPath, [cli, 'compare',
      '--before', valid, '--after', invalid, '--strict', '--json'],
    {encoding: 'utf8', timeout: 20000});
    assert.equal(accepted.status, 0, accepted.stderr);
    assert.equal(JSON.parse(accepted.stdout).ok, true);
    for (const [depth, status] of [[255, 0], [256, 2]]) {
      const nested = json.replace('"rows":',
        '"extra":' + '['.repeat(depth) + '0' + ']'.repeat(depth) + ',"rows":');
      writeFileSync(invalid, nested);
      const result = spawnSync(process.execPath, [cli, 'compare',
        '--before', valid, '--after', invalid, '--strict', '--json'],
      {encoding: 'utf8', timeout: 20000});
      assert.equal(result.status, status, result.stderr);
      if (status === 2) {
        assert.match(result.stderr, /exceeds 256 nesting levels/);
        assert.equal(result.stdout, '');
      } else {
        assert.equal(JSON.parse(result.stdout).ok, true);
      }
    }
  } finally { rmSync(dir, {recursive: true, force: true}); }
});

test('comparison binds both source byte streams without treating formatting as drift', () => {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-compare-provenance-'));
  const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
  try {
    const before = join(dir, 'before.json'), after = join(dir, 'after.json');
    const output = join(dir, 'comparison.json');
    const scanBytes = Buffer.from(JSON.stringify(scan([['one', true, true]])));
    const formatted = Buffer.alloc(8 * 1024 * 1024, 0x20);
    scanBytes.copy(formatted);
    writeFileSync(before, scanBytes);
    writeFileSync(after, formatted);
    const result = spawnSync(process.execPath,
      [cli, 'compare', '--before', before, '--after', after, '--strict', '--json', '--out', output],
      {encoding: 'utf8', timeout: 20000});
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.ok, true);
    assert.equal(report.beforeScanSha256, createHash('sha256').update(scanBytes).digest('hex'));
    assert.equal(report.afterScanSha256, createHash('sha256').update(formatted).digest('hex'));
    assert.notEqual(report.beforeScanSha256, report.afterScanSha256);
    assert.deepEqual(JSON.parse(readFileSync(output, 'utf8')), report);
    assert.deepEqual(readFileSync(before), scanBytes);
    assert.deepEqual(readFileSync(after), formatted);
  } finally { rmSync(dir, {recursive: true, force: true}); }
});
