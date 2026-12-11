import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const cli = fileURLToPath(new URL('../src/v1-text-binding-preflight.mjs', import.meta.url));
const surface = {version: '1.0', createSurface: {surfaceId: 'PRIVATE-SURFACE', catalogId: 'catalog'}};
const text = (value, id) => ({id, component: 'Text', text: value});
const update = components => ({version: '1.0', updateComponents: {
  surfaceId: 'PRIVATE-SURFACE', components,
}});
const encode = messages => messages.map(m => JSON.stringify(m)).join('\n') + '\n';

function exercise(run) {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-v1-review-'));
  const input = join(dir, 'PRIVATE-CAPTURE.jsonl');
  const output = join(dir, 'PRIVATE-OUTPUT.md');
  const invoke = (...args) => {
    const child = spawnSync(process.execPath, [cli, '--input', input, ...args], {
      encoding: 'utf8', timeout: 20000, maxBuffer: 1024 * 1024,
    });
    if (child.error) throw child.error;
    return child;
  };
  try { run({input, output, invoke}); }
  finally {
    for (const file of [input, output]) if (existsSync(file)) unlinkSync(file);
    rmdirSync(dir);
  }
}

test('migration review names each inspected slot and gives bounded private coordinates', () =>
  exercise(({input, invoke}) => {
    writeFileSync(input, encode([surface, update([
      text({path: 'PRIVATE-PATH'}, 'PRIVATE-TEXT'),
      text({call: 'PRIVATE-FUNCTION'}, 'PRIVATE-CALL'),
      {id: 'PRIVATE-INPUT', component: 'TextField', value: {path: 'PRIVATE-INPUT-VALUE'}},
      {id: 'PRIVATE-BUTTON', component: 'Button', action: {event: {
        name: 'PRIVATE-EVENT', context: {privateKey: [{path: 'PRIVATE-ONE'}, {path: 'PRIVATE-TWO'},
          {call: 'PRIVATE-CALL-NAME'}]},
      }}},
    ])]));
    const plain = invoke('--include-input-values', '--include-event-context', '--strict');
    assert.equal(plain.status, 1, plain.stderr);
    assert.equal(JSON.parse(plain.stdout).candidateCount, 6);
    const review = invoke('--markdown', '--include-input-values', '--include-event-context', '--strict');
    assert.equal(review.status, 1, review.stderr);
    assert.match(review.stdout, /REVIEW REQUIRED/);
    assert.match(review.stdout, /Total candidate occurrences: 6/);
    assert.match(review.stdout, /Input values: 1 inspected; 1 candidates/);
    assert.match(review.stdout, /Button event contexts: 1 inspected; 3 candidates/);
    for (const row of ['| 2 | 0 | Text.text: review path -> @path |',
      '| 2 | 1 | Text.text: review call -> @call |', '| 2 | 2 | Input value: review path -> @path |',
      '| 2 | 3 | Button event context: review nested path -> @path |',
      '| 2 | 3 | Button event context: review nested call -> @call |'])
      assert.ok(review.stdout.includes(row), row);
    assert.match(review.stdout, /without a separate location row: 1/);
    assert.doesNotMatch(review.stdout + review.stderr, /PRIVATE-|privateKey/);
  }));

test('clean review distinguishes uninspected scopes and strict remains advisory-only', () =>
  exercise(({input, invoke}) => {
    writeFileSync(input, encode([surface, update([text({'@path': 'PRIVATE-PATH'}, 'PRIVATE-TEXT')])]));
    const review = invoke('--markdown', '--strict');
    assert.equal(review.status, 0, review.stderr);
    assert.match(review.stdout, /NO CANDIDATES DETECTED/);
    assert.match(review.stdout, /Input values: not inspected/);
    assert.match(review.stdout, /Button event contexts: not inspected/);
    assert.match(review.stdout, /Advisory only/);
    assert.doesNotMatch(review.stdout, /PRIVATE-/);
    const json = invoke();
    assert.equal(json.status, 0);
    assert.equal(JSON.parse(json.stdout).schemaVersion, 1);
  }));

test('strict artifact persists before exit 1; input and existing output are never overwritten', () =>
  exercise(({input, output, invoke}) => {
    const capture = encode([surface, update(Array.from({length: 35},
      (_, i) => text({path: 'PRIVATE-PATH'}, 'PRIVATE-TEXT-' + i)))]);
    writeFileSync(input, capture);
    const created = invoke('--markdown', '--strict', '--out', output);
    assert.equal(created.status, 1, created.stderr);
    assert.equal(created.stdout, '');
    const evidence = readFileSync(output, 'utf8');
    assert.match(evidence, /Total candidate occurrences: 35/);
    assert.match(evidence, /without a separate location row: 3/);
    assert.equal(evidence.split('\n').filter(line => /^\| 2 \|/.test(line)).length, 32);
    assert.doesNotMatch(evidence, /PRIVATE-/);
    for (const target of [input, output]) {
      const refused = invoke('--markdown', '--out', target);
      assert.equal(refused.status, 2);
      assert.match(refused.stderr, /already exists/);
      assert.doesNotMatch(refused.stderr, /PRIVATE-/);
    }
    assert.equal(readFileSync(input, 'utf8'), capture);
    assert.equal(readFileSync(output, 'utf8'), evidence);
  }));

test('invalid input or duplicate review options return 2 and never create output', () =>
  exercise(({input, output, invoke}) => {
    writeFileSync(input, '{"PRIVATE-INVALID":\n');
    const invalid = invoke('--markdown', '--out', output);
    assert.equal(invalid.status, 2);
    assert.equal(invalid.stdout, '');
    assert.equal(existsSync(output), false);
    assert.doesNotMatch(invalid.stderr, /PRIVATE-/);
    writeFileSync(input, encode([surface]));
    for (const flags of [['--markdown', '--markdown'], ['--out', output, '--out', output]]) {
      const duplicate = invoke(...flags);
      assert.equal(duplicate.status, 2);
      assert.equal(existsSync(output), false);
    }
  }));
