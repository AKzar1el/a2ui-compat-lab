#!/usr/bin/env node
import {execFileSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {mkdirSync, readFileSync, statSync, writeFileSync} from 'node:fs';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {assertUniqueJsonMembers} from './json-member-evidence.mjs';

const USAGE = 'Usage: node src/summary-compare.mjs (--before baseline-summary.json | --before-capture before.jsonl) (--after summary.json | --after-capture after.jsonl) [--before-format jsonl|copilotkit-operations|websocket-frames] [--after-format jsonl|copilotkit-operations|websocket-frames] [--before-accept-v091] [--after-accept-v091] [--verify-chunks] [--compare-surface-targets] [--strict] [--out result.json | --report-dir NEW-DIRECTORY]';
const MAX_REPORT_BYTES = 4 * 1024 * 1024;
const MAX_STEPS = 10000;
const MAX_REVIEW_INDICES = 100;
const OPERATIONS = new Set(['createSurface', 'updateComponents', 'updateDataModel', 'deleteSurface', 'unclassified']);
const STEP_FIELDS = ['operation', 'surfacePresent', 'componentCount', 'actionCount', 'actionsEmitted'];
const SUMMARY_KEYS = ['schemaVersion', 'kind', 'protocol', 'events', 'chunksVerified', 'steps'];
const STEP_KEYS = ['index', ...STEP_FIELDS];

function recordHasExactly(value, expected) {
  return value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === expected.length &&
    expected.every(key => Object.hasOwn(value, key));
}

function nonnegativeInteger(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

// Validate a deliberately narrow schema; never propagate arbitrary input
// properties into the comparison or its diagnostics.
function validateSummary(report) {
  if (!recordHasExactly(report, SUMMARY_KEYS) || report.schemaVersion !== 1 ||
      report.kind !== 'a2ui-capture-safe-summary' || report.protocol !== 'v0.9' ||
      typeof report.chunksVerified !== 'boolean' ||
      !Number.isSafeInteger(report.events) || report.events < 1 ||
      report.events > MAX_STEPS || !Array.isArray(report.steps) ||
      report.steps.length !== report.events)
    throw new Error('Invalid A2UI safe summary structure; input contents omitted');
  let previousActionCount = 0;
  for (let index = 0; index < report.steps.length; index++) {
    const step = report.steps[index];
    if (!recordHasExactly(step, STEP_KEYS) || step.index !== index ||
        !OPERATIONS.has(step.operation) ||
        typeof step.surfacePresent !== 'boolean' ||
        !nonnegativeInteger(step.componentCount) ||
        (!step.surfacePresent && step.componentCount !== 0) ||
        !nonnegativeInteger(step.actionCount) ||
        !nonnegativeInteger(step.actionsEmitted) ||
        step.actionCount < previousActionCount ||
        step.actionsEmitted !== step.actionCount - previousActionCount)
      throw new Error('Invalid A2UI safe summary step; input contents omitted');
    previousActionCount = step.actionCount;
  }
  return report;
}

function parseArgs(argv) {
  if (argv.length === 1 && argv[0] === '--help') return {help: true};
  const options = {strict: false, verifyChunks: false, compareSurfaceTargets: false};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--strict' && !options.strict) {
      options.strict = true;
    } else if (arg === '--verify-chunks' && !options.verifyChunks) {
      options.verifyChunks = true;
    } else if (arg === '--compare-surface-targets' && !options.compareSurfaceTargets) {
      options.compareSurfaceTargets = true;
    } else if (['--before-accept-v091', '--after-accept-v091'].includes(arg)) {
      const key = arg === '--before-accept-v091' ? 'beforeAcceptV091' : 'afterAcceptV091';
      if (options[key]) throw new Error(USAGE);
      options[key] = true;
    } else if (['--before-format', '--after-format'].includes(arg) &&
        ['jsonl', 'copilotkit-operations', 'websocket-frames'].includes(argv[i + 1])) {
      const key = arg === '--before-format' ? 'beforeFormat' : 'afterFormat';
      if (options[key]) throw new Error(USAGE);
      options[key] = argv[++i];
    } else if (['--before', '--before-capture', '--after', '--after-capture', '--out', '--report-dir'].includes(arg) &&
        argv[i + 1] && !argv[i + 1].startsWith('--')) {
      const key = arg === '--after-capture' ? 'afterCapture' :
        arg === '--before-capture' ? 'beforeCapture' : arg.slice(2);
      if (options[key]) throw new Error(USAGE);
      options[key] = resolve(argv[++i]);
    } else {
      throw new Error(USAGE);
    }
  }
  if (Boolean(options.before) === Boolean(options.beforeCapture) ||
      Boolean(options.after) === Boolean(options.afterCapture) ||
      (options.out && options['report-dir']) ||
      (options.verifyChunks && !options.beforeCapture && !options.afterCapture) ||
      (options.compareSurfaceTargets && (!options.beforeCapture || !options.afterCapture)) ||
      (options.beforeFormat && !options.beforeCapture) ||
      (options.afterFormat && !options.afterCapture) ||
      (options.beforeAcceptV091 && options.beforeFormat !== 'websocket-frames') ||
      (options.afterAcceptV091 && options.afterFormat !== 'websocket-frames'))
    throw new Error(USAGE);
  return options;
}

function readSummary(path) {
  let bytes;
  try {
    const meta = statSync(path);
    if (!meta.isFile() || meta.size < 1 || meta.size > MAX_REPORT_BYTES)
      throw new RangeError('Summary must be a regular JSON file of 1 byte to 4 MiB');
    bytes = readFileSync(path);
  } catch (error) {
    if (error instanceof RangeError) throw error;
    throw new Error('Cannot read summary file; path omitted');
  }
  let contents, value;
  try {
    contents = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
    value = JSON.parse(contents);
  } catch {
    // JSON/UTF-8 decoder errors sometimes contain private input fragments.
    throw new Error('Invalid summary encoding or JSON; input contents omitted');
  }
  assertUniqueJsonMembers(contents, 'Summary JSON');
  return validateSummary(value);
}

// Use the existing pinned-SDK capture CLI in a bounded, shell-free child process.
// It emits only the allowlisted safe summary; raw capture reports are never
// written to disk or returned in parent diagnostics.
function summaryFromCapture(path, verifyChunks, inputFormat = 'jsonl', privateKey = null, acceptV091 = false) {
  let output;
  try {
    output = execFileSync(process.execPath, [
      fileURLToPath(new URL('./replay-file.mjs', import.meta.url)),
      '--input', path, '--summary',
      ...(inputFormat !== 'jsonl' ? ['--input-format', inputFormat] : []),
      ...(acceptV091 ? ['--accept-v091'] : []),
      ...(verifyChunks ? ['--verify-chunks'] : []),
      ...(privateKey ? ['--internal-surface-target-digests'] : []),
    ], {encoding: 'utf8', timeout: 30000, maxBuffer: MAX_REPORT_BYTES,
      stdio: ['ignore', 'pipe', 'pipe'],
      ...(privateKey ? {env: {...process.env, A2UI_PRIVATE_SURFACE_TARGET_KEY: privateKey}} : {})});
  } catch {
    throw new Error('Cannot replay capture with pinned SDK; input contents and path omitted');
  }
  try {
    const raw = JSON.parse(output);
    if (!privateKey) return {summary: validateSummary(raw), privateDigests: null};
    const {__privateSurfaceTargetDigests, ...publicSummary} = raw;
    const summary = validateSummary(publicSummary);
    if (!Array.isArray(__privateSurfaceTargetDigests) ||
        __privateSurfaceTargetDigests.length !== summary.events ||
        !__privateSurfaceTargetDigests.every(value =>
          typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)))
      throw new Error('Invalid private routing evidence');
    return {summary, privateDigests: __privateSurfaceTargetDigests};
  } catch {
    throw new Error('Invalid generated safe summary; input contents omitted');
  }
}

function compareSummaries(before, after, surfaceTargetDigests = null) {
  const differences = [];
  let changedSteps = 0;
  for (let index = 0; index < Math.max(before.events, after.events); index++) {
    const previous = before.steps[index];
    const current = after.steps[index];
    const fields = !previous ? ['stepAdded'] :
      !current ? ['stepRemoved'] :
        STEP_FIELDS.filter(field => previous[field] !== current[field]);
    if (previous && current && surfaceTargetDigests &&
        surfaceTargetDigests[0][index] !== surfaceTargetDigests[1][index])
      fields.push('surfaceTarget');
    if (!fields.length) continue;
    changedSteps++;
    if (differences.length < MAX_REVIEW_INDICES) differences.push({index, fields});
  }
  const verificationCoverageChanged = before.chunksVerified !== after.chunksVerified;
  return {
    schemaVersion: 1,
    kind: 'a2ui-capture-structure-diff',
    protocol: 'v0.9',
    result: changedSteps || verificationCoverageChanged ? 'DRIFT' : 'MATCH',
    beforeEvents: before.events,
    afterEvents: after.events,
    beforeChunksVerified: before.chunksVerified,
    afterChunksVerified: after.chunksVerified,
    verificationCoverageChanged,
    ...(surfaceTargetDigests ? {surfaceTargetsCompared: true} : {}),
    changedSteps,
    differences,
    omittedDifferences: changedSteps - differences.length,
    note: surfaceTargetDigests ?
      'Structural and keyed surface routing comparison; values and IDs are never emitted' :
      'Structural workflow comparison only; values, IDs and capture identity are not compared',
  };
}

// Both human and CI formats use only fixed labels and validated integers
// from compareSummaries; never include private inputs or producer metadata.
function formatReview(report) {
  const lines = [
    '# A2UI headless structural comparison',
    '',
    '**' + report.result + '**',
    '',
    '- Before: ' + report.beforeEvents + ' events; chunks verified: ' + (report.beforeChunksVerified ? 'yes' : 'no'),
    '- After: ' + report.afterEvents + ' events; chunks verified: ' + (report.afterChunksVerified ? 'yes' : 'no'),
    '- Chunk-verification coverage changed: ' + (report.verificationCoverageChanged ? 'yes' : 'no'),
    '- Surface routing: ' + (report.surfaceTargetsCompared ? 'compared' : 'not compared'),
    '- Changed steps: ' + report.changedSteps,
    '',
  ];
  if (report.differences.length) {
    lines.push('| Event index (zero-based) | Changed fields |', '| ---: | --- |');
    for (const {index, fields} of report.differences)
      lines.push('| ' + index + ' | ' + fields.join(', ') + ' |');
    lines.push('');
  }
  if (report.omittedDifferences)
    lines.push('Additional changed steps omitted: ' + report.omittedDifferences, '');
  if (report.verificationCoverageChanged)
    lines.push('Review the change in chunk-verification coverage before interpreting this comparison.', '');
  if (report.changedSteps)
    lines.push('Review the indicated event indices in your private captures.', '');
  lines.push('Structural evidence only: model values, browser rendering and native v0.9.1 behavior are not tested.', '');
  return lines.join('\n');
}

function formatJUnit(report) {
  const drift = report.result === 'DRIFT';
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<testsuite name="a2ui-headless-structure" tests="1" failures="' + (drift ? 1 : 0) + '" errors="0" skipped="0">',
    '  <testcase classname="a2ui.headless" name="structural migration">',
  ];
  if (drift) {
    lines.push('    <failure message="Structural drift">' +
      'Changed steps: ' + report.changedSteps + '; chunk-verification coverage changed: ' +
      (report.verificationCoverageChanged ? 'yes' : 'no') + '. Review comparison.md for event indices.</failure>');
  }
  lines.push('  </testcase>', '</testsuite>', '');
  return lines.join('\n');
}

function writeReportBundle(dir, report, json) {
  const files = [
    ['comparison.json', json],
    ['comparison.md', formatReview(report)],
    ['comparison.xml', formatJUnit(report)],
  ];
  try {
    mkdirSync(dirname(dir), {recursive: true});
    mkdirSync(dir); // Exclusive directory, including an existing symlink.
    for (const [name, content] of files)
      writeFileSync(join(dir, name), content, {flag: 'wx'});
  } catch {
    // Preserve partial evidence on an IO failure; never remove existing data.
    throw new Error('Cannot create fresh summary comparison report directory; path omitted');
  }
  console.error('Wrote summary comparison report bundle');
}

function saveReport(path, content) {
  try {
    mkdirSync(dirname(path), {recursive: true});
  } catch {
    throw new Error('Cannot prepare summary comparison directory; path omitted');
  }
  try {
    // Exclusive creation also refuses symlinks and existing source reports.
    writeFileSync(path, content, {flag: 'wx'});
  } catch (error) {
    if (error?.code === 'EEXIST')
      throw new Error('Summary comparison already exists; choose a new --out path');
    throw new Error('Cannot write summary comparison; path omitted');
  }
  console.error('Wrote summary comparison report');
}

try {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(USAGE);
  } else {
    // This key exists for one comparison only; target digests never appear in output or files.
    const privateKey = args.compareSurfaceTargets ? randomBytes(32).toString('hex') : null;
    const before = args.beforeCapture ? summaryFromCapture(args.beforeCapture, args.verifyChunks,
      args.beforeFormat, privateKey, args.beforeAcceptV091) : {summary: readSummary(args.before), privateDigests: null};
    const after = args.afterCapture ? summaryFromCapture(args.afterCapture, args.verifyChunks,
      args.afterFormat, privateKey, args.afterAcceptV091) : {summary: readSummary(args.after), privateDigests: null};
    const report = compareSummaries(before.summary, after.summary, privateKey ?
      [before.privateDigests, after.privateDigests] : null);
    const output = JSON.stringify(report, null, 2) + '\n';
    if (args['report-dir']) writeReportBundle(args['report-dir'], report, output);
    else if (args.out) saveReport(args.out, output);
    else process.stdout.write(output);
    if (args.strict && report.result === 'DRIFT') process.exitCode = 1;
  }
} catch (error) {
  console.error('A2UI summary comparison refused: ' + error.message);
  process.exitCode = 2;
}
