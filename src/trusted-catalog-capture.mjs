import {isDeepStrictEqual} from 'node:util';
import {parseJsonLinesBytes, replayV09Recoverable} from './replay.mjs';

const MAX_BYTES = 512 * 1024;
const MAX_FRAMES = 200;
const OPERATIONS = ['createSurface', 'updateComponents', 'updateDataModel', 'deleteSurface'];

function* chunks(raw, size) {
  for (let offset = 0; offset < raw.length; offset += size)
    yield raw.subarray(offset, offset + size);
}

function decode(raw, size, frames) {
  const messages = parseJsonLinesBytes(chunks(raw, size), {maxMessages: MAX_FRAMES});
  if (messages.length !== frames) throw new Error('Empty frame');
  for (const message of messages) {
    if (!message || typeof message !== 'object' || Array.isArray(message) ||
        message.version !== 'v0.9' || Object.keys(message).length !== 2)
      throw new Error('Unsupported message');
    const operation = OPERATIONS.find(key => Object.hasOwn(message, key));
    const value = operation && message[operation];
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        typeof value.surfaceId !== 'string' || !value.surfaceId)
      throw new Error('Unsupported operation');
  }
  return messages;
}

function countCaptureFrames(raw) {
  if (!(raw instanceof Uint8Array) || raw.length < 1 || raw.length > MAX_BYTES ||
      raw.at(-1) !== 10)
    throw new RangeError('Capture must be newline-terminated UTF-8 bytes within 512 KiB');
  let frames = 0;
  for (const byte of raw) if (byte === 10) frames++;
  if (frames > MAX_FRAMES) throw new RangeError('Capture exceeds 200 frames');
  return frames;
}

function replayCapture(raw, {trustedCatalogs, verifyChunks = false} = {}) {
  if (!Array.isArray(trustedCatalogs) || !trustedCatalogs.length ||
      typeof verifyChunks !== 'boolean')
    throw new TypeError('Explicit trusted catalogs and boolean chunk option required');
  const frames = countCaptureFrames(raw);

  let trace;
  try {
    trace = replayV09Recoverable(decode(raw, raw.length, frames), {trustedCatalogs});
    if (verifyChunks) {
      // Compare private traces in memory, not merely their reduced projections.
      for (const size of [1, 7, 57]) {
        const trial = replayV09Recoverable(decode(raw, size, frames), {trustedCatalogs});
        if (!isDeepStrictEqual(trial, trace)) throw new Error('Chunk mismatch');
      }
    }
  } catch {
    throw new Error('Trusted catalog capture replay failed; input and catalog details omitted');
  }

  return {frames, trace, verifyChunks};
}

/** Structural recovery evidence for saved bytes and explicitly trusted local Catalogs. */
export function summarizeTrustedCatalogCapture(raw, options) {
  const {frames, trace, verifyChunks} = replayCapture(raw, options);
  return {
    schemaVersion: 1,
    kind: 'a2ui-trusted-catalog-capture-summary',
    protocol: 'v0.9',
    inputFrames: frames,
    processedFrames: trace.events.length,
    appliedCount: trace.appliedCount,
    rejectedCount: trace.rejectedCount,
    safeToContinue: trace.safeToContinue,
    halted: trace.halted,
    actionCount: trace.actionCount,
    chunksVerified: verifyChunks,
    steps: trace.events.map(event => ({
      index: event.index,
      operation: event.operation,
      outcome: event.outcome,
      errorSource: event.errorSource,
      mutationOnReject: event.mutationOnReject,
      surfacePresent: event.state.exists,
      componentCount: event.state.components.length,
      actionCount: event.actionCount,
    })),
  };
}

function traceCounts(trace) {
  return {
    processedFrames: trace.events.length,
    appliedCount: trace.appliedCount,
    rejectedCount: trace.rejectedCount,
    safeToContinue: trace.safeToContinue,
    halted: trace.halted,
    actionCount: trace.actionCount,
  };
}

function eventChanges(before, after) {
  if (!before || !after) return ['processed'];
  const changes = [];
  if (before.outcome !== after.outcome) changes.push('outcome');
  if (before.errorSource !== after.errorSource) changes.push('error-source');
  if (before.mutationOnReject !== after.mutationOnReject) changes.push('mutation-on-reject');
  if (!isDeepStrictEqual(before.state, after.state)) changes.push('observed-state');
  if (before.actionCount !== after.actionCount) changes.push('action-count');
  return changes;
}

/** Compare observations on one capture with two explicitly trusted catalog sets. */
export function compareTrustedCatalogCapture(raw, {
  beforeCatalogs, afterCatalogs, verifyChunks = false,
} = {}) {
  if (!Array.isArray(beforeCatalogs) || !beforeCatalogs.length ||
      !Array.isArray(afterCatalogs) || !afterCatalogs.length ||
      typeof verifyChunks !== 'boolean')
    throw new TypeError('Explicit before/after trusted catalogs and boolean chunk option required');
  countCaptureFrames(raw);
  // Both independent processors must receive the same saved bytes.
  const input = Uint8Array.from(raw);
  const {frames, trace: before} = replayCapture(input, {
    trustedCatalogs: beforeCatalogs, verifyChunks,
  });
  const {trace: after} = replayCapture(input, {
    trustedCatalogs: afterCatalogs, verifyChunks,
  });
  const changedSteps = [];
  let introducedRejections = 0;
  let resolvedRejections = 0;
  for (let index = 0; index < Math.max(before.events.length, after.events.length); index++) {
    const left = before.events[index];
    const right = after.events[index];
    const changes = eventChanges(left, right);
    if (!changes.length) continue;
    const beforeOutcome = left?.outcome ?? 'not-processed';
    const afterOutcome = right?.outcome ?? 'not-processed';
    if (beforeOutcome === 'applied' && afterOutcome === 'rejected') introducedRejections++;
    if (beforeOutcome === 'rejected' && afterOutcome === 'applied') resolvedRejections++;
    changedSteps.push({
      index,
      operation: (left ?? right).operation,
      beforeOutcome,
      afterOutcome,
      changes,
    });
  }
  const verdict = before.halted || after.halted ? 'unsafe-recovery' :
    changedSteps.length ? 'observed-drift' :
    before.rejectedCount ? 'observed-match-with-rejections' : 'observed-match-clean';
  return {
    schemaVersion: 1,
    kind: 'a2ui-trusted-catalog-capture-comparison',
    protocol: 'v0.9',
    inputFrames: frames,
    chunksVerified: verifyChunks,
    verdict,
    before: traceCounts(before),
    after: traceCounts(after),
    introducedRejections,
    resolvedRejections,
    firstChangedIndex: changedSteps[0]?.index ?? null,
    changedSteps,
  };
}
