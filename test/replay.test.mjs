import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseJsonLines, parseJsonLinesBytes, replayV09} from '../src/replay.mjs';

const messages = [
  {version: 'v0.9', createSurface: {surfaceId: 'replay', catalogId: '__BASIC_CATALOG__'}},
  {version: 'v0.9', updateComponents: {surfaceId: 'replay', components: [
    {id: 'root', component: 'Column', children: ['greeting', 'detail']},
    {id: 'greeting', component: 'Text', text: {path: '/title'}},
    {id: 'detail', component: 'Text', text: {path: '/body'}},
  ]}},
  {version: 'v0.9', updateDataModel: {surfaceId: 'replay', path: '/', value: {title: 'Hello', body: 'First'}}},
  {version: 'v0.9', updateDataModel: {surfaceId: 'replay', path: '/title', value: 'Updated'}},
  {version: 'v0.9', deleteSurface: {surfaceId: 'replay'}},
];

test('actual published A2UI v0.9 processor replays component, data and disposal lifecycle', () => {
  const result = replayV09(messages);
  assert.equal(result.snapshots.length, 5);
  assert.equal(result.snapshots[0].exists, true);
  assert.deepEqual(result.snapshots[1].components, ['root', 'greeting', 'detail']);
  assert.deepEqual(result.snapshots[2].data, {title: 'Hello', body: 'First'});
  assert.deepEqual(result.snapshots[3].data, {title: 'Updated', body: 'First'});
  assert.equal(result.snapshots[4].exists, false);
});

test('JSONL chunk boundaries do not change A2UI state sequence', () => {
  const jsonl = messages.map(x => JSON.stringify(x)).join('\n') + '\n';
  const tinyChunks = jsonl.match(/.{1,7}/gs) ?? [];
  const largerChunks = jsonl.match(/.{1,57}/gs) ?? [];
  const direct = replayV09(messages);
  assert.deepEqual(replayV09(parseJsonLines(tinyChunks)), direct);
  assert.deepEqual(replayV09(parseJsonLines(largerChunks)), direct);
});

test('incomplete and oversized JSONL messages fail closed', () => {
  assert.throws(() => parseJsonLines(['{"version":"v0.9"']), /Incomplete/);
  assert.throws(() => parseJsonLines(['{"oversized":"' + 'a'.repeat(200) + '"}\n'], {maxLineBytes: 100}), /exceeds/);
});

test('JSONL framing does not discard non-JSON whitespace or byte-order marks', () => {
  for (const invalid of ['\u00a0{}\n', '{}\u2028\n', '\u000b\n', '\ufeff{}\n', '{}\n\ufeff{}\n', '{}\n\u00a0']) {
    assert.throws(() => parseJsonLines(invalid.split('')), SyntaxError);
    assert.throws(() => parseJsonLinesBytes([...Buffer.from(invalid)].map(byte => Uint8Array.of(byte))), SyntaxError);
  }
  const valid = ' \t\r\n\t{"label":"\u00a0\ufeff\u2028"} \r\n';
  const expected = [{label: '\u00a0\ufeff\u2028'}];
  assert.deepEqual(parseJsonLines(valid.split('')), expected);
  assert.deepEqual(parseJsonLinesBytes([Buffer.from(valid)]), expected);
});

test('text and byte JSONL parsers reject ambiguous object members and excessive depth', () => {
  const invalid = [
    ['{"version":"v1.0","version":"v0.9"}', /duplicate object members/],
    ['{"data":{"secret":1,"\\u0073ecret":2}}', /duplicate object members/],
    ['['.repeat(257) + '0' + ']'.repeat(257), /exceeds 256 nesting levels/],
  ];
  for (const [json, expected] of invalid) {
    const line = json + '\n';
    assert.throws(() => parseJsonLines(line.split('')), expected);
    assert.throws(() => parseJsonLinesBytes([...Buffer.from(line)].map(byte => Uint8Array.of(byte))), expected);
  }
  const valid = '{"a":{"id":1},"b":{"id":2},"text":"{\\"id\\":0}"}\n';
  assert.deepEqual(parseJsonLines(valid.split('')), [JSON.parse(valid)]);
  assert.deepEqual(parseJsonLinesBytes([Buffer.from(valid)]), [JSON.parse(valid)]);
});

test('JSONL refuses numeric overflow instead of silently turning it into null evidence', () => {
  for (const json of ['{"value":1e400}', '{"value":[-1E+400]}', '1e999']) {
    const line = json + '\n';
    assert.throws(() => parseJsonLines(line.split('')), /non-finite JSON number/);
    assert.throws(() => parseJsonLinesBytes([Buffer.from(line)]), /non-finite JSON number/);
  }
  const valid = '{"value":[1.7976931348623157e308,-2.5e-2,0],"text":"1e400"}\n';
  assert.deepEqual(parseJsonLines([valid]), [JSON.parse(valid)]);
  assert.deepEqual(parseJsonLinesBytes([Buffer.from(valid)]), [JSON.parse(valid)]);
});

test('JSONL refuses numeric zero collapse without rejecting real zero or subnormal values', () => {
  for (const token of ['-0', '-0.0e2', '1e-400', '-1e-400', '0.0001e-400']) {
    const line = '{"value":[' + token + ']}\n';
    assert.throws(() => parseJsonLines(line.split('')), /negative zero|underflow/);
    assert.throws(() => parseJsonLinesBytes([Buffer.from(line)]), /negative zero|underflow/);
  }
  const valid = '{"value":[0,0.0e-400,0e123,5e-324,-5e-324],"text":"-0 1e-400"}\n';
  assert.deepEqual(parseJsonLines([valid]), [JSON.parse(valid)]);
  assert.deepEqual(parseJsonLinesBytes([Buffer.from(valid)]), [JSON.parse(valid)]);
});

test('arbitrary UTF-8 byte boundaries preserve published A2UI SDK state and unicode', () => {
  const localized = structuredClone(messages);
  localized[2].updateDataModel.value = {title: 'Čebelica 🌍', body: 'こんにちは'};
  localized[3].updateDataModel.value = 'Здраво 👋';
  const bytes = Buffer.from(localized.map(JSON.stringify).join('\n') + '\n');
  const expected = replayV09(localized);
  assert.deepEqual(expected.snapshots[2].data, {title: 'Čebelica 🌍', body: 'こんにちは'});

  for (const size of [1, 2, 3, 4, 7, 57, bytes.length]) {
    const chunks = [];
    for (let index = 0; index < bytes.length; index += size)
      chunks.push(bytes.subarray(index, index + size));
    assert.deepEqual(replayV09(parseJsonLinesBytes(chunks)), expected, 'byte size ' + size);
  }
});

test('UTF-8 byte parser rejects invalid sequences, truncation and excess resources', () => {
  const line = Buffer.from('{"label":"é🌍"}\n');
  assert.deepEqual(parseJsonLinesBytes([line], {maxLineBytes: line.length - 1}), [{label: 'é🌍'}]);
  assert.throws(() => parseJsonLinesBytes([line], {maxLineBytes: line.length - 2}), /exceeds byte limit/);
  assert.throws(() => parseJsonLinesBytes([Uint8Array.from([0xc3, 0x28, 0x0a])]), /encoded data|UTF-8|valid for encoding/i);
  assert.throws(() => parseJsonLinesBytes([line.subarray(0, -1)]), /Incomplete trailing/);
  assert.throws(() => parseJsonLinesBytes(['{"text":"wrong input"}\n']), /Uint8Array or Buffer/);
  assert.throws(() => parseJsonLinesBytes([line], {maxMessages: 0}), /Invalid message limit/);
  assert.throws(() => parseJsonLinesBytes([line, line], {maxMessages: 1}), /count exceeds limit/);
  assert.deepEqual(parseJsonLinesBytes([Buffer.from('\r\n  \r\n{"ok":true}\r\n')]), [{ok: true}]);
});

test('text JSONL enforces untrimmed line byte limits before parsing', () => {
  const padded = '{"ok":true}' + ' '.repeat(2048) + '\n';
  assert.throws(() => parseJsonLines([padded], {maxLineBytes: 32}), /exceeds byte limit/);
  assert.throws(() => parseJsonLines([padded.slice(0, 32), padded.slice(32)], {maxLineBytes: 32}), /exceeds byte limit/);
  assert.throws(() => parseJsonLines([' '.repeat(100) + '\n'], {maxLineBytes: 32}), /exceeds byte limit/);
  assert.throws(() => parseJsonLines(['{"ok":true}\r\n'], {maxLineBytes: 11}), /exceeds byte limit/);
  assert.deepEqual(parseJsonLines(['{"ok":true}\r\n'], {maxLineBytes: 12}), [{ok: true}]);
});

test('text JSONL bounds message counts and preserves split UTF-16 surrogate pairs', () => {
  const line = JSON.stringify({label: 'Čebelica 🌍'}) + '\n';
  const bytes = Buffer.byteLength(line.slice(0, -1), 'utf8');
  assert.deepEqual(parseJsonLines(line.split(''), {maxLineBytes: bytes}), [{label: 'Čebelica 🌍'}]);
  assert.throws(() => parseJsonLines(line.split(''), {maxLineBytes: bytes - 1}), /exceeds byte limit/);
  assert.throws(() => parseJsonLines(['{}\n{}\n'], {maxMessages: 1}), /message count exceeds limit/);
  assert.throws(() => parseJsonLines(['{}\n'], {maxMessages: 0}), /Invalid message limit/);
  assert.throws(() => parseJsonLines(['{}\n'], {maxLineBytes: Number.MAX_SAFE_INTEGER + 1}), /Invalid line limit/);
});
