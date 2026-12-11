import {test} from 'node:test';
import assert from 'node:assert/strict';
import {runDemo} from '../examples/custom-catalog-migration/demo.mjs';

function invoke(args) {
  const output = [], errors = [];
  const code = runDemo(args, {
    write: line => output.push(line),
    writeError: line => errors.push(line),
  });
  return {code, output, errors, report: output.length ? JSON.parse(output[0]) : null};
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
