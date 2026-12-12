import {assertUniqueJsonMembers} from './json-member-evidence.mjs';

// Keep the existing browser importer limits for both browser and headless
// server-frame imports. This module has no browser or renderer dependencies.
export const MAX_INPUT_BYTES = 512 * 1024;
export const MAX_LINE_BYTES = 64 * 1024;
export const MAX_EVENTS = 100;
export const OPERATIONS = ['createSurface', 'updateComponents', 'updateDataModel', 'deleteSurface'];

export const supportedCaptureVersion = (version, acceptV091 = false) =>
  version === 'v0.9' || (acceptV091 && version === 'v0.9.1');

export function decodeBoundedV09Capture(raw, acceptV091 = false) {
  if (typeof acceptV091 !== 'boolean') throw new Error('Invalid browser capture version option');
  if (!Buffer.isBuffer(raw) || raw.length < 2 || raw.length > MAX_INPUT_BYTES ||
      raw.at(-1) !== 10)
    throw new Error('Invalid browser capture size or JSONL newline');
  const lines = [];
  let previous = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] !== 10) continue;
    if (i - previous > MAX_LINE_BYTES || lines.length >= MAX_EVENTS)
      throw new Error('Invalid browser capture line or event count');
    lines.push(raw.subarray(previous, i));
    previous = i + 1;
  }
  let events;
  try {
    const decoder = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true});
    events = lines.map(line => {
      const contents = decoder.decode(line);
      const message = JSON.parse(contents);
      assertUniqueJsonMembers(contents, 'Browser capture JSON');
      return message;
    });
  } catch {
    throw new Error('Invalid browser capture UTF-8 or JSONL');
  }
  for (const message of events) {
    if (!message || typeof message !== 'object' || Array.isArray(message) ||
        !supportedCaptureVersion(message.version, acceptV091) ||
        OPERATIONS.filter(operation => Object.hasOwn(message, operation)).length !== 1)
      throw new Error('Invalid browser capture v0.9 message');
  }
  return events;
}

/** Server-to-client frames from the independent Go/React WebSocket producer.
 * This is an explicit transport import, not a network connection or a claim
 * that the producer's complete live application was executed here. */
export function decodeWebSocketServerCapture(raw, acceptV091 = false) {
  if (typeof acceptV091 !== 'boolean' || !Buffer.isBuffer(raw) ||
      raw.length < 2 || raw.length > MAX_INPUT_BYTES || raw.at(-1) !== 10)
    throw new Error('Invalid A2UI WebSocket capture size or option');
  const messages = [];
  const decoder = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true});
  let frameStart = 0;
  let frames = 0;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] !== 10) continue;
    if (i - frameStart > MAX_LINE_BYTES || ++frames > MAX_EVENTS * 2 + 2)
      throw new Error('Invalid A2UI WebSocket capture frame limit');
    let frame;
    try {
      const contents = decoder.decode(raw.subarray(frameStart, i));
      frame = JSON.parse(contents);
      assertUniqueJsonMembers(contents, 'WebSocket capture JSON');
    } catch {
      throw new Error('Invalid A2UI WebSocket capture encoding or JSON');
    }
    frameStart = i + 1;
    if (!frame || typeof frame !== 'object' || Array.isArray(frame) ||
        Object.keys(frame).length !== 2)
      throw new Error('Invalid A2UI WebSocket server frame');
    if (frame.kind === 'status' && ['thinking', 'idle'].includes(frame.state)) continue;
    if (frame.kind !== 'a2ui' || !frame.message ||
        typeof frame.message !== 'object' || Array.isArray(frame.message) ||
        messages.length >= MAX_EVENTS)
      throw new Error('Invalid A2UI WebSocket server frame');
    messages.push(frame.message);
  }
  if (!messages.length) throw new Error('Invalid A2UI WebSocket capture: no A2UI messages');
  // Reuse the exact existing JSONL and protocol validation. No private
  // values or server-provided error messages enter diagnostics.
  return decodeBoundedV09Capture(Buffer.from(messages.map(message =>
    JSON.stringify(message)).join('\n') + '\n'), acceptV091);
}

