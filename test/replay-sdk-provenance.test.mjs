import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const cases = [
  ['replay-report.mjs', [], 'implementation', ' MessageProcessor'],
  ['recovery-report.mjs', [], 'sdk', ''],
  ['replay-action-report.mjs', [], 'implementation', ''],
  ['replay-file.mjs', ['--input', fileURLToPath(new URL('../fixtures/lifecycle-v09.jsonl', import.meta.url))], 'implementation', ' MessageProcessor'],
];

// Override only manifest reads inside an isolated child; the actual SDK code,
// installed dependencies and fixture inputs remain unchanged.
const preload = version => `import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import {fileURLToPath} from 'node:url';
const original = fs.readFileSync;
fs.readFileSync = function(path, ...args) {
  const result = original.call(this, path, ...args);
  const name = path instanceof URL ? fileURLToPath(path) : String(path);
  if (name.replaceAll('\\\\', '/').endsWith('/@a2ui/web_core/package.json')) {
    const manifest = JSON.parse(result);
    manifest.version = ${JSON.stringify(version)};
    return typeof result === 'string' ? JSON.stringify(manifest) : Buffer.from(JSON.stringify(manifest));
  }
  return result;
};
syncBuiltinESMExports();`;

for (const [script, args, field, suffix] of cases) {
  test(script + ' labels evidence using resolved SDK metadata, not a hard-coded pin', () => {
    const cli = fileURLToPath(new URL('../src/' + script, import.meta.url));
    const result = spawnSync(process.execPath,
      ['--import', 'data:text/javascript,' + encodeURIComponent(preload('0.99.0')), cli, ...args],
      {encoding: 'utf8', timeout: 10000, maxBuffer: 2 * 1024 * 1024});
    if (result.error) throw result.error;
    assert.equal(result.status, 0, result.stderr);
    assert.equal(JSON.parse(result.stdout)[field], '@a2ui/web_core@0.99.0' + suffix);
  });
}

test('capture refuses malformed SDK provenance without publishing or echoing metadata', () => {
  const [script, args] = cases.at(-1);
  const cli = fileURLToPath(new URL('../src/' + script, import.meta.url));
  const result = spawnSync(process.execPath,
    ['--import', 'data:text/javascript,' + encodeURIComponent(preload('0.15.0\nPRIVATE_SDK_METADATA')), cli, ...args],
    {encoding: 'utf8', timeout: 10000, maxBuffer: 2 * 1024 * 1024});
  if (result.error) throw result.error;
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /Cannot identify the installed @a2ui\/web_core version/);
  assert.doesNotMatch(result.stderr, /PRIVATE_SDK_METADATA/);
});
