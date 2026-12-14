#!/usr/bin/env node
// Compare saved DOM-less import observations, without importing either SDK.
import {closeSync, constants, fstatSync, openSync, readSync, statSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {assertUniqueJsonMembers} from './json-member-evidence.mjs';
import {summarizeDomlessReadiness, validateDomlessCases} from './domless-browser-import-preflight.mjs';

const MAX_BYTES = 128 * 1024;
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const actions = {
  loaded: 'retain-contract-test',
  'not-exported': 'check-published-export',
  'dom-required': 'check-dom-free-entrypoint',
  'incomplete-api': 'check-export-contract',
};

function validateReport(report) {
  if (!report || report.schemaVersion !== 1 || report.sdk !== '@a2ui/web_core' ||
      report.condition !== 'Node.js browser export condition, no DOM' ||
      !['lab', 'consumer'].includes(report.target) ||
      typeof report.installedVersion !== 'string' || report.installedVersion.length > 128 ||
      VERSION.exec(report.installedVersion)?.[0] !== report.installedVersion)
    throw new Error('Unsupported DOM-less import report');
  validateDomlessCases(report.cases);
  const expected = summarizeDomlessReadiness(report.cases);
  if (report.domlessReady !== expected.domlessReady ||
      report.preferredEntrypoint !== expected.preferredEntrypoint)
    throw new Error('Contradictory DOM-less import report');
}

export function compareDomlessReports(before, after) {
  validateReport(before);
  validateReport(after);
  if (before.target !== after.target)
    throw new Error('Mixed Lab and consumer evidence; use matching target types');
  const rows = before.cases.map(({name, state}, index) => {
    const candidate = after.cases[index].state;
    return {name, before: state, after: candidate, changed: state !== candidate};
  });
  const required = rows.slice(0, 2).map(row => ({
    ...row,
    outcome: row.after === 'loaded'
      ? (row.before === 'loaded' ? 'ready-in-both' : 'newly-ready')
      : (row.before === 'loaded' ? 'lost-readiness' : 'still-blocked'),
    action: actions[row.after],
  }));
  return {
    reportVersion: 1,
    kind: 'domless-import-migration-review',
    sdk: '@a2ui/web_core',
    target: before.target,
    beforeVersion: before.installedVersion,
    afterVersion: after.installedVersion,
    baselineReady: before.domlessReady,
    candidateReady: after.domlessReady,
    sameVersionStateChange: before.installedVersion === after.installedVersion &&
      rows.some(row => row.changed),
    required,
    legacy: rows.slice(2),
    limitations: 'Observed Node import contracts only; no causal SDK attribution, runtime, renderer or security certification.',
  };
}

function readReport(path) {
  const check = stat => {
    if (!stat.isFile() || stat.size < 1 || stat.size > MAX_BYTES)
      throw new Error('Invalid report size');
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
        if (!n) break;
        total += n;
      }
      if (total < 1 || total > MAX_BYTES) throw new Error('Invalid report size');
      bytes = buffer.subarray(0, total);
    } finally { closeSync(fd); }
  } catch { throw new Error('Cannot read bounded DOM-less import report; path omitted'); }
  try {
    const text = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(bytes);
    const report = JSON.parse(text);
    assertUniqueJsonMembers(text, 'DOM-less import report');
    return report;
  } catch { throw new Error('Invalid DOM-less import report JSON; contents omitted'); }
}

function main(args) {
  const options = new Map();
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (!['--before', '--after', '--strict'].includes(flag) || options.has(flag))
      throw new Error('Invalid or duplicate option');
    if (flag === '--strict') options.set(flag, true);
    else {
      const value = args[++i];
      if (!value || value.startsWith('--')) throw new Error('Missing report path');
      options.set(flag, value);
    }
  }
  if (!options.has('--before') || !options.has('--after'))
    throw new Error('Usage: node src/domless-migration-review.mjs --before FILE --after FILE [--strict]');
  const result = compareDomlessReports(readReport(options.get('--before')), readReport(options.get('--after')));
  console.log(JSON.stringify(result, null, 2));
  if (options.has('--strict') && !result.candidateReady) process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); }
  catch (error) {
    console.error('a2ui DOM-less migration review: ' + error.message);
    process.exitCode = 2;
  }
}
