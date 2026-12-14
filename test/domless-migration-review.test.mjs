import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, readFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {compareDomlessReports} from '../src/domless-migration-review.mjs';

const cli = fileURLToPath(new URL('../src/domless-migration-review.mjs', import.meta.url));
const names = ['processing-api', 'basic-v1-api', 'basic-v1-catalog', 'v1-entrypoint'];
const preferred = '@a2ui/web_core/catalogs/basic/v1/api';
function report(version, states, target = 'consumer') {
  const ready = states[0] === 'loaded' && states[1] === 'loaded';
  return {schemaVersion: 1, sdk: '@a2ui/web_core', installedVersion: version, target,
    condition: 'Node.js browser export condition, no DOM', domlessReady: ready,
    preferredEntrypoint: ready ? preferred : null,
    cases: names.map((name, i) => ({name, state: states[i]}))};
}
const blocked = report('0.15.0', ['loaded', 'not-exported', 'dom-required', 'dom-required']);
const ready = report('0.99.0', ['loaded', 'loaded', 'dom-required', 'dom-required']);

test('review reports newly usable required API, optional legacy imports do not gate', () => {
  const result = compareDomlessReports(blocked, ready);
  assert.equal(result.candidateReady, true);
  assert.equal(result.baselineReady, false);
  assert.equal(result.required[0].outcome, 'ready-in-both');
  assert.equal(result.required[1].outcome, 'newly-ready');
  assert.equal(result.required[1].action, 'retain-contract-test');
  assert.equal(result.legacy.length, 2);
  assert.equal(result.sameVersionStateChange, false);
});

test('review distinguishes lost required readiness and a changed but blocked API', () => {
  const result = compareDomlessReports(ready, report('0.99.0',
    ['incomplete-api', 'dom-required', 'loaded', 'dom-required']));
  assert.equal(result.candidateReady, false);
  assert.equal(result.sameVersionStateChange, true);
  assert.deepEqual(result.required.map(row => row.outcome), ['lost-readiness', 'lost-readiness']);
  assert.deepEqual(result.required.map(row => row.action), ['check-export-contract', 'check-dom-free-entrypoint']);
  assert.equal(result.legacy[0].changed, true);
  const still = compareDomlessReports(blocked, report('0.99.0',
    ['loaded', 'incomplete-api', 'dom-required', 'dom-required']));
  assert.equal(still.required[1].outcome, 'still-blocked');
  assert.equal(still.required[1].changed, true);
});

test('invalid, inconclusive, contradictory or mixed-target reports are refused', () => {
  for (const invalid of [
    {...ready, target: 'lab'},
    {...ready, schemaVersion: 2},
    {...ready, sdk: 'other'},
    {...ready, installedVersion: '0.99.0\n'},
    {...ready, condition: 'other condition'},
    {...ready, domlessReady: false},
    {...ready, preferredEntrypoint: null},
    {...ready, cases: ready.cases.slice(0, 3)},
    {...ready, cases: [ready.cases[1], ready.cases[0], ...ready.cases.slice(2)]},
    {...ready, cases: ready.cases.map((row, i) => i === 3 ? {...row, state: 'timeout'} : row)},
  ]) assert.throws(() => compareDomlessReports(blocked, invalid));
});

function run(...args) {
  return spawnSync(process.execPath, [cli, ...args], {encoding: 'utf8', timeout: 10000, windowsHide: true});
}
test('CLI provides strict exit 0/1 and default review, with only fixed evidence', () => {
  const root = mkdtempSync(join(tmpdir(), 'a2ui-domless-review-'));
  try {
    const before = join(root, 'private-before.json'), after = join(root, 'private-after.json');
    const beforeJson = JSON.stringify({...blocked, diagnostic: 'PRIVATE_INPUT'});
    writeFileSync(before, beforeJson);
    writeFileSync(after, JSON.stringify(ready));
    const pass = run('--before', before, '--after', after, '--strict');
    assert.equal(pass.status, 0, pass.stderr);
    assert.equal(JSON.parse(pass.stdout).candidateReady, true);
    assert.doesNotMatch(pass.stdout, /PRIVATE_INPUT|private-before|private-after/);
    const fail = run('--before', after, '--after', before, '--strict');
    assert.equal(fail.status, 1, fail.stderr);
    assert.equal(JSON.parse(fail.stdout).candidateReady, false);
    assert.equal(run('--before', after, '--after', before).status, 0);
    assert.equal(readFileSync(before, 'utf8'), beforeJson);
  } finally { rmSync(root, {recursive: true, force: true}); }
});

test('CLI rejects ambiguous JSON, oversize and unsupported options with no report', () => {
  const root = mkdtempSync(join(tmpdir(), 'a2ui-domless-review-invalid-'));
  try {
    const before = join(root, 'before.json'), after = join(root, 'after.json');
    writeFileSync(before, JSON.stringify(blocked));
    for (const invalid of [
      '{"schemaVersion":1,"schemaVersion":1}',
      Buffer.from([0xff, 0xfe, 0x00]),
      ' '.repeat(128 * 1024 + 1),
      JSON.stringify({...ready, cases: ready.cases.map(row => ({...row, state: 'import-error'}))}),
    ]) {
      writeFileSync(after, invalid);
      const result = run('--before', before, '--after', after, '--strict');
      assert.equal(result.status, 2);
      assert.equal(result.stdout, '');
      assert.doesNotMatch(result.stderr, /before\.json|after\.json|PRIVATE_INPUT/);
    }
    writeFileSync(after, JSON.stringify(ready));
    const duplicate = run('--before', before, '--after', after, '--strict', '--strict');
    assert.equal(duplicate.status, 2);
    assert.equal(duplicate.stdout, '');
  } finally { rmSync(root, {recursive: true, force: true}); }
});
