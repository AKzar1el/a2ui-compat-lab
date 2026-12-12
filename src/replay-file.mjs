#!/usr/bin/env node
import {createHash, createHmac} from 'node:crypto';
import {mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {parseJsonLines, parseJsonLinesBytes, replayV09} from './replay.mjs';
import {installedWebCoreLabel} from './implementation-provenance.mjs';
import {assertUniqueJsonMembers} from './json-member-evidence.mjs';
import {decodeWebSocketServerCapture} from './websocket-server-capture.mjs';

const MAX_INPUT_BYTES = 4 * 1024 * 1024;
const MAX_LINE_BYTES = 256 * 1024;
const MAX_FRAMES = 10000;
// Keep the opt-in 1-byte transport replay bounded on real-world captures.
const MAX_CHUNK_VERIFY_BYTES = 512 * 1024;
const USAGE = 'Usage: node src/replay-file.mjs --input capture.jsonl [--out report.json] [--verify-chunks] [--summary] [--stream-efficiency] [--input-format jsonl|copilotkit-operations|websocket-frames] [--accept-v091]';

// Emit only protocol-defined operation names; never copy producer-controlled keys.
const EVENT_OPERATIONS = ['createSurface', 'updateComponents', 'updateDataModel', 'deleteSurface'];
function safeOperation(message) {
  if (!message || typeof message !== 'object' || Array.isArray(message)) return 'unclassified';
  const names = EVENT_OPERATIONS.filter(name => Object.hasOwn(message, name));
  return names.length === 1 ? names[0] : 'unclassified';
}


/** Estimate repeated UTF-8 growing string payloads in v0.9 replace streams.
 * This measures neither wire bytes nor a supported append protocol. */
function estimateStringReplaceBytes(messages) {
  const runs = new Map();
  const result = {growingRuns: 0, growingUpdates: 0,
    replacementValueBytes: 0, incrementalValueBytes: 0};
  const close = key => {
    const run = runs.get(key);
    if (run?.growths > 0) {
      result.growingRuns++;
      result.growingUpdates += run.growths;
      result.replacementValueBytes += run.fullBytes;
      result.incrementalValueBytes += run.deltaBytes;
    }
    runs.delete(key);
  };
  const intersects = (a, b) => a === b || a === '/' || b === '/' ||
    a.startsWith(b + '/') || b.startsWith(a + '/');
  for (const message of messages) {
    const lifecycle = message?.createSurface ?? message?.deleteSurface;
    if (lifecycle) {
      for (const [key, run] of runs)
        if (run.surfaceId === lifecycle.surfaceId) close(key);
    }
    const update = message?.updateDataModel;
    if (!update || typeof update.surfaceId !== 'string' ||
        (update.path !== undefined && typeof update.path !== 'string')) continue;
    const {surfaceId, value} = update;
    // The published v0.9 SDK defaults an omitted path to root and ignores empty
    // slash-separated segments. Match its path identity before tracking growth.
    const path = '/' + (update.path ?? '').split('/').filter(Boolean).join('/');
    const key = JSON.stringify([surfaceId, path]);
    for (const [other, run] of runs)
      if (other !== key && run.surfaceId === surfaceId && intersects(run.path, path))
        close(other);
    // Escaped lone surrogates can arrive in valid JSON. Their UTF-8 replacement
    // bytes are not a stable prefix when a later update completes the pair.
    if (typeof value !== 'string' || !value.isWellFormed()) {
      close(key);
      continue;
    }
    const fullBytes = Buffer.byteLength(value, 'utf8');
    const old = runs.get(key);
    if (old && value.length > old.value.length && value.startsWith(old.value)) {
      old.growths++;
      old.fullBytes += fullBytes;
      old.deltaBytes += Buffer.byteLength(value.slice(old.value.length), 'utf8');
      old.value = value;
    } else {
      if (old) close(key);
      runs.set(key, {surfaceId, path, value, growths: 0, fullBytes, deltaBytes: fullBytes});
    }
  }
  for (const key of runs.keys()) close(key);
  return {...result, amplificationFactor: result.incrementalValueBytes
    ? Math.round(result.replacementValueBytes / result.incrementalValueBytes * 100) / 100
    : null};
}

// This CLI handles local captures only: never fetch, upload or run supplied code.
function options(argv) {
  if (argv.length === 1 && argv[0] === '--help') return {help: true};
  const result = {};
  let verifyChunks = false;
  let summary = false;
  let streamEfficiency = false;
  let internalSurfaceTargetDigests = false;
  let acceptV091 = false;
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (key === '--accept-v091') {
      if (acceptV091) throw new Error(USAGE);
      acceptV091 = true;
      continue;
    }
    if (key === '--summary') {
      if (summary) throw new Error(USAGE);
      summary = true;
      continue;
    }
    if (key === '--stream-efficiency') {
      if (streamEfficiency) throw new Error(USAGE);
      streamEfficiency = true;
      continue;
    }
    if (key === '--verify-chunks') {
      if (verifyChunks) throw new Error(USAGE);
      verifyChunks = true;
      continue;
    }
    // Internal child-only evidence: never persisted by this CLI or exposed by its public summary.
    if (key === '--internal-surface-target-digests') {
      if (internalSurfaceTargetDigests) throw new Error(USAGE);
      internalSurfaceTargetDigests = true;
      continue;
    }
    const next = argv[++i];
    if ((key !== '--input' && key !== '--out' && key !== '--input-format') || !next || next.startsWith('--') || result[key])
      throw new Error(USAGE);
    result[key] = next;
  }
  const inputFormat = result['--input-format'] ?? 'jsonl';
  if (!result['--input'] || !['jsonl', 'copilotkit-operations', 'websocket-frames'].includes(inputFormat) ||
      (streamEfficiency && !summary) ||
      (internalSurfaceTargetDigests && (!summary || result['--out'] ||
        !/^[a-f0-9]{64}$/.test(process.env.A2UI_PRIVATE_SURFACE_TARGET_KEY ?? ''))) ||
      (inputFormat !== 'jsonl' && !summary) ||
      (acceptV091 && inputFormat !== 'websocket-frames')) throw new Error(USAGE);
  return {
    input: resolve(result['--input']),
    inputFormat,
    out: result['--out'] ? resolve(result['--out']) : null,
    verifyChunks,
    summary,
    streamEfficiency,
    internalSurfaceTargetDigests,
    acceptV091,
  };
}

function* byteChunks(raw, size) {
  for (let offset = 0; offset < raw.length; offset += size)
    yield raw.subarray(offset, offset + size);
}

// Errors thrown while interpreting user captures may include private JSON or surface IDs.
function redactCaptureError(stage, run) {
  try {
    return run();
  } catch {
    throw new Error('Capture ' + stage + ' failed; input contents omitted');
  }
}

/** Accept the public CopilotKit Python helper's explicit a2ui_operations wrapper.
 * No transport/network calls; raw producer values are never emitted in summary mode. */
function decodeCopilotKitOperations(raw) {
  let contents, container;
  try {
    contents = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(raw);
    container = JSON.parse(contents);
  } catch {
    throw new SyntaxError('Capture CopilotKit wrapper is not valid UTF-8 or JSON; input omitted');
  }
  assertUniqueJsonMembers(contents, 'Capture JSON');
  if (!container || typeof container !== 'object' || Array.isArray(container) ||
      Object.keys(container).length !== 1 || !Array.isArray(container.a2ui_operations) ||
      container.a2ui_operations.length === 0 ||
      container.a2ui_operations.length > MAX_FRAMES)
    throw new SyntaxError('Capture CopilotKit wrapper must contain 1 to 10,000 operations only');
  for (const operation of container.a2ui_operations) {
    if (!operation || typeof operation !== 'object' || Array.isArray(operation) ||
        operation.version !== 'v0.9' || Object.keys(operation).length !== 2 ||
        EVENT_OPERATIONS.filter(key => Object.hasOwn(operation, key)).length !== 1 ||
        !EVENT_OPERATIONS.some(key => Object.hasOwn(operation, key) &&
          operation[key] && typeof operation[key] === 'object' && !Array.isArray(operation[key])))
      throw new SyntaxError('Capture CopilotKit operation is not an explicit v0.9 message');
  }
  const normalized = Buffer.from(container.a2ui_operations.map(operation =>
    JSON.stringify(operation)).join('\n') + '\n', 'utf8');
  if (normalized.length > MAX_INPUT_BYTES)
    throw new RangeError('Normalized CopilotKit capture exceeds 4 MiB');
  return normalized;
}
// The imported stream is an explicit normalized v0.9 replay, not proof of
// native v0.9.1 support or original WebSocket transport chunk equivalence.
function decodeWebSocketOperations(raw, acceptV091) {
  const messages = redactCaptureError('WebSocket decoding', () =>
    decodeWebSocketServerCapture(raw, acceptV091));
  return Buffer.from(messages.map(message => JSON.stringify(message.version === 'v0.9.1'
    ? {...message, version: 'v0.9'} : message)).join('\n') + '\n', 'utf8');
}
function replayCapture(raw, {verifyChunks = false, summary = false, streamEfficiency = false} = {}) {
  if (raw.length === 0 || raw.length > MAX_INPUT_BYTES)
    throw new RangeError('Capture must be 1 byte to 4 MiB');
  if (verifyChunks && raw.length > MAX_CHUNK_VERIFY_BYTES)
    throw new RangeError('Chunk verification is limited to captures of 512 KiB or less');
  // Validate raw bytes BEFORE the older text parser's whitespace normalization.
  // This remains safe even when testing older installed harness versions.
  let start = 0;
  let frames = 0;
  for (let offset = 0; offset < raw.length; offset++) {
    if (raw[offset] !== 10) continue;
    if (offset - start > MAX_LINE_BYTES)
      throw new RangeError('JSONL frame exceeds 256 KiB untrimmed byte limit');
    frames++;
    if (frames > MAX_FRAMES) throw new RangeError('Capture exceeds 10,000 JSONL frames');
    start = offset + 1;
  }
  if (start !== raw.length) throw new SyntaxError('Capture must end with a JSONL newline');
  if (frames === 0) throw new SyntaxError('Capture contains no JSONL frames');
  const text = redactCaptureError('UTF-8 decoding', () =>
    new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(raw));
  const messages = redactCaptureError('JSONL parsing', () =>
    parseJsonLines([text], {maxLineBytes: MAX_LINE_BYTES}));
  if (!messages.length) throw new SyntaxError('Capture has no A2UI messages');
  const replay = redactCaptureError('SDK replay', () => replayV09(messages));
  const report = {
    schemaVersion: 1,
    protocol: 'v0.9',
    implementation: installedWebCoreLabel() + ' MessageProcessor',
    note: 'Real SDK headless replay; not browser rendering or conformance certification',
    captureSha256: createHash('sha256').update(raw).digest('hex'),
    captureBytes: raw.length,
    events: messages.length,
    replay,
  };
  if (summary) report.eventOperations = messages.map(safeOperation);
  if (streamEfficiency) report.streamEfficiency = estimateStringReplaceBytes(messages);
  if (verifyChunks) {
    const baseline = JSON.stringify(replay);
    const chunkSizes = [1, 7, 57, raw.length];
    const trials = chunkSizes.map(chunkSizeBytes => ({
      chunkSizeBytes,
      chunks: Math.ceil(raw.length / chunkSizeBytes),
      matches: redactCaptureError('byte-chunk verification', () =>
        JSON.stringify(replayV09(parseJsonLinesBytes(byteChunks(raw, chunkSizeBytes), {
          maxLineBytes: MAX_LINE_BYTES, maxMessages: MAX_FRAMES,
        }))) === baseline),
    }));
    if (!trials.every(trial => trial.matches))
      throw new Error('A2UI SDK state diverged across transport byte-chunk boundaries');
    report.chunkTrials = trials;
    report.allChunksMatch = true;
  }
  return report;
}

// File-system errors can contain absolute paths, user names and capture names.
// Keep the size diagnostics useful without exposing those paths in CLI output.
function readCaptureFile(input) {
  let metadata;
  try {
    metadata = statSync(input);
  } catch {
    throw new Error('Cannot inspect capture input; path omitted');
  }
  if (!metadata.isFile() || metadata.size === 0 || metadata.size > MAX_INPUT_BYTES)
    throw new RangeError('Capture must be a regular file of 1 byte to 4 MiB');
  try {
    return readFileSync(input);
  } catch {
    throw new Error('Cannot read capture input; path omitted');
  }
}

function writeCaptureReport(out, report) {
  try {
    mkdirSync(dirname(out), {recursive: true});
  } catch {
    throw new Error('Cannot prepare capture report directory; path omitted');
  }
  try {
    // Exclusive creation prevents overwriting previous evidence and symlink targets.
    writeFileSync(out, report, {flag: 'wx'});
  } catch (error) {
    if (error?.code === 'EEXIST')
      throw new Error('Capture report already exists; choose a new --out path');
    throw new Error('Cannot write capture report; path omitted');
  }
}

try {
  const {input, inputFormat, out, help, verifyChunks, summary, streamEfficiency,
    internalSurfaceTargetDigests, acceptV091} = options(process.argv.slice(2));
  if (help) {
    console.log(USAGE);
  } else {
    const raw = readCaptureFile(input);
    const capture = inputFormat === 'copilotkit-operations'
      ? decodeCopilotKitOperations(raw) : inputFormat === 'websocket-frames'
        ? decodeWebSocketOperations(raw, acceptV091) : raw;
    const observed = replayCapture(capture, {verifyChunks, summary, streamEfficiency});
    // A shareable structural summary never includes capture values, IDs, or its
    // digest; raw evidence remains private unless the caller explicitly omits --summary.
    const view = summary ? {
      schemaVersion: 1,
      kind: 'a2ui-capture-safe-summary',
      protocol: observed.protocol,
      events: observed.events,
      chunksVerified: observed.allChunksMatch === true,
      ...(streamEfficiency ? {streamEfficiency: observed.streamEfficiency} : {}),
      steps: observed.replay.snapshots.map((snapshot, index) => ({
        index: snapshot.index,
        operation: observed.eventOperations[index],
        surfacePresent: snapshot.exists,
        componentCount: snapshot.components.length,
        actionCount: snapshot.actionCount,
        actionsEmitted: snapshot.actionCount - (index === 0 ? 0 : observed.replay.snapshots[index - 1].actionCount),
      })),
      ...(internalSurfaceTargetDigests ? {__privateSurfaceTargetDigests:
        observed.replay.snapshots.map(snapshot => {
          if (typeof snapshot.surfaceId !== 'string' || !snapshot.surfaceId ||
              Buffer.byteLength(snapshot.surfaceId, 'utf8') > 8192)
            throw new Error('Unsupported private surface routing target; input omitted');
          return createHmac('sha256', Buffer.from(process.env.A2UI_PRIVATE_SURFACE_TARGET_KEY, 'hex'))
            .update(snapshot.surfaceId, 'utf8').digest('hex');
        })} : {}),
    } : observed;
    const report = JSON.stringify(view, null, 2) + '\n';
    if (out) {
      writeCaptureReport(out, report);
      console.error('Wrote capture replay report');
    } else process.stdout.write(report);
  }
} catch (error) {
  console.error('A2UI capture replay failed: ' + error.message);
  process.exitCode = 1;
}
