#!/usr/bin/env node
// Compare two fresh, local v1 migration advisories without retaining capture data.
import {closeSync, fstatSync, mkdirSync, openSync, readSync, statSync, writeFileSync} from 'node:fs';
import {dirname, resolve} from 'node:path';
import {inspectV1TextBindings, parseCapture} from './v1-text-binding-preflight.mjs';

const MAX_CAPTURE_BYTES = 1024 * 1024;
const USAGE = 'Usage: node src/v1-binding-migration-compare.mjs --before OLD.jsonl --after NEW.jsonl [--strict] [--markdown] [--out FILE]';
const LIMITATIONS = 'Advisory count comparison only: equal counts do not identify individual components or establish equivalent coverage, binding intent, renderer behavior or conformance. Structural counts may still be sensitive.';
const SCOPES = [
  ['text', 'Text.text', 'textComponents', 'textCandidateCount'],
  ['input_values', 'Input values', 'inputValueComponents', 'inputValueCandidateCount'],
  ['button_event_context', 'Button event context', 'buttonEventContexts', 'eventContextCandidateCount'],
];

function readAdvisory(path, side) {
  let fd;
  try {
    const stat = statSync(path);
    if (!stat.isFile() || stat.size < 1 || stat.size > MAX_CAPTURE_BYTES)
      throw new Error('size');
    fd = openSync(path, 'r');
    if (!fstatSync(fd).isFile()) throw new Error('file');
    // Read at most one byte past the limit even if the input grows.
    const bytes = Buffer.alloc(MAX_CAPTURE_BYTES + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const count = readSync(fd, bytes, offset, bytes.length - offset, null);
      if (count === 0) break;
      offset += count;
    }
    return inspectV1TextBindings(parseCapture(bytes.subarray(0, offset)), {
      includeInputValues: true, includeEventContext: true,
    });
  } catch {
    throw new Error(side + ' capture unavailable or invalid; path and contents omitted');
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

function compare(before, after) {
  const scopes = SCOPES.map(([scope, , inspected, candidates]) => ({
    scope,
    beforeInspected: before[inspected],
    afterInspected: after[inspected],
    beforeCandidates: before[candidates],
    afterCandidates: after[candidates],
    candidateDelta: after[candidates] - before[candidates],
  }));
  const coverageCountsChanged = before.surfaceMessages !== after.surfaceMessages ||
    scopes.some(s => s.beforeInspected !== s.afterInspected);
  const noSlots = scopes.every(s => s.afterInspected === 0);
  return {
    schemaVersion: 1,
    kind: 'a2ui-v1-binding-migration-comparison',
    protocol: '1.0',
    beforeSurfaceMessages: before.surfaceMessages,
    afterSurfaceMessages: after.surfaceMessages,
    beforeCandidates: before.candidateCount,
    afterCandidates: after.candidateCount,
    candidateDelta: after.candidateCount - before.candidateCount,
    coverageCountsChanged,
    scopes,
    result: coverageCountsChanged ? 'coverage_counts_changed' :
      noSlots ? 'no_inspected_slots' :
        after.candidateCount ? 'review_required' : 'no_candidates_detected',
    limitations: LIMITATIONS,
  };
}

function markdown(report) {
  const labels = {
    coverage_counts_changed: 'COVERAGE COUNTS CHANGED',
    no_inspected_slots: 'NO INSPECTED SLOTS',
    review_required: 'REVIEW REQUIRED',
    no_candidates_detected: 'NO CANDIDATES DETECTED',
  };
  return [
    '# A2UI v1.0 binding migration comparison', '',
    '- Result: **' + labels[report.result] + '**',
    '- Surface messages: ' + report.beforeSurfaceMessages + ' -> ' + report.afterSurfaceMessages,
    '- Total candidate occurrences: ' + report.beforeCandidates + ' -> ' + report.afterCandidates,
    '- Inspection counts changed: ' + (report.coverageCountsChanged ? 'yes' : 'no'),
    '',
    '| Scope | Inspected before | Inspected after | Candidates before | Candidates after | Delta |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...report.scopes.map((s, i) => '| ' + SCOPES[i][1] + ' | ' +
      [s.beforeInspected, s.afterInspected, s.beforeCandidates, s.afterCandidates, s.candidateDelta].join(' | ') + ' |'),
    '', 'Use the single-capture Markdown advisory for structural review locations. Review changed inspection counts before accepting any apparent improvement. Literal objects may be intentional.',
    '', LIMITATIONS, '',
  ].join('\n');
}

function main(args) {
  if (args.length === 1 && args[0] === '--help') {
    process.stdout.write(USAGE + '\n');
    return;
  }
  const paths = {};
  let strict = false;
  let asMarkdown = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--strict' && !strict) strict = true;
    else if (arg === '--markdown' && !asMarkdown) asMarkdown = true;
    else if (['--before', '--after', '--out'].includes(arg) &&
        !Object.hasOwn(paths, arg) && args[i + 1] && !args[i + 1].startsWith('--'))
      paths[arg] = resolve(args[++i]);
    else throw new Error(USAGE);
  }
  if (!paths['--before'] || !paths['--after']) throw new Error(USAGE);
  const before = readAdvisory(paths['--before'], 'Before');
  const after = readAdvisory(paths['--after'], 'After');
  const report = compare(before, after);
  const contents = asMarkdown ? markdown(report) : JSON.stringify(report) + '\n';
  if (paths['--out']) {
    try {
      mkdirSync(dirname(paths['--out']), {recursive: true});
      writeFileSync(paths['--out'], contents, {flag: 'wx'});
    } catch {
      throw new Error('Cannot create fresh comparison output; path omitted');
    }
  } else process.stdout.write(contents);
  if (strict && report.result !== 'no_candidates_detected') process.exitCode = 1;
}

try {
  main(process.argv.slice(2));
} catch (error) {
  const message = error.message;
  const safe = message === USAGE || message === 'Before capture unavailable or invalid; path and contents omitted' ||
    message === 'After capture unavailable or invalid; path and contents omitted' ||
    message === 'Cannot create fresh comparison output; path omitted';
  process.stderr.write((safe ? message : 'Comparison failed; paths and contents omitted') + '\n');
  process.exitCode = 2;
}
