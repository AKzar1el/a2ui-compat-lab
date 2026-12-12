import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, existsSync, unlinkSync, rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
const fixtures = new URL('../examples/parity-migration/', import.meta.url);
const fixture = name => fileURLToPath(new URL(name + '.json', fixtures));

function run(candidate, format, out) {
  const result = spawnSync(process.execPath, [cli, 'compare-parity',
    '--before', fixture('before'), '--after', fixture(candidate),
    '--migration-gate', format, '--out', out,
  ], {encoding: 'utf8', timeout: 30000, maxBuffer: 128 * 1024});
  if (result.error) throw result.error;
  assert.doesNotMatch(result.stdout + result.stderr, /DEMO_|[a-e]{64}/);
  return result;
}

test('public parity migration starter demonstrates pass, regression and invalid evidence', t => {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-parity-example-'));
  const outputs = ['accepted.md', 'blocked.md', 'accepted.xml', 'blocked.xml', 'invalid.xml']
    .map(name => join(dir, name));
  t.after(() => {
    for (const path of outputs) if (existsSync(path)) unlinkSync(path);
    rmdirSync(dir);
  });
  const names = ['before', 'after-improvement', 'after-regression'];
  const originals = names.map(name => readFileSync(fixture(name)));

  const accepted = run('after-improvement', '--markdown', outputs[0]);
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.match(accepted.stdout, /DRIFT/);
  assert.match(accepted.stdout, /Migration gate: PASS/);
  assert.match(accepted.stdout, /Resolved disagreements \| 1/);
  assert.equal(readFileSync(outputs[0], 'utf8'), accepted.stdout);

  const blocked = run('after-regression', '--markdown', outputs[1]);
  assert.equal(blocked.status, 1, blocked.stderr);
  assert.match(blocked.stdout, /Migration gate: BLOCKED/);
  assert.match(blocked.stdout, /new-cross-sdk-disagreements/);
  assert.match(blocked.stdout, /web-core-away-from-reference/);
  assert.equal(readFileSync(outputs[1], 'utf8'), blocked.stdout);

  const junitPass = run('after-improvement', '--junit', outputs[2]);
  assert.equal(junitPass.status, 0, junitPass.stderr);
  assert.match(junitPass.stdout, /tests="1" failures="0" errors="0"/);
  assert.equal(readFileSync(outputs[2], 'utf8'), junitPass.stdout);

  const junitBlock = run('after-regression', '--junit', outputs[3]);
  assert.equal(junitBlock.status, 1, junitBlock.stderr);
  assert.match(junitBlock.stdout, /tests="1" failures="1" errors="0"/);
  assert.match(junitBlock.stdout, /new-cross-sdk-disagreements/);
  assert.equal(readFileSync(outputs[3], 'utf8'), junitBlock.stdout);

  const invalid = run('missing-report', '--junit', outputs[4]);
  assert.equal(invalid.status, 2);
  assert.equal(existsSync(outputs[4]), false);
  assert.deepEqual(names.map(name => readFileSync(fixture(name))), originals);
});
