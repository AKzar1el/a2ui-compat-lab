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

// Inject raw bytes at the read boundary without touching installed packages.
const rawPreload = (name, bytes) => `import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import {fileURLToPath} from 'node:url';
const original = fs.readFileSync;
fs.readFileSync = function(path, ...args) {
  const result = original.call(this, path, ...args);
  const filename = path instanceof URL ? fileURLToPath(path) : String(path);
  if (!filename.replaceAll('\\\\', '/').endsWith('/' + ${JSON.stringify(name)} + '/package.json')) return result;
  const replacement = Buffer.from(${JSON.stringify(bytes.toString('base64'))}, 'base64');
  return typeof result === 'string' ? replacement.toString('utf8') : replacement;
};
syncBuiltinESMExports();`;

const provenanceCases = [
  ...cases.map(([script, args]) => [script, args, '@a2ui/web_core', '0.15.0', 1]),
  ['cli.mjs', ['scan', '--strict', '--json'], '@a2ui/web_core', '0.15.0', 2],
  ['cli.mjs', ['scan', '--strict', '--json'], 'ajv', '8.20.0', 2],
];

for (const [script, args, name, version, status] of provenanceCases) {
  test(script + ' rejects lossy installed ' + name + ' provenance', () => {
    const cli = fileURLToPath(new URL('../src/' + script, import.meta.url));
    const prefix = '{"name":' + JSON.stringify(name) + ',"version":' + JSON.stringify(version);
    const invalid = [
      Buffer.from('{"name":' + JSON.stringify(name) + ',"version":"PRIVATE_SDK_METADATA","versi\\u006fn":' + JSON.stringify(version) + '}'),
      Buffer.concat([Buffer.from(prefix + ',"description":"PRIVATE_SDK_METADATA'), Buffer.from([0xff]), Buffer.from('"}')]),
      Buffer.from(prefix + ',"metadata":1e999}'),
    ];
    for (const bytes of invalid) {
      const result = spawnSync(process.execPath,
        ['--import', 'data:text/javascript,' + encodeURIComponent(rawPreload(name, bytes)), cli, ...args],
        {encoding: 'utf8', timeout: 10000, maxBuffer: 2 * 1024 * 1024});
      if (result.error) throw result.error;
      assert.equal(result.status, status, script + ' accepted lossy metadata');
      assert.equal(result.stdout, '');
      assert.ok(result.stderr.includes('Cannot identify the installed ' + name + ' version'));
      assert.doesNotMatch(result.stderr, /PRIVATE_SDK_METADATA/);
    }
  });
}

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
