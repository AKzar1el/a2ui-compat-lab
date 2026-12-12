import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseErrorBoundaryOptions} from '../src/browser-capture-error-boundary-compare.mjs';

const base = ['--before-capture', 'old.jsonl', '--after-capture', 'new.jsonl'];

test('paired browser diagnostics select saved server frame formats and independent version opt-ins', () => {
  const options = parseErrorBoundaryOptions([...base,
    '--before-input-format', 'websocket-frames', '--before-accept-v091',
    '--after-input-format', 'jsonl']);
  assert.equal(options['before-input-format'], 'websocket-frames');
  assert.equal(options['before-accept-v091'], true);
  assert.equal(options['after-accept-v091'], undefined);
  const inverse = parseErrorBoundaryOptions([...base, '--after-accept-v091',
    '--after-input-format', 'websocket-frames']);
  assert.equal(inverse['after-input-format'], 'websocket-frames');
  assert.equal(inverse['after-accept-v091'], true);
  assert.equal(inverse['before-accept-v091'], undefined);
  const jsonl = parseErrorBoundaryOptions([...base, '--before-accept-v091']);
  assert.equal(jsonl['before-input-format'], undefined);
  assert.equal(jsonl['before-accept-v091'], true);
});

test('paired browser diagnostics keep normalization opt-in and refuse unsupported combinations', () => {
  const defaults = parseErrorBoundaryOptions(base);
  assert.equal(defaults['before-accept-v091'], undefined);
  assert.equal(defaults['after-accept-v091'], undefined);
  for (const flags of [
    ['--before-accept-v091', '--before-accept-v091'],
    ['--after-accept-v091', '--after-accept-v091'],
    ['--before-input-format', 'copilotkit-operations', '--before-accept-v091'],
    ['--after-accept-v091', '--after-input-format', 'copilotkit-operations'],
    ['--before-input-format', 'websocket-transcript'],
    ['--after-input-format', 'websocket-frames', '--compat-copilotkit-basic-catalog'],
  ]) assert.throws(() => parseErrorBoundaryOptions([...base, ...flags]),
    /Invalid private capture comparison/);
});
