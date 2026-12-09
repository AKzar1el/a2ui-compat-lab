import assert from 'node:assert/strict';
import {decodeBrowserCapture, decodeCopilotKitBrowserCapture, decodeWebSocketBrowserCapture,
  decodeWebSocketBrowserTranscript, decodeExpectedClientActionFrame} from './browser-capture-replay.mjs';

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
const overflowing = valid.replace('"value":{"left"', '"value":{"number":1e400,"left"');
const zeroCollapses = ['1e-400', '-0'].map(token =>
  valid.replace('"value":{"left"', '"value":{"number":' + token + ',"left"'));
for (const source of [duplicate, deep, '\ufeff' + valid, overflowing, ...zeroCollapses]) {
  assert.throws(() => decodeBrowserCapture(jsonl(source)), /Invalid browser capture UTF-8 or JSONL/);
}
for (const source of [wrap(duplicate), wrap(deep), wrap(overflowing), ...zeroCollapses.map(wrap), '\ufeff' + wrap(valid),
  '{"a2ui_operations":[],"a2ui_operations":[' + valid + ']}']) {
  assert.throws(() => decodeCopilotKitBrowserCapture(Buffer.from(source)),
    /Invalid CopilotKit browser capture encoding or JSON/);
}

const wsMessage = {...message, version: 'v0.9.1'};
const server = JSON.stringify({kind: 'a2ui', message: wsMessage});
const action = {name: 'submit', surfaceId: 'fixture', sourceComponentId: 'button',
  context: {left: {text: '\ufeffvalue'}, right: {text: 'value'}}};
const dataModel = {text: '\ufeffvalue'};
const client = JSON.stringify({kind: 'action', message: {version: 'v0.9.1', action}, dataModel});
const transcript = (first, outbound) => jsonl([first, outbound, server].join('\n'));

assert.deepEqual(decodeWebSocketBrowserCapture(jsonl(server), true), [wsMessage]);
assert.deepEqual(decodeExpectedClientActionFrame(Buffer.from(client), true, true), {action, dataModel});
const decoded = decodeWebSocketBrowserTranscript(transcript(server, client), true, true);
assert.deepEqual(decoded.messages, [wsMessage, wsMessage]);
assert.deepEqual(decoded.expectedAction, action);
assert.deepEqual(decoded.expectedDataModel, dataModel);

const badServers = [
  '\ufeff' + server,
  server.replace('"value":{"left"', '"value":{"number":-1e400,"left"'),
  ...['1e-400', '-0'].map(token => server.replace('"value":{"left"',
    '"value":{"number":' + token + ',"left"')),
  server.replace('"kind":"a2ui"', '"kind":"PRIVATE_INPUT_SENTINEL","\\u006bind":"a2ui"'),
  server.replace('"version":"v0.9.1"', '"version":"PRIVATE_INPUT_SENTINEL","version":"v0.9.1"'),
  '{"kind":"a2ui","message":{"version":"v0.9.1","updateDataModel":{"value":' +
    '['.repeat(254) + 'null' + ']'.repeat(254) + '}}}',
];
for (const source of badServers) {
  assert.throws(() => decodeWebSocketBrowserCapture(jsonl(source), true),
    /^Error: Invalid A2UI WebSocket capture encoding or JSON$/);
  assert.throws(() => decodeWebSocketBrowserTranscript(transcript(source, client), true, true),
    /^Error: Invalid A2UI WebSocket transcript encoding or JSON$/);
}
const badClients = [
  '\ufeff' + client,
  client.replace('"dataModel":{', '"dataModel":{"number":1e400,'),
  ...['1e-400', '-0'].map(token => client.replace('"dataModel":{',
    '"dataModel":{"number":' + token + ',')),
  client.replace('"name":"submit"', '"name":"PRIVATE_INPUT_SENTINEL","\\u006eame":"submit"'),
  client.replace('"dataModel":', '"dataModel":null,"dataModel":'),
  client.replace('"dataModel":{"text":"\ufeffvalue"}',
    '"dataModel":' + '['.repeat(256) + 'null' + ']'.repeat(256)),
];
for (const source of badClients) {
  assert.throws(() => decodeExpectedClientActionFrame(Buffer.from(source), true, true),
    /^Error: Invalid expected client action frame encoding or JSON$/);
  assert.throws(() => decodeWebSocketBrowserTranscript(transcript(server, source), true, true),
    /^Error: Invalid A2UI WebSocket transcript encoding or JSON$/);
}
