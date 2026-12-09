import assert from 'node:assert/strict';
import {decodeBrowserCapture, decodeCopilotKitBrowserCapture} from './browser-capture-replay.mjs';

const message = {version: 'v0.9', updateDataModel: {surfaceId: 'fixture',
  value: {left: {text: '\ufeffvalue'}, right: {text: 'value'}}}};
const valid = JSON.stringify(message);
const duplicate = valid.replace('"version":"v0.9"',
  '"version":"PRIVATE_INPUT_SENTINEL","\\u0076ersion":"v0.9"');
const deep = valid.replace('"value":{"left"', '"value":' + '['.repeat(257) +
  'null' + ']'.repeat(257) + ',"ignored":{"left"');
const wrap = source => '{"a2ui_operations":[' + source + ']}';
const jsonl = source => Buffer.from(source + '\n');
const wrapper = source => Buffer.from(wrap(source));

assert.deepEqual(decodeBrowserCapture(jsonl(valid)), [message]);
assert.deepEqual(decodeCopilotKitBrowserCapture(wrapper(valid)), [message]);
for (const source of [duplicate, deep, '\ufeff' + valid]) {
  assert.throws(() => decodeBrowserCapture(jsonl(source)), /Invalid browser capture UTF-8 or JSONL/);
}
for (const source of [wrap(duplicate), wrap(deep), '\ufeff' + wrap(valid),
  '{"a2ui_operations":[],"a2ui_operations":[' + valid + ']}']) {
  assert.throws(() => decodeCopilotKitBrowserCapture(Buffer.from(source)),
    /Invalid CopilotKit browser capture encoding or JSON/);
}
