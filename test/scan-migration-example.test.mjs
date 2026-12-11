import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, existsSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
const fixtures = new URL('../examples/scan-migration/', import.meta.url);
const fixture = name => fileURLToPath(new URL(name + '.json', fixtures));

function run(candidate, out) {
  const result = spawnSync(process.execPath, [cli, 'compare',
    '--before', fixture('before'), '--after', fixture(candidate),
    '--migration-gate', '--markdown', '--out', out,
  ], {encoding: 'utf8', timeout: 20000, maxBuffer: 128 * 1024});
  if (result.error) throw result.error;
  assert.doesNotMatch(result.stdout + result.stderr, /DEMO_|[abc]{64}/);
  return result;
}

test('public scan migration example demonstrates a passing gate and a real blocked gate', () => {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-scan-example-'));
  const names = ['before', 'after-improvement', 'after-regression'];
  const original = names.map(name => readFileSync(fixture(name)));
  try {
    const acceptedPath = join(dir, 'accepted.md');
    const accepted = run('after-improvement', acceptedPath);
    assert.equal(accepted.status, 0, accepted.stderr);
    assert.match(accepted.stdout, /DRIFT/);
    assert.match(accepted.stdout, /Migration gate: PASS/);
    assert.equal(readFileSync(acceptedPath, 'utf8'), accepted.stdout);

    const blockedPath = join(dir, 'blocked.md');
    const blocked = run('after-regression', blockedPath);
    assert.equal(blocked.status, 1, blocked.stderr);
    assert.match(blocked.stdout, /Migration gate: BLOCKED/);
    assert.match(blocked.stdout, /new-discrepancies/);
    assert.equal(readFileSync(blockedPath, 'utf8'), blocked.stdout);
    assert.deepEqual(names.map(name => readFileSync(fixture(name))), original);

    const invalidPath = join(dir, 'invalid.md');
    const invalid = run('not-a-committed-report', invalidPath);
    assert.equal(invalid.status, 2);
    assert.equal(existsSync(invalidPath), false);
  } finally {
    rmSync(dir, {recursive: true});
  }
});
