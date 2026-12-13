import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import * as preflight from '../src/domless-browser-import-preflight.mjs';

const cli = fileURLToPath(new URL('../src/domless-browser-import-preflight.mjs', import.meta.url));
const cases = (processing, api, legacy = 'dom-required') => [
  {name: 'processing-api', state: processing},
  {name: 'basic-v1-api', state: api},
  {name: 'basic-v1-catalog', state: legacy},
  {name: 'v1-entrypoint', state: 'dom-required'},
];
const run = (...args) => spawnSync(process.execPath, [cli, ...args],
  {encoding: 'utf8', timeout: 60000, windowsHide: true});

test('JUnit reports two required contracts, not optional legacy DOM imports', () => {
  const format = preflight.formatDomlessJunit;
  const passing = format(cases('loaded', 'loaded'));
  assert.match(passing, /tests="2" failures="0" errors="0" skipped="0"/);
  assert.equal((passing.match(/<testcase /g) ?? []).length, 2);
  assert.doesNotMatch(passing, /<failure|basic-v1-catalog|v1-entrypoint/);
  const blocked = format(cases('incomplete-api', 'not-exported'));
  assert.match(blocked, /tests="2" failures="2"/);
  assert.match(blocked, /processing-api[\s\S]*incomplete-api/);
  assert.match(blocked, /basic-v1-api[\s\S]*not-exported/);
  assert.throws(() => format(cases('loaded', 'loaded', 'timeout')));
});

test('strict JUnit on the actual pinned SDK reports the missing v1 API without private data', () => {
  const result = run('--strict', '--junit');
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /tests="2" failures="1" errors="0" skipped="0"/);
  assert.match(result.stdout, /basic-v1-api[\s\S]*not-exported/);
  assert.doesNotMatch(result.stdout, /0\.15\.0|node_modules|HTMLElement|https?:/);
  assert.equal(result.stderr, '');
});

test('JUnit requires explicit strict mode and rejects duplicate format flags', () => {
  for (const flags of [['--junit'], ['--strict', '--junit', '--junit']]) {
    const result = run(...flags);
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
  }
});
