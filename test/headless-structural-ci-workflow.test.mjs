import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const recipe = readFileSync(new URL('../examples/headless-structural-ci/workflow.yml', import.meta.url), 'utf8');
const readme = readFileSync(new URL('../examples/headless-structural-ci/README.md', import.meta.url), 'utf8');

test('headless consumer recipe audits the pinned Lab before installing or replaying', () => {
  assert.match(recipe, /^          ref: [a-f0-9]{40}\r?$/m);
  const steps = recipe.split(/(?=^      - name: )/m);
  const audit = steps.filter(step => step.includes('node scripts/security-audit.mjs --strict'));
  assert.equal(audit.length, 1, 'one native strict dependency audit is required');
  assert.match(audit[0], /^        working-directory: a2ui-lab\r?\n        run: node scripts\/security-audit\.mjs --strict\r?$/m);
  assert.doesNotMatch(audit[0], /^\s*(if|continue-on-error):/m);
  const install = steps.findIndex(step => step.includes('npm ci --ignore-scripts'));
  const replay = steps.findIndex(step => step.includes('src/summary-compare.mjs'));
  assert.ok(steps.indexOf(audit[0]) < install && install < replay);
  for (const index of [install, replay]) {
    assert.doesNotMatch(steps[index], /^\s*(if|continue-on-error):/m);
  }
  assert.match(recipe, /always\(\) && vars\.A2UI_SHARE_HEADLESS_METADATA == 'true' && steps\.compare\.outputs\.report_dir != ''/);
});

test('headless starter documents the same audit before the local SDK install', () => {
  const audit = readme.indexOf('node scripts/security-audit.mjs --strict');
  const install = readme.indexOf('npm ci --ignore-scripts');
  assert.ok(audit >= 0 && audit < install);
  assert.match(readme, /2026-12-14 00:00 UTC/);
  assert.match(readme, /registry access/);
});
