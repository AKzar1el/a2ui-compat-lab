import {closeSync, constants, fstatSync, openSync, readSync, statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {getReleaseCases} from './releases.mjs';
import {assertUniqueJsonMembers} from './json-member-evidence.mjs';

const MAX_BYTES = 8 * 1024 * 1024;
const failureKinds = {
  'infrastructure-error': ['timeout', 'runner-failure', 'interrupted', 'unknown-runner-state',
    'contradictory-runner-state', 'invalid-resolution-evidence', 'registry-or-network'],
  'install-error': ['ambiguous-npm-error', 'other-npm-error'],
};

const reviewActions = {
  'new-resolution': 'review-baseline-improvement',
  'dependency-conflict': 'investigate-peer-conflict',
  'timeout': 'retry-when-runner-ready',
  'interrupted': 'retry-when-runner-ready',
  'runner-failure': 'check-runner-health',
  'unknown-runner-state': 'check-runner-health',
  'contradictory-runner-state': 'check-runner-health',
  'invalid-resolution-evidence': 'verify-lockfile-evidence',
  'registry-or-network': 'check-registry-before-retry',
  'ambiguous-npm-error': 'inspect-npm-error',
  'other-npm-error': 'inspect-npm-error',
};

// Old classification-only archives remain readable; a definitive observation
// with runner evidence must agree with the recorded process result.
function assertDefinitiveRunnerEvidence(row) {
  const keys = ['exitCode', 'signal', 'errorCode', 'npmErrorCode'];
  if (!keys.some(key => Object.hasOwn(row, key))) return;
  const {exitCode, signal, errorCode, npmErrorCode, observed} = row;
  const cleanExit = keys.every(key => Object.hasOwn(row, key)) &&
    Number.isSafeInteger(exitCode) && exitCode >= 0 &&
    signal === null && errorCode === null;
  const consistent = observed === 'resolves'
    ? exitCode === 0 && npmErrorCode === null
    // Older npm versions can report the conflict in a heading without a code.
    : exitCode > 0 && (npmErrorCode === 'ERESOLVE' || npmErrorCode === null);
  if (!cleanExit || !consistent)
    throw new Error('Inconsistent release report runner evidence');
}

// Review recorded observations, never treat an unavailable registry as evidence of drift.
export function reviewReleaseReport(report, {includeReviewRows = false} = {}) {
  if (report?.reportVersion !== 1 || report.kind !== 'published-package-resolution')
    throw new Error('Unsupported release report');
  const rows = getReleaseCases({schemaVersion: 1, cases: report.rows});
  const counts = {matched: 0, improved: 0, regressed: 0, inconclusive: 0};
  const reasons = Object.fromEntries(Object.values(failureKinds).flat().map(kind => [kind, 0]));
  const reviewRows = [];
  for (const [index, row] of rows.entries()) {
    const {observed, expected, failureKind, matchesExpectation} = row;
    if (matchesExpectation !== (observed === expected)) throw new Error('Inconsistent release report verdict');
    if (observed === 'resolves' || observed === 'ERESOLVE') {
      assertDefinitiveRunnerEvidence(row);
      if (failureKind !== (observed === 'resolves' ? null : 'dependency-conflict'))
        throw new Error('Inconsistent release report classification');
      if (matchesExpectation) counts.matched++;
      else if (observed === 'resolves') counts.improved++;
      else counts.regressed++;
    } else {
      if (typeof observed !== 'string' || !Object.hasOwn(failureKinds, observed) ||
          !failureKinds[observed].includes(failureKind))
        throw new Error('Unknown release report classification');
      counts.inconclusive++;
      reasons[failureKind]++;
    }
    if (includeReviewRows && !matchesExpectation) {
      const outcome = observed === 'resolves' ? 'improved' :
        observed === 'ERESOLVE' ? 'regressed' : 'inconclusive';
      const reason = outcome === 'improved' ? 'new-resolution' : failureKind;
      // Only fixed labels and the original row position leave the private archive.
      reviewRows.push({row: index + 1, outcome, reason, action: reviewActions[reason]});
    }
  }
  const ok = counts.matched === rows.length;
  if (report.ok !== ok) throw new Error('Inconsistent overall release report verdict');
  return {reportVersion: 1, kind: 'published-package-resolution-review', caseCount: rows.length,
    ...counts, inconclusiveReasons: reasons, ok,
    ...(includeReviewRows ? {reviewRows} : {})};
}

function readReport(path) {
  const check = stat => {
    if (!stat.isFile() || stat.size < 1 || stat.size > MAX_BYTES)
      throw new Error('Release report must be a regular file of 1 byte to 8 MiB');
  };
  let bytes;
  try {
    check(statSync(path));
    const fd = openSync(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
    try {
      check(fstatSync(fd));
      const buffer = Buffer.alloc(MAX_BYTES + 1);
      let total = 0;
      while (total < buffer.length) {
        const n = readSync(fd, buffer, total, buffer.length - total, null);
        if (n === 0) break;
        total += n;
      }
      if (total < 1 || total > MAX_BYTES) throw new Error('Invalid release report size');
      bytes = buffer.subarray(0, total);
    } finally { closeSync(fd); }
  } catch { throw new Error('Cannot read bounded release report; path omitted'); }
  try {
    const contents = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(bytes);
    const report = JSON.parse(contents);
    assertUniqueJsonMembers(contents, 'Release report');
    return report;
  } catch { throw new Error('Invalid release report JSON evidence; contents omitted'); }
}

function main(args) {
  const flags = args.slice(2);
  if (args[0] !== '--input' || !args[1] || args[1].startsWith('--') ||
      flags.some(flag => !['--strict', '--review-rows'].includes(flag)) ||
      new Set(flags).size !== flags.length)
    throw new Error('Usage: node src/release-review.mjs --input FILE [--strict] [--review-rows]');
  const result = reviewReleaseReport(readReport(args[1]), {includeReviewRows: flags.includes('--review-rows')});
  console.log(JSON.stringify(result, null, 2));
  if (flags.includes('--strict') && !result.ok) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); }
  catch (error) {
    console.error('a2ui release review: ' + error.message);
    process.exitCode = 2;
  }
}
