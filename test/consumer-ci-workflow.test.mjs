import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assertConsumerCiPin} from '../renderer-react/scripts/consumer-ci-contract.mjs';

const recipe = readFileSync(new URL('../examples/consumer-ci/workflow.yml', import.meta.url), 'utf8');

test('copyable Chromium recipe requires the actual protocol and qualifies metadata before installation', () => {
  const protocolDeclaration = /consumer_protocol:\r?\n[ \t]+description:[^\r\n]+\r?\n[ \t]+required: true\r?\n[ \t]+type: string/;
  for (const newline of ['\n', '\r\n']) {
    const workflow = recipe.replace(/\r?\n/g, newline);
    assert.match(workflow, protocolDeclaration);
    assert.doesNotMatch(workflow.replace(protocolDeclaration, declaration =>
      declaration.replace('required: true', 'required: false')), protocolDeclaration);
  }
  assert.match(recipe, /CONSUMER_PROTOCOL: \$\{\{ inputs\.consumer_protocol \}\}/);
  assert.doesNotMatch(recipe, /CONSUMER_PROTOCOL:\s*['"]?v0\.9/);
  const preflight = recipe.indexOf('node a2ui-lab/src/consumer-version-preflight.mjs');
  const audit = recipe.indexOf('node scripts/security-audit.mjs --strict');
  const install = recipe.indexOf('npm ci --ignore-scripts');
  const chromium = recipe.indexOf('npx playwright install');
  const compare = recipe.indexOf('node a2ui-lab/src/browser-capture-error-boundary-compare.mjs');
  assert.ok(preflight >= 0 && preflight < audit && audit < install && install < chromium && chromium < compare);
  assert.match(recipe, /--manifest "\$CONSUMER_MANIFEST" --lockfile "\$CONSUMER_LOCKFILE" --protocol "\$CONSUMER_PROTOCOL"/);
  assert.match(recipe, /args\+=\(--workspace "\$CONSUMER_WORKSPACE"\)/);
  assert.match(recipe, /consumer-version-preflight\.mjs "\$\{args\[@\]\}"/);
  assert.doesNotMatch(recipe, /continue-on-error|security-audit\.mjs --strict\s*\|\|/);
});

test('same consumer metadata gate reaches the one-pair Chromium comparison', () => {
  assert.match(recipe, /--consumer-manifest "\$CONSUMER_MANIFEST" --consumer-lockfile "\$CONSUMER_LOCKFILE" --consumer-protocol "\$CONSUMER_PROTOCOL"/);
  assert.match(recipe, /args\+=\(--consumer-workspace "\$CONSUMER_WORKSPACE"\)/);
  assert.match(recipe, /--before-capture "\$BEFORE_CAPTURE" --after-capture "\$AFTER_CAPTURE" \\\r?\n\s+"\$\{args\[@\]\}" \\\r?\n\s+--require-no-observed-failures --compare-rendered-text --compare-button-geometry --compare-button-focus --strict/);
  assert.equal((recipe.match(/node a2ui-lab\/src\/browser-capture-error-boundary-compare\.mjs/g) ?? []).length, 1);
  assertConsumerCiPin(recipe);
  assert.match(recipe, /vars\.A2UI_SHARE_COMPARISON_METADATA == 'true'/);
});

test('immutable Chromium pin rejects the previous revision, floating refs and extra suffixes', () => {
  const pin = /^([ \t]+ref: )[a-f0-9]{40}/m;
  assert.match(recipe, pin);
  for (const replacement of ['a743f944e0f0e17c17acb74ac46ac01e434d1622', 'main', '$&-extra']) {
    const altered = replacement === '$&-extra' ? recipe.replace(pin, replacement) :
      recipe.replace(pin, (_, prefix) => prefix + replacement);
    assert.throws(() => assertConsumerCiPin(altered), /Consumer checkout must pin/);
  }
});
