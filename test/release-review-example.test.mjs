import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';

const cli = fileURLToPath(new URL('../src/release-review.mjs', import.meta.url));
const fixtures = new URL('../examples/release-review/', import.meta.url);
const fixture = name => fileURLToPath(new URL(name + '.json', fixtures));

function run(name, ...args) {
  const result = spawnSync(process.execPath, [cli, '--input', fixture(name), ...args],
    {encoding: 'utf8', timeout: 30000, maxBuffer: 128 * 1024});
  if (result.error) throw result.error;
  assert.doesNotMatch(result.stdout + result.stderr, /demo-|@a2ui|9[0-3]\.0\.0|ENETUNREACH/);
  return result;
}

test('matching public archive passes strict review without altering input', () => {
  const original = readFileSync(fixture('matching'));
  const result = run('matching', '--strict');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const review = JSON.parse(result.stdout);
  assert.deepEqual([review.caseCount, review.matched, review.improved,
    review.regressed, review.inconclusive, review.ok], [4, 4, 0, 0, 0, true]);
  assert.equal(review.inconclusiveReasons['registry-or-network'], 0);
  assert.deepEqual(readFileSync(fixture('matching')), original);
});

test('mixed public archive blocks strict review and retains distinct outcomes', () => {
  const original = readFileSync(fixture('mixed'));
  const strict = run('mixed', '--strict');
  assert.equal(strict.status, 1, strict.stderr);
  assert.equal(strict.stderr, '');
  const review = JSON.parse(strict.stdout);
  assert.deepEqual([review.caseCount, review.matched, review.improved,
    review.regressed, review.inconclusive, review.ok], [4, 1, 1, 1, 1, false]);
  assert.equal(review.inconclusiveReasons['registry-or-network'], 1);
  const advisory = run('mixed');
  assert.equal(advisory.status, 0, advisory.stderr);
  assert.equal(advisory.stdout, strict.stdout);
  assert.deepEqual(readFileSync(fixture('mixed')), original);
});

test('missing archived evidence produces exit 2 and no JSON summary', () => {
  const result = run('missing-report', '--strict');
  assert.equal(result.status, 2);
  assert.equal(result.stdout, '');
  assert.doesNotMatch(result.stderr, /missing-report|\.json/);
});

const recipe = readFileSync(new URL('../examples/release-review/workflow.yml', import.meta.url), 'utf8');
const guide = readFileSync(new URL('../examples/release-review/README.md', import.meta.url), 'utf8');

test('archived release starter pins the row-aware reviewer and opts into row detail explicitly', () => {
  assert.match(recipe, /^          ref: 4b11f5a12ea43a8c4aff38e91571274018c9e8fc\r?$/m);
  assert.match(recipe, /INCLUDE_REVIEW_ROWS: \$\{\{ vars\.A2UI_INCLUDE_RELEASE_REVIEW_ROWS \}\}/);
  assert.match(recipe, /args=\(--input "\$RELEASE_REPORT" --strict\)/);
  assert.match(recipe, /if \[\[ "\$\{INCLUDE_REVIEW_ROWS:-\}" == 'true' \]\]; then\r?\n +args\+=\(--review-rows\)\r?\n +fi/);
  assert.match(recipe, /node a2ui-lab\/src\/release-review\.mjs "\$\{args\[@\]\}" > "\$report" \|\| status=\$\?/);
});

test('row-detail selection does not authorize sharing or upload invalid evidence', () => {
  assert.match(recipe, /if \[\[ "\$status" == 0 \|\| "\$status" == 1 \]\]; then/);
  assert.match(recipe, /always\(\) && vars\.A2UI_SHARE_RELEASE_REVIEW_METADATA == 'true' && steps\.review\.outputs\.report != ''/);
  assert.match(guide, /A2UI_INCLUDE_RELEASE_REVIEW_ROWS/);
  assert.match(guide, /A2UI_SHARE_RELEASE_REVIEW_METADATA/);
  assert.match(guide, /row positions/);
});
