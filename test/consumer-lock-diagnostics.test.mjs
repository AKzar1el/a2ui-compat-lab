import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {evaluateConsumer} from '../src/consumer-version-preflight.mjs';

const react = '@a2ui/react';
const core = '@a2ui/web_core';
const manifest = {dependencies: {[react]: '0.14.0', [core]: '0.14.0'}};
const exact = {version: '0.14.0'};
const lock = () => ({
  lockfileVersion: 3,
  packages: {
    '': {dependencies: {...manifest.dependencies}},
    ['node_modules/' + react]: {...exact},
    ['node_modules/' + core]: {...exact},
  },
});

test('lockfile mismatch identifies both SDK records with fixed labels', () => {
  const cases = [
    [undefined, 'missing_record'],
    [null, 'invalid_record'],
    [{version: 'PRIVATE-VERSION'}, 'unexpected_version'],
    [{...exact, link: true}, 'linked_or_invalid_link'],
    [{...exact, link: 'PRIVATE-LINK'}, 'linked_or_invalid_link'],
    [{...exact, name: 'PRIVATE-ALIAS'}, 'package_name_mismatch'],
  ];
  for (const [entry, label] of cases) {
    const input = lock();
    if (entry === undefined) delete input.packages['node_modules/' + react];
    else input.packages['node_modules/' + react] = entry;
    input.packages['node_modules/' + core] = {version: '0.15.0'};
    const report = evaluateConsumer(manifest, 'v0.9', input);
    assert.equal(report.eligible, false, label);
    assert.equal(report.reason, 'lockfile_sdk_mismatch', label);
    assert.deepEqual(report.lockfileCheck.sdkRecords,
      {react: label, webCore: 'unexpected_version'});
    assert.doesNotMatch(JSON.stringify(report), /PRIVATE-/);
  }
});

test('contradictory identity and link metadata cannot pass a version-only gate', () => {
  for (const entry of [
    {...exact, name: '@private/alias'},
    {...exact, link: 'true'},
    {...exact, link: null},
    {...exact, name: null},
  ]) {
    const input = lock();
    input.packages['node_modules/' + react] = entry;
    const report = evaluateConsumer(manifest, 'v0.9', input);
    assert.equal(report.eligible, false);
    assert.equal(report.lockfileCheck.sdkRecords.webCore, 'exact_version_record');
  }
  const input = lock();
  input.packages['node_modules/' + react] = {...exact, name: react, link: false};
  assert.equal(evaluateConsumer(manifest, 'v0.9', input).eligible, true);
});

test('nearest workspace SDK diagnostics do not fall back to a green hoisted record', () => {
  const app = {...manifest, name: '@private/app'};
  const input = lock();
  input.packages[''] = {workspaces: ['packages/*']};
  input.packages['packages/app'] = app;
  input.packages['node_modules/@private/app'] = {link: true, resolved: 'packages/app'};
  input.packages['packages/node_modules/' + react] = null;
  input.packages['packages/app/node_modules/' + core] = {...exact, name: '@private/alias'};
  const report = evaluateConsumer(app, 'v0.9', input, {workspace: 'packages/app'});
  assert.equal(report.eligible, false);
  assert.deepEqual(report.lockfileCheck.sdkRecords, {
    react: 'invalid_record', webCore: 'package_name_mismatch',
  });
  assert.doesNotMatch(JSON.stringify(report), /@private|packages\/app/);
});

test('real pinned renderer lockfile remains eligible and declaration failures retain precedence', () => {
  const rendererManifest = JSON.parse(readFileSync(new URL('../renderer-react/package.json', import.meta.url), 'utf8'));
  const rendererLock = JSON.parse(readFileSync(new URL('../renderer-react/package-lock.json', import.meta.url), 'utf8'));
  const result = evaluateConsumer(rendererManifest, 'v0.9', rendererLock);
  assert.equal(result.eligible, true);
  assert.deepEqual(result.lockfileCheck, {recordedExactPair: true, reason: 'lockfile_exact_pair'});
  const bad = lock();
  bad.packages['node_modules/' + react] = null;
  const unsupported = evaluateConsumer(manifest, 'v1.0', bad);
  assert.equal(unsupported.reason, 'protocol_outside_test_lane');
  const stale = lock();
  stale.packages[''].dependencies[react] = '0.15.0';
  const staleReport = evaluateConsumer(manifest, 'v0.9', stale);
  assert.equal(staleReport.reason, 'lockfile_root_mismatch');
  assert.equal(Object.hasOwn(staleReport.lockfileCheck, 'sdkRecords'), false);
});

test('CLI reports both SDK labels without private lock values or paths', () => {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-lock-diagnostics-'));
  try {
    const manifestPath = join(dir, 'PRIVATE-MANIFEST.json');
    const lockPath = join(dir, 'PRIVATE-LOCK.json');
    const input = lock();
    input.packages['node_modules/' + react] = {...exact, name: '@private/alias'};
    input.packages['node_modules/' + core] = {version: 'PRIVATE-VERSION'};
    writeFileSync(manifestPath, JSON.stringify(manifest));
    writeFileSync(lockPath, JSON.stringify(input));
    const cli = fileURLToPath(new URL('../src/consumer-version-preflight.mjs', import.meta.url));
    const run = spawnSync(process.execPath, [cli, '--manifest', manifestPath,
      '--protocol', 'v0.9', '--lockfile', lockPath], {encoding: 'utf8', timeout: 5000});
    assert.equal(run.status, 1, run.stderr);
    assert.equal(run.stderr, '');
    assert.deepEqual(JSON.parse(run.stdout).lockfileCheck.sdkRecords, {
      react: 'package_name_mismatch', webCore: 'unexpected_version',
    });
    assert.doesNotMatch(run.stdout, /PRIVATE-|@private|a2ui-lock-diagnostics-/);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});
