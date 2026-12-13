import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, writeFileSync, unlinkSync, rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runDemo} from '../examples/custom-catalog-migration/demo.mjs';

function invoke(args) {
  const output = [], errors = [];
  const code = runDemo(args, {
    write: line => output.push(line),
    writeError: line => errors.push(line),
  });
  return {code, output, errors, report: output[0]?.startsWith('{') ? JSON.parse(output[0]) : null};
}

test('consumer demo runs the same capture through equivalent trusted catalog sets', () => {
  const {code, output, errors, report} = invoke([]);
  assert.equal(code, 0);
  assert.deepEqual(errors, []);
  assert.equal(output.length, 1);
  assert.equal(report.verdict, 'observed-match-clean');
  assert.equal(report.inputFrames, 4);
  assert.equal(report.chunksVerified, true);
  assert.equal(report.firstChangedIndex, null);
  assert.equal(report.before.appliedCount, 4);
  assert.deepEqual(report.before, report.after);
  assert.doesNotMatch(output[0], /example-private-|ExampleText|example\.invalid/);
});

test('consumer demo detects missing registration, including subsequent basic recovery', () => {
  const {code, output, errors, report} = invoke(['--simulate-missing-registration']);
  assert.equal(code, 1);
  assert.deepEqual(errors, []);
  assert.equal(output.length, 1);
  assert.equal(report.verdict, 'observed-drift');
  assert.equal(report.firstChangedIndex, 0);
  assert.equal(report.introducedRejections, 3);
  assert.equal(report.after.appliedCount, 1);
  assert.equal(report.after.rejectedCount, 3);
  assert.equal(report.after.safeToContinue, true);
  assert.doesNotMatch(output[0], /example-private-|ExampleText|example\.invalid/);
});

test('consumer demo rejects unsupported arguments without publishing a report', () => {
  for (const args of [['--unknown'], ['--simulate-missing-registration', '--extra']]) {
    const {code, output, errors, report} = invoke(args);
    assert.equal(code, 2);
    assert.deepEqual(output, []);
    assert.equal(report, null);
    assert.match(errors[0], /^Usage:/);
    assert.doesNotMatch(errors[0], /unknown|extra/);
  }
});

function captureDirectory(t) {
  const dir = mkdtempSync(join(tmpdir(), 'a2ui-catalog-demo-'));
  const files = [];
  t.after(() => {
    for (const file of files) unlinkSync(file);
    rmdirSync(dir);
  });
  return {dir, create(name, bytes) {
    const file = join(dir, name);
    writeFileSync(file, bytes, {flag: 'wx'});
    files.push(file);
    return file;
  }};
}

test('consumer demo accepts saved JSONL with the explicitly registered catalog', t => {
  const {create} = captureDirectory(t);
  const surfaceId = 'example-private-surface';
  const file = create('private-capture.jsonl', [
    {version:'v0.9', createSurface:{surfaceId, catalogId:'https://example.invalid/a2ui/migration-demo/v0_9'}},
    {version:'v0.9', updateDataModel:{surfaceId, path:'/', value:{label:'example-private-value'}}},
    {version:'v0.9', updateComponents:{surfaceId, components:[
      {id:'root', component:'ExampleText', text:{path:'/label'}},
    ]}},
    {version:'v0.9', createSurface:{surfaceId:'basic-control', catalogId:'__BASIC_CATALOG__'}},
  ].map(message => JSON.stringify(message)).join('\n') + '\n');
  for (const simulate of [false, true]) {
    const args = simulate ? ['--simulate-missing-registration'] : [];
    const saved = invoke(['--capture', file, ...args]);
    assert.deepEqual(saved, invoke(args));
    assert.equal(saved.code, simulate ? 1 : 0);
    assert.doesNotMatch(saved.output[0], /private-capture|example-private-|ExampleText|example\.invalid/);
    if (simulate) {
      assert.equal(saved.report.introducedRejections, 3);
      assert.equal(saved.report.after.appliedCount, 1);
    }
  }
  assert.deepEqual(invoke(['--simulate-missing-registration', '--capture', file]),
    invoke(['--capture', file, '--simulate-missing-registration']));
});

test('saved capture errors are bounded and redacted without a report', t => {
  const {dir, create} = captureDirectory(t);
  const files = [dir, join(dir, 'missing-private.jsonl'),
    create('empty-private.jsonl', ''),
    create('large-private.jsonl', Buffer.alloc(512 * 1024 + 1, 10)),
    create('malformed-private.jsonl', '{"private-value":true}\n'),
    create('unterminated-private.jsonl', '{"private-value":true}')];
  for (const file of files) {
    const result = invoke(['--capture', file]);
    assert.equal(result.code, 2);
    assert.deepEqual(result.output, []);
    assert.deepEqual(result.errors, ['Custom catalog migration demo failed.']);
  }
  for (const args of [['--capture'], ['--capture', '--simulate-missing-registration'],
    ['--capture', files[1], '--capture', files[1]],
    ['--simulate-missing-registration', '--simulate-missing-registration']]) {
    const result = invoke(args);
    assert.equal(result.code, 2);
    assert.deepEqual(result.output, []);
    assert.match(result.errors[0], /^Usage:/);
    assert.doesNotMatch(result.errors[0], /missing-private/);
  }
});

test('Markdown review preserves clean and drift exit codes and shows actionable frame coordinates', () => {
  const clean = invoke(['--markdown']);
  assert.equal(clean.code, 0);
  assert.deepEqual(clean.errors, []);
  assert.equal(clean.output.length, 1);
  assert.match(clean.output[0], /Verdict: \*\*observed-match-clean\*\*/);
  assert.match(clean.output[0], /\| Applied frames \| 4 \| 4 \|/);
  assert.match(clean.output[0], /First changed frame \(zero-based\): none/);
  assert.match(clean.output[0], /No changed observed frames/);
  const drift = invoke(['--markdown', '--simulate-missing-registration']);
  assert.equal(drift.code, 1);
  assert.deepEqual(drift.errors, []);
  assert.match(drift.output[0], /Verdict: \*\*observed-drift\*\*/);
  assert.match(drift.output[0], /\| Rejected frames \| 0 \| 3 \|/);
  assert.match(drift.output[0], /Introduced rejections: 3/);
  assert.match(drift.output[0], /First changed frame \(zero-based\): 0/);
  assert.match(drift.output[0], /\| 0 \| createSurface \| applied \| rejected \| outcome, error-source, observed-state \|/);
  assert.match(drift.output[0], /safe continuation does not erase drift/);
  for (const result of [clean, drift]) {
    assert.match(result.output[0], /Byte chunks verified: yes/);
    assert.doesNotMatch(result.output[0], /example-private-|ExampleText|example\.invalid|Catalog not found/);
  }
  assert.deepEqual(drift, invoke(['--simulate-missing-registration', '--markdown']));
});

test('Markdown review does not report equal rejections as success or expose saved capture content', t => {
  const {create} = captureDirectory(t);
  const file = create('private-input.jsonl', JSON.stringify({
    version:'v0.9', createSurface:{surfaceId:'private-surface', catalogId:'https://example.invalid/private-unregistered'},
  }) + '\n');
  const result = invoke(['--capture', file, '--markdown']);
  assert.equal(result.code, 1);
  assert.deepEqual(result.errors, []);
  assert.match(result.output[0], /Verdict: \*\*observed-match-with-rejections\*\*/);
  assert.match(result.output[0], /\| Rejected frames \| 1 \| 1 \|/);
  assert.match(result.output[0], /Investigate the rejected frames/);
  assert.doesNotMatch(result.output[0], /private-input|private-surface|private-unregistered|example\.invalid|Catalog not found/);
  const malformed = create('private-malformed.jsonl', '{"private-value":true}\n');
  const invalid = invoke(['--markdown', '--capture', malformed]);
  assert.equal(invalid.code, 2);
  assert.deepEqual(invalid.output, []);
  assert.deepEqual(invalid.errors, ['Custom catalog migration demo failed.']);
  const duplicate = invoke(['--markdown', '--markdown']);
  assert.equal(duplicate.code, 2);
  assert.deepEqual(duplicate.output, []);
  assert.match(duplicate.errors[0], /^Usage:/);
});

test('JUnit migration gate reports a clean match and a missing registration as distinct CI outcomes', () => {
  const clean = invoke(['--junit']);
  assert.equal(clean.code, 0);
  assert.deepEqual(clean.errors, []);
  assert.equal(clean.output.length, 1);
  assert.match(clean.output[0], /<testsuite name="a2ui-trusted-catalog-migration" tests="1" failures="0" errors="0">/);
  assert.doesNotMatch(clean.output[0], /<failure\b/);
  const drift = invoke(['--junit', '--simulate-missing-registration']);
  assert.equal(drift.code, 1);
  assert.deepEqual(drift.errors, []);
  assert.match(drift.output[0], /tests="1" failures="1" errors="0"/);
  assert.match(drift.output[0], /<failure message="observed-drift">/);
  assert.match(drift.output[0], /First changed frame \(zero-based\): 0/);
  assert.match(drift.output[0], /Introduced rejections: 3/);
  for (const result of [clean, drift]) {
    assert.match(result.output[0], /Byte chunks verified: yes/);
    assert.doesNotMatch(result.output[0], /example-private-|ExampleText|example\.invalid|Catalog not found/);
  }
  assert.deepEqual(drift, invoke(['--simulate-missing-registration', '--junit']));
});

test('JUnit treats equal rejections as failed and invalid input as no report', t => {
  const {create} = captureDirectory(t);
  const file = create('private-input.xml.jsonl', JSON.stringify({
    version:'v0.9', createSurface:{surfaceId:'private-surface', catalogId:'https://example.invalid/private-unregistered'},
  }) + '\n');
  const result = invoke(['--capture', file, '--junit']);
  assert.equal(result.code, 1);
  assert.deepEqual(result.errors, []);
  assert.match(result.output[0], /<failure message="observed-match-with-rejections">/);
  assert.match(result.output[0], /Rejected frames \(before\/candidate\): 1\/1/);
  assert.doesNotMatch(result.output[0], /private-input|private-surface|private-unregistered|example\.invalid|Catalog not found/);
  const malformed = create('private-malformed.jsonl', '{"private-value":true}\n');
  for (const args of [['--junit', '--capture', malformed], ['--junit', '--markdown'],
    ['--markdown', '--junit'], ['--junit', '--junit']]) {
    const invalid = invoke(args);
    assert.equal(invalid.code, 2);
    assert.deepEqual(invalid.output, []);
    assert.doesNotMatch(invalid.errors.join('\n'), /private-malformed|private-value/);
  }
});

test('checked-in saved consumer capture reproduces both JUnit gate outcomes', () => {
  const capture = fileURLToPath(new URL(
    '../examples/custom-catalog-migration/capture.jsonl', import.meta.url));
  for (const flags of [[], ['--simulate-missing-registration']]) {
    const saved = invoke(['--capture', capture, '--junit', ...flags]);
    assert.deepEqual(saved, invoke(['--junit', ...flags]));
    assert.equal(saved.code, flags.length ? 1 : 0);
    assert.doesNotMatch(saved.output[0], /example-private-|ExampleText|example\.invalid/);
  }
});
