import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const recipe = readFileSync(new URL('../examples/domless-import-ci/workflow.yml', import.meta.url), 'utf8');
const guide = readFileSync(new URL('../examples/domless-import-ci/README.md', import.meta.url), 'utf8');

test('DOM-less starter pins the JUnit-capable lab and isolates the consumer checkout', () => {
  assert.match(recipe, /^  workflow_dispatch:\r?$/m);
  assert.match(recipe, /^  contents: read\r?$/m);
  assert.match(recipe, /^          path: application\r?$/m);
  assert.match(recipe, /^          path: a2ui-lab\r?$/m);
  assert.match(recipe, /^          ref: e4a46f30da07d68ac3dc90c526f9ba94c642a002\r?$/m);
  assert.equal((recipe.match(/persist-credentials: false/g) ?? []).length, 2);
  assert.match(recipe, /working-directory: a2ui-lab\r?\n +run: node scripts\/security-audit\.mjs --strict/);
  assert.match(recipe, /working-directory: application\r?\n +run: npm audit --audit-level=low/);
  assert.match(recipe, /working-directory: application\r?\n +run: npm ci --ignore-scripts --no-audit --no-fund/);
  assert.ok(recipe.indexOf('npm audit --audit-level=low') < recipe.indexOf('npm ci --ignore-scripts'));
  assert.ok(recipe.indexOf('node scripts/security-audit.mjs --strict') < recipe.indexOf('npm ci --ignore-scripts'));
  assert.doesNotMatch(recipe, /continue-on-error|pull_request_target|npx/);
});

test('DOM-less starter probes the consumer directly and publishes only completed strict results', () => {
  assert.match(recipe, /node a2ui-lab\/src\/domless-browser-import-preflight\.mjs/);
  assert.match(recipe, /--project-root application --strict --junit > "\$report" \|\| status=\$\?/);
  assert.match(recipe, /case "\$status" in\r?\n +0\|1\)/);
  assert.match(recipe, /test -s "\$report" \|\| exit 2/);
  assert.match(recipe, /printf 'report=%s\\n' "\$report" >> "\$GITHUB_OUTPUT"/);
  assert.match(recipe, /exit "\$status"/);
  assert.match(recipe, /always\(\) && vars\.A2UI_SHARE_DOMLESS_METADATA == 'true' && steps\.review\.outputs\.report != ''/);
  assert.match(recipe, /path: \$\{\{ steps\.review\.outputs\.report \}\}/);
  assert.match(recipe, /retention-days: 1/);
  assert.match(guide, /exit 0/);
  assert.match(guide, /exit 1/);
  assert.match(guide, /exit 2/);
  assert.match(guide, /A2UI_SHARE_DOMLESS_METADATA/);
  assert.match(guide, /React Native\/Metro\/Hermes/);
  assert.match(guide, /expired/);
});
