import {isDeepStrictEqual} from 'node:util';
import {safeImplementationLabel} from './implementation-provenance.mjs';

const FIELDS = ['kind','surfaceId','componentId','exists','components','data','actionCount'];
const isObject = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const hasText = value => typeof value === 'string' && value.trim().length > 0;
// A report with empty action objects cannot prove a renderer emitted usable events.
const isCompleteAction = action => isObject(action) &&
  hasText(action.name) && hasText(action.surfaceId) &&
  hasText(action.sourceComponentId) && isObject(action.context);

function validChunkTrials(trials, sizeKey) {
  if (!Array.isArray(trials) || !trials.length) return false;
  const sizes = new Set();
  let minimum = 1n, maximum = BigInt(Number.MAX_SAFE_INTEGER);
  for (const trial of trials) {
    if (!isObject(trial) || trial.matches !== true ||
        !Number.isSafeInteger(trial[sizeKey]) || trial[sizeKey] < 1 ||
        !Number.isSafeInteger(trial.chunks) || trial.chunks < 1 ||
        sizes.has(trial[sizeKey])) return false;
    sizes.add(trial[sizeKey]);
    // All trials must be possible for a single nonempty input length:
    // chunks === ceil(length / size). BigInt avoids rounding in the bounds.
    const size = BigInt(trial[sizeKey]), count = BigInt(trial.chunks);
    const lower = (count - 1n) * size + 1n, upper = count * size;
    if (lower > minimum) minimum = lower;
    if (upper < maximum) maximum = upper;
    if (minimum > maximum) return false;
  }
  return true;
}

function validateTrace(t, steps, actionCount, refuse) {
  if (!isObject(t) || t.protocol !== 'v0.9' ||
      !Array.isArray(t.snapshots) || t.snapshots.length !== steps ||
      !Array.isArray(t.actions) || t.actions.length > steps ||
      !Array.from(t.actions).every(isCompleteAction) ||
      actionCount !== t.actions.length)
    refuse('incomplete or inconsistent action evidence');
  let count = 0;
  for (const [i, s] of t.snapshots.entries()) {
    if (!isObject(s) || s.index !== i || !['message','tap'].includes(s.kind) ||
        typeof s.surfaceId !== 'string' || !s.surfaceId ||
        typeof s.exists !== 'boolean' ||
        !Object.hasOwn(s, 'data') || s.data === undefined || !Array.isArray(s.components) ||
        s.components.some(id => typeof id !== 'string' || !id) ||
        new Set(s.components).size !== s.components.length ||
        !Number.isSafeInteger(s.actionCount) ||
        s.actionCount !== count + (s.kind === 'tap' ? 1 : 0) ||
        (s.kind === 'tap' && (!s.exists || typeof s.componentId !== 'string' ||
          !s.componentId || !s.components.includes(s.componentId))) ||
        (!s.exists && (s.components.length !== 0 || s.data !== null)))
      refuse('malformed action snapshot at index ' + i);
    if (s.kind === 'tap') {
      const action = t.actions[count];
      if (action.surfaceId !== s.surfaceId || action.sourceComponentId !== s.componentId)
        refuse('action routing disagrees with tap at index ' + i);
    }
    count = s.actionCount;
  }
  if (count !== t.actions.length) refuse('final action count disagrees with trace');
}

const isDigest = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

function validated(report, label) {
  const refuse = reason => { throw Error(label + ': ' + reason); };
  if (!isObject(report) || report.schemaVersion !== 1 || report.protocol !== 'v0.9' ||
      typeof report.implementation !== 'string' || !report.implementation ||
      !isDigest(report.fixtureSha256) ||
      !Number.isSafeInteger(report.steps) || report.steps < 1 || report.steps > 10000)
    refuse('invalid v0.9 published SDK action replay report');
  if (report.allMatch !== true || !validChunkTrials(report.chunkTrials, 'chunkSize'))
    refuse('incomplete or inconsistent action evidence');
  validateTrace(report.trace, report.steps, report.actionCount, refuse);
  // Byte trials use a separate localized fixture, not the original text fixture.
  // Legacy reports lack all three fields; partial modern evidence is not comparable.
  if (['byteChunkTrials', 'unicodeFixtureSha256', 'unicodeTrace'].some(key => Object.hasOwn(report, key))) {
    if (!isDigest(report.unicodeFixtureSha256) ||
        !validChunkTrials(report.byteChunkTrials, 'chunkSizeBytes'))
      refuse('incomplete or inconsistent action evidence (Unicode fixture)');
    validateTrace(report.unicodeTrace, report.steps, report.actionCount,
      reason => refuse('Unicode fixture: ' + reason));
  }
  return report;
}

function compareTraces(a, b) {
  const differences = [];
  for (let i = 0; i < a.snapshots.length; i++) {
    const fields = FIELDS.filter(field =>
      !isDeepStrictEqual(a.snapshots[i][field], b.snapshots[i][field]));
    if (fields.length) differences.push({index: i, fields});
  }
  const changedActionIndices = [];
  for (let i = 0; i < Math.max(a.actions.length, b.actions.length); i++)
    if (!isDeepStrictEqual(a.actions[i], b.actions[i]))
      changedActionIndices.push(i);
  return {
    differingSteps: differences.length, differences,
    differingActions: changedActionIndices.length, changedActionIndices,
    ok: differences.length === 0 && changedActionIndices.length === 0,
  };
}

/** Compares complete actions including routing/context; exposes only changed indices. */
export function compareActionReports(before, after) {
  const a = validated(before, 'before');
  const b = validated(after, 'after');
  if (a.fixtureSha256 !== b.fixtureSha256 || a.steps !== b.steps)
    throw Error('Action reports were generated from different fixtures; comparison refused');
  let unicodeComparison = null;
  if (a.unicodeTrace && b.unicodeTrace) {
    if (a.unicodeFixtureSha256 !== b.unicodeFixtureSha256)
      throw Error('Action reports were generated from different Unicode fixtures; comparison refused');
    unicodeComparison = compareTraces(a.unicodeTrace, b.unicodeTrace);
  }
  const primary = compareTraces(a.trace, b.trace);
  return {
    schemaVersion: 1, kind: 'a2ui-action-observation-comparison', protocol: 'v0.9',
    fixtureSha256: a.fixtureSha256, steps: a.steps,
    beforeImplementation: safeImplementationLabel(a.implementation), afterImplementation: safeImplementationLabel(b.implementation),
    ...primary, unicodeComparison,
    ok: primary.ok && (unicodeComparison === null || unicodeComparison.ok),
  };
}
