import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const scripts = [
  'replay-report.mjs',
  'replay-action-report.mjs',
  'recovery-report.mjs',
];

function invoke(script, args, fixtureOverride) {
  const cli = fileURLToPath(new URL('../src/' + script, import.meta.url));
  const preload = fixtureOverride ? ['--import=data:text/javascript;base64,' + Buffer.from(
    // Intercept only this fixture read in the child process; never modify tracked fixtures.
    `import fs from 'node:fs';
     import {syncBuiltinESMExports} from 'node:module';
     const original = fs.readFileSync;
     fs.readFileSync = function(path, options) {
       if (path instanceof URL && path.href === ${JSON.stringify(fixtureOverride.url.href)}) {
         const bytes = Buffer.from(${JSON.stringify(fixtureOverride.bytes.toString('base64'))}, 'base64');
         const encoding = typeof options === 'string' ? options : options?.encoding;
         return encoding ? bytes.toString(encoding) : bytes;
       }
       return original.apply(this, arguments);
     };
     syncBuiltinESMExports();`
  ).toString('base64')] : [];
  const result = spawnSync(process.execPath, [...preload, cli, ...args], {
    encoding: 'utf8', timeout: 10000, maxBuffer: 2 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  return result;
}

for (const script of scripts) {
  test(script + ' rejects ambiguous raw fixture evidence before publication', () => {
    const fixture = {
      'replay-report.mjs': 'lifecycle-v09.json',
      'replay-action-report.mjs': 'action-v09.json',
      'recovery-report.mjs': 'recovery-v09.json',
    }[script];
    const url = new URL('../fixtures/' + fixture, import.meta.url);
    const original = readFileSync(url, 'utf8');
    const insert = member => Buffer.from(original.replace('"surfaceId":', member + ',"surfaceId":'));
    const dir = mkdtempSync(join(tmpdir(), 'a2ui-fixture-evidence-'));
    try {
      const output = join(dir, 'report.json');
      const cases = [
        ['duplicate', insert('"surfaceId":"PRIVATE_FIXTURE_SENTINEL"')],
        ['escaped duplicate', insert('"\\u0073urfaceId":"PRIVATE_FIXTURE_SENTINEL"')],
        ['overflow', insert('"PRIVATE_FIXTURE_SENTINEL":1e999')],
        ['underflow', insert('"PRIVATE_FIXTURE_SENTINEL":1e-999')],
        ['negative zero', insert('"PRIVATE_FIXTURE_SENTINEL":-0')],
        ['depth', insert('"PRIVATE_FIXTURE_SENTINEL":' + '['.repeat(256) + '0' + ']'.repeat(256))],
        ['BOM', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(original)])],
        ['invalid UTF-8', Buffer.concat([Buffer.from([0xff]), Buffer.from(original)])],
      ];
      for (const [label, bytes] of cases) {
        const result = invoke(script, ['--out', output], {url, bytes});
        assert.equal(result.status, 1, label + ': expected invalid fixture to fail');
        assert.equal(result.stdout, '');
        assert.match(result.stderr, /Invalid bundled replay fixture JSON; input contents omitted/);
        assert.doesNotMatch(result.stderr, /PRIVATE_FIXTURE_SENTINEL/);
        assert.equal(existsSync(output), false, label + ': invalid evidence must not be written');
      }
    } finally {
      rmSync(dir, {recursive: true, force: true});
    }
  });

  test(script + ' preserves existing evidence and rejects ambiguous output flags', () => {
    const dir = mkdtempSync(join(tmpdir(), 'a2ui-fixture-output-'));
    try {
      const output = join(dir, 'nested', 'report.json');
      const absent = join(dir, 'must-not-exist.json');
      const stdout = invoke(script, []);
      assert.equal(stdout.status, 0, stdout.stderr);
      assert.equal(JSON.parse(stdout.stdout).schemaVersion, 1);

      for (const flags of [
        ['--unknown'], ['--out'], ['--out', '--strict'],
        ['--out', absent, 'extra'], ['--out', absent, '--out', absent],
      ]) {
        const failed = invoke(script, flags);
        assert.equal(failed.status, 1, script + ': ' + failed.stderr);
        assert.equal(failed.stdout, '');
        assert.match(failed.stderr, /Usage:/);
        assert.equal(existsSync(absent), false, 'Bad flags must not publish evidence');
      }

      const first = invoke(script, ['--out', output]);
      assert.equal(first.status, 0, first.stderr);
      assert.equal(first.stdout, '');
      assert.equal(first.stderr.includes(dir), false,
        'Successful writes must not disclose the private report directory');
      assert.match(first.stderr, /Wrote replay report/);
      assert.equal(readFileSync(output, 'utf8'), stdout.stdout,
        'CLI stdout and file output must contain the same published SDK trace');

      const second = invoke(script, ['--out', output]);
      assert.equal(second.status, 1);
      assert.equal(second.stdout, '');
      assert.match(second.stderr, /already exists/);
      assert.equal(second.stderr.includes(dir), false,
        'Existing-output failures must not disclose the private report directory');
      assert.equal(readFileSync(output, 'utf8'), stdout.stdout,
        'A repeated replay must not replace existing evidence');

      const blockedParent = join(dir, 'blocking-file');
      writeFileSync(blockedParent, 'block directory creation');
      const blocked = invoke(script, ['--out', join(blockedParent, 'report.json')]);
      assert.equal(blocked.status, 1);
      assert.equal(blocked.stdout, '');
      assert.equal(blocked.stderr.includes(dir), false,
        'Parent-directory failures must not disclose the private report directory');
      assert.match(blocked.stderr, /Cannot prepare replay report directory/);
    } finally {
      rmSync(dir, {recursive: true, force: true});
    }
  });
}
