import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {fileURLToPath} from 'node:url';

const cli = fileURLToPath(new URL('../src/v1-binding-migration-compare.mjs', import.meta.url));
const before = fileURLToPath(new URL('../examples/v1-binding-migration/before.jsonl', import.meta.url));
const after = fileURLToPath(new URL('../examples/v1-binding-migration/after.jsonl', import.meta.url));

function run(oldFile, newFile, ...flags) {
  return spawnSync(process.execPath, [cli, '--before', oldFile, '--after', newFile, ...flags],
    {encoding: 'utf8', timeout: 5000});
}
function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-v1-pair-test-'));
  t.after(() => {
    for (const file of readdirSync(dir)) unlinkSync(join(dir, file));
    rmdirSync(dir);
  });
  return dir;
}
function readPair(result, status) {
  assert.equal(result.status, status, result.stderr);
  assert.equal(result.stderr, '');
  return JSON.parse(result.stdout);
}

test('reports full-scope progress from the public migration example', () => {
  const report = readPair(run(before, after, '--strict'), 0);
  assert.equal(report.result, 'no_candidates_detected');
  assert.equal(report.coverageCountsChanged, false);
  assert.deepEqual(report.scopes.map(s => [s.scope, s.beforeInspected, s.afterInspected,
    s.beforeCandidates, s.afterCandidates, s.candidateDelta]), [
    ['text', 3, 3, 2, 0, -2],
    ['input_values', 1, 1, 1, 0, -1],
    ['button_event_context', 1, 1, 1, 0, -1],
  ]);
  assert.equal(report.beforeCandidates, 4);
  assert.equal(report.afterCandidates, 0);
  assert.equal(report.candidateDelta, -4);
});

test('strict mode refuses remaining candidates, including a reversed migration', () => {
  const report = readPair(run(after, before, '--strict'), 1);
  assert.equal(report.result, 'review_required');
  assert.equal(report.candidateDelta, 4);
  assert.equal(readPair(run(before, before, '--strict'), 1).candidateDelta, 0);
  assert.equal(readPair(run(after, before), 0).result, 'review_required');
});

test('strict mode flags reduced inspected coverage even with zero candidates', t => {
  const dir = workspace(t);
  const reduced = join(dir, 'reduced.jsonl');
  const messages = readFileSync(after, 'utf8').trimEnd().split('\n').map(line => JSON.parse(line));
  messages[1].updateComponents.components =
    messages[1].updateComponents.components.filter(c => c.component !== 'TextField');
  writeFileSync(reduced, messages.map(m => JSON.stringify(m)).join('\n') + '\n');
  const report = readPair(run(after, reduced, '--strict'), 1);
  assert.equal(report.result, 'coverage_counts_changed');
  assert.equal(report.coverageCountsChanged, true);
  assert.equal(report.afterCandidates, 0);
  assert.equal(report.scopes[1].afterInspected, 0);
});

test('no inspected binding slots is inconclusive, not a clean strict result', t => {
  const dir = workspace(t);
  const empty = join(dir, 'empty.jsonl');
  writeFileSync(empty, '{"version":"1.0","deleteSurface":{"surfaceId":"PRIVATE_SURFACE"}}\n');
  const report = readPair(run(empty, empty, '--strict'), 1);
  assert.equal(report.result, 'no_inspected_slots');
  assert.equal(report.coverageCountsChanged, false);
});

test('malformed second capture fails without publishing or leaking either input', t => {
  const dir = workspace(t);
  const bad = join(dir, 'PRIVATE_PATH.jsonl');
  const out = join(dir, 'report.json');
  writeFileSync(bad, '{"version":"1.0","PRIVATE_VALUE":}\n');
  const result = run(before, bad, '--strict', '--out', out);
  assert.equal(result.status, 2);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /After capture/);
  assert.doesNotMatch(result.stderr, /PRIVATE_|DEMO_/);
  assert.deepEqual(readdirSync(dir), ['PRIVATE_PATH.jsonl']);
});

test('Markdown is privacy-reduced and strict reports are exclusive', t => {
  const dir = workspace(t);
  const out = join(dir, 'review.md');
  const result = run(after, before, '--markdown', '--strict', '--out', out);
  assert.equal(result.status, 1, result.stderr);
  assert.equal(result.stdout, '');
  const contents = readFileSync(out, 'utf8');
  assert.match(contents, /REVIEW REQUIRED/);
  assert.match(contents, /Button event context/);
  assert.match(contents, /not identify individual/);
  assert.doesNotMatch(contents, /DEMO_|demoEmail|example\.invalid/);
  const duplicate = run(before, after, '--markdown', '--out', out);
  assert.equal(duplicate.status, 2);
  assert.equal(readFileSync(out, 'utf8'), contents);
});

test('equal inspected counts and zero candidates are an advisory, not identity proof', () => {
  const report = readPair(run(after, after, '--strict'), 0);
  assert.equal(report.result, 'no_candidates_detected');
  assert.equal(report.coverageCountsChanged, false);
  assert.match(report.limitations, /not identify individual/);
});
