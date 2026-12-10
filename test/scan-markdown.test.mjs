import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, rmSync, readFileSync, existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));
test('Markdown migration review preserves strict gates and omits input identifiers', () => {
  const root = mkdtempSync(join(tmpdir(), 'a2ui-migration-markdown-'));
  try {
    const before = join(root, 'before.json'), after = join(root, 'after.json');
    const output = join(root, 'review.md'), unused = join(root, 'unused.md');
    const row = (id, valid, fingerprint = true) => ({
      id, referenceValid: false, webCoreValid: valid, divergent: valid,
      ...(fingerprint ? {fixtureSha256: 'a'.repeat(64)} : {}),
    });
    const scan = (sdk, rows) => ({reportVersion: 1,
      implementations: {webCore: sdk, reference: 'PRIVATE_REFERENCE'},
      fixtureCount: rows.length, divergenceCount: rows.filter(r => r.divergent).length,
      divergenceIds: rows.filter(r => r.divergent).map(r => r.id).sort(), rows});
    const first = JSON.stringify(scan('PRIVATE_OLD', [
      row('PRIVATE_TOWARD', true), row('PRIVATE_AWAY', false), row('PRIVATE_LEGACY\n::warning::', true, false),
    ]));
    const second = JSON.stringify(scan('PRIVATE_NEW', [
      row('PRIVATE_TOWARD', false), row('PRIVATE_AWAY', true), row('PRIVATE_LEGACY\n::warning::', false, false),
    ]));
    writeFileSync(before, first);
    writeFileSync(after, second);
    const run = (...args) => spawnSync(process.execPath, [cli, ...args],
      {encoding: 'utf8', timeout: 20000});
    const args = ['compare', '--before', before, '--after', after, '--strict', '--markdown'];
    const drift = run(...args, '--out', output);
    assert.equal(drift.status, 1, drift.stderr || String(drift.error));
    assert.match(drift.stdout, /\*\*DRIFT\*\*/);
    for (const label of ['SDK decisions toward reference', 'SDK decisions away from reference',
      'Decisions needing evidence review', 'missing-fixture-fingerprint'])
      assert.ok(drift.stdout.includes('| ' + label + ' | 1 |'), label);
    assert.match(drift.stdout, /Repeat both scans/);
    assert.match(drift.stdout, /SDK implementation label changed: yes/);
    assert.doesNotMatch(drift.stdout, /PRIVATE_|::warning::|a{64}/);
    assert.equal(readFileSync(output, 'utf8'), drift.stdout);
    assert.equal(readFileSync(before, 'utf8'), first);
    assert.equal(readFileSync(after, 'utf8'), second);
    const match = run('compare', '--before', before, '--after', before, '--strict', '--markdown');
    assert.equal(match.status, 0, match.stderr);
    assert.match(match.stdout, /\*\*MATCH\*\*/);
    assert.ok(match.stdout.includes('| Decisions needing evidence review | 0 |'));
    assert.equal(run(...args, '--out', output).status, 2);
    assert.equal(readFileSync(output, 'utf8'), drift.stdout);
    assert.equal(run(...args, '--json', '--out', unused).status, 2);
    assert.equal(run('doctor', '--markdown', '--out', unused).status, 2);
    writeFileSync(after, '{"malformed":');
    assert.equal(run(...args, '--out', unused).status, 2);
    assert.equal(existsSync(unused), false);
  } finally {
    rmSync(root, {recursive: true});
  }
});
