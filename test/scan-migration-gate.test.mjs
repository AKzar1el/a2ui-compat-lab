import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {compareScans} from '../src/compare.mjs';

const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
const hash = 'a'.repeat(64);
function row(id, referenceValid, webCoreValid, overrides = {}) {
  return {id, category: 'additional', fixtureSha256: hash,
    referenceValid, webCoreValid, divergent: referenceValid !== webCoreValid, ...overrides};
}
function scan(rows, webCore = '0.15.0', reference = 'Ajv 8.17.1') {
  const divergenceIds = rows.filter(r => r.divergent).map(r => r.id).sort();
  return {reportVersion: 1, implementations: {webCore, reference},
    fixtureCount: rows.length, divergenceCount: divergenceIds.length, divergenceIds, rows};
}
const gate = (before, after) => compareScans(before, after, {migrationGate: true}).migrationGate;

test('opt-in migration gate accepts an evidence-matched improvement with persistent discrepancies', () => {
  const before = scan([row('fixed', false, true), row('persistent', false, true), row('control', true, true)]);
  const after = scan([row('fixed', false, false), row('persistent', false, true), row('control', true, true)], '0.16.0');
  const snapshots = structuredClone([before, after]);
  const ordinary = compareScans(before, after);
  const reviewed = compareScans(before, after, {migrationGate: true});
  assert.equal(ordinary.ok, false);
  assert.equal(Object.hasOwn(ordinary, 'migrationGate'), false);
  assert.equal(reviewed.ok, false);
  assert.deepEqual(reviewed.migrationGate, {ok: true, blockers: []});
  assert.deepEqual(reviewed.persistent, ['persistent']);
  assert.deepEqual(gate(before, before), {ok: true, blockers: []});
  assert.deepEqual([before, after], snapshots);
});

test('migration gate blocks regressions and evidence confounders independently', () => {
  const baseline = scan([row('one', false, true), row('two', true, true)]);
  const missingHash = row('one', false, true); delete missingHash.fixtureSha256;
  const missingCategory = row('one', false, true); delete missingCategory.category;
  const cases = [
    ['new-discrepancies', baseline, scan([row('one', false, false), row('two', true, false)], '0.16.0')],
    ['fixture-set-changed', baseline, scan([row('one', false, true), row('three', true, true)], '0.16.0')],
    ['fixture-fingerprints-missing', baseline, scan([missingHash, row('two', true, true)], '0.16.0')],
    ['fixture-fingerprints-missing', scan([missingHash]), scan([missingHash], '0.16.0')],
    ['fixture-definitions-changed', baseline, scan([row('one', false, true, {fixtureSha256: 'b'.repeat(64)}), row('two', true, true)], '0.16.0')],
    ['fixture-categories-missing', scan([missingCategory]), scan([missingCategory], '0.16.0')],
    ['fixture-categories-changed', baseline, scan([row('one', false, true, {category: 'control'}), row('two', true, true)], '0.16.0')],
    ['reference-implementation-changed', baseline, scan(baseline.rows, '0.16.0', 'Ajv other')],
    ['reference-decisions-changed', baseline, scan([row('one', true, false), row('two', true, true)], '0.16.0')],
    ['decision-evidence-needs-review', baseline, scan([row('one', false, false), row('two', true, true)])],
  ];
  for (const [reason, before, after] of cases) {
    const result = gate(before, after);
    assert.equal(result.ok, false, reason);
    assert.ok(result.blockers.some(item => item.reason === reason && item.count > 0), reason);
  }
  const combined = gate(baseline, scan([row('one', true, false), row('two', true, false)], '0.16.0', 'Changed reference'));
  assert.ok(combined.blockers.length >= 3);
});

test('migration gate CLI preserves strict comparison and publishes fixed-label review', () => {
  const root = mkdtempSync(join(tmpdir(), 'a2ui-scan-gate-'));
  try {
    const before = join(root, 'before.json'), after = join(root, 'after.json');
    const out = join(root, 'report.md'), unused = join(root, 'unused.md');
    const old = scan([row('PRIVATE_fixture', false, true), row('PRIVATE_control', true, true)], 'PRIVATE_old');
    const good = scan([row('PRIVATE_fixture', false, false), row('PRIVATE_control', true, true)], 'PRIVATE_new');
    writeFileSync(before, JSON.stringify(old));
    writeFileSync(after, JSON.stringify(good));
    const args = ['compare', '--before', before, '--after', after];
    const run = (...options) => spawnSync(process.execPath, [cli, ...options], {encoding: 'utf8', timeout: 20000});
    const strict = run(...args, '--strict', '--json');
    assert.equal(strict.status, 1, strict.stderr || String(strict.error));
    assert.equal(Object.hasOwn(JSON.parse(strict.stdout), 'migrationGate'), false);
    const accepted = run(...args, '--migration-gate', '--json');
    assert.equal(accepted.status, 0, accepted.stderr || String(accepted.error));
    assert.equal(JSON.parse(accepted.stdout).ok, false);
    assert.deepEqual(JSON.parse(accepted.stdout).migrationGate, {ok: true, blockers: []});
    const acceptedMarkdown = run(...args, '--migration-gate', '--markdown');
    assert.equal(acceptedMarkdown.status, 0, acceptedMarkdown.stderr || String(acceptedMarkdown.error));
    assert.match(acceptedMarkdown.stdout, /\*\*DRIFT\*\*/);
    assert.match(acceptedMarkdown.stdout, /Migration gate: PASS/);
    assert.doesNotMatch(acceptedMarkdown.stdout, /PRIVATE_|a{64}/);
    writeFileSync(after, JSON.stringify(scan([row('PRIVATE_fixture', false, false), row('PRIVATE_control', true, false)], 'PRIVATE_new')));
    const rejected = run(...args, '--migration-gate', '--markdown', '--out', out);
    assert.equal(rejected.status, 1, rejected.stderr || String(rejected.error));
    assert.match(rejected.stdout, /Migration gate: BLOCKED/);
    assert.match(rejected.stdout, /new-discrepancies/);
    assert.doesNotMatch(rejected.stdout, /PRIVATE_|a{64}/);
    assert.equal(readFileSync(out, 'utf8'), rejected.stdout);
    assert.equal(run(...args, '--migration-gate', '--markdown', '--out', out).status, 2);
    assert.equal(run(...args, '--migration-gate', '--strict', '--out', unused).status, 2);
    assert.equal(run('doctor', '--migration-gate', '--out', unused).status, 2);
    writeFileSync(after, '{"malformed":');
    assert.equal(run(...args, '--migration-gate', '--out', unused).status, 2);
    assert.equal(existsSync(unused), false);
  } finally {
    rmSync(root, {recursive: true});
  }
});

