import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, rmSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const cli = fileURLToPath(new URL('../src/cli.mjs', import.meta.url));

test('saved scan comparison emits migration triage in human and JSON output without changing strict exits', () => {
  const root = mkdtempSync(join(tmpdir(), 'a2ui-migration-review-'));
  try {
    const id = 'legacy' + String.fromCharCode(10) + '::warning::PRIVATE';
    const before = join(root, 'before.json'), after = join(root, 'after.json');
    const output = join(root, 'review.json');
    const scan = (sdk, valid) => {
      const rows = [
        {id: 'comparable', referenceValid: false, webCoreValid: valid, divergent: valid,
          fixtureSha256: 'a'.repeat(64)},
        {id, referenceValid: false, webCoreValid: valid, divergent: valid},
      ];
      return {reportVersion: 1, implementations: {webCore: sdk, reference: 'Ajv reference'},
        fixtureCount: 2, divergenceCount: valid ? 2 : 0,
        divergenceIds: valid ? rows.map(r => r.id).sort() : [], rows};
    };
    const first = JSON.stringify(scan('0.15.0', true));
    const second = JSON.stringify(scan('0.16.0', false));
    writeFileSync(before, first);
    writeFileSync(after, second);
    const args = [cli, 'compare', '--before', before, '--after', after, '--strict'];
    const human = spawnSync(process.execPath, args, {encoding: 'utf8', timeout: 20000});
    assert.equal(human.status, 1, human.stderr);
    assert.match(human.stdout, /toward reference: comparable/);
    const escaped = JSON.stringify(id).slice(1, -1);
    assert.ok(human.stdout.includes('evidence review: ' + escaped + ' (missing-fixture-fingerprint)'));
    assert.ok(!human.stdout.includes(String.fromCharCode(10) + '::warning'));
    const json = spawnSync(process.execPath, [...args, '--json', '--out', output],
      {encoding: 'utf8', timeout: 20000});
    assert.equal(json.status, 1, json.stderr);
    const report = JSON.parse(json.stdout);
    assert.deepEqual(report.migrationReview, {towardReference: ['comparable'], awayFromReference: [],
      needsEvidenceReview: [{id, reasons: ['missing-fixture-fingerprint']}]});
    assert.deepEqual(JSON.parse(readFileSync(output, 'utf8')), report);
    assert.equal(readFileSync(before, 'utf8'), first);
    assert.equal(readFileSync(after, 'utf8'), second);
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});
