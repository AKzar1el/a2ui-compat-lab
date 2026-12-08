#!/usr/bin/env node
import {closeSync, constants, fstatSync, mkdirSync, openSync, readSync, statSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname, resolve} from 'node:path';
import {inspectInstallation} from './doctor.mjs';
import {compareScans} from './compare.mjs';

function usage() {
  console.log('a2ui-compat-lab — published A2UI SDK parity and release checks');
  console.log('  node src/cli.mjs scan [--strict] [--json] [--out FILE]');
  console.log('  node src/cli.mjs releases [--strict] [--json] [--out FILE]');
  console.log('  node src/cli.mjs compare --before FILE --after FILE [--strict] [--json] [--out FILE]');
  console.log('  node src/cli.mjs doctor [--strict] [--json] [--out FILE]  (offline install check)');
  console.log('  node src/cli.mjs --version');
  console.log('  npm test  (offline, deterministic regression tests)');
  console.log('Note: releases accesses npm and can take minutes; scan is fully offline after npm ci.');
}

function parseArgs(argv) {
  const verb = argv[0] ?? 'help';
  let strict = false, json = false, out = null, before = null, after = null;
  const known = new Set(['--strict', '--json', '--out', '--before', '--after']);
  const seen = new Set();
  for (let i = 1; i < argv.length; i++) {
    const token = argv[i];
    if (!known.has(token)) throw new Error('Unknown or incomplete option: ' + token);
    if (seen.has(token)) throw new Error('Duplicate option: ' + token);
    seen.add(token);
    if (token === '--strict') strict = true;
    else if (token === '--json') json = true;
    else {
      // Never consume another flag as an output or comparison input path.
      const value = argv[i + 1];
      if (!value || value.startsWith('--'))
        throw new Error('Missing value for option: ' + token);
      i++;
      if (token === '--out') out = value;
      else if (token === '--before') before = value;
      else after = value;
    }
  }
  return {verb, strict, json, out, before, after};
}

const MAX_COMPARISON_BYTES = 8 * 1024 * 1024;
const MAX_COMPARISON_DEPTH = 256;

// JSON.parse validates syntax but silently overwrites duplicate members.
// Inspect the validated text so escaped-equivalent names are compared within
// their own object, while braces and colons inside strings remain inert.
function assertUniqueJsonMembers(contents) {
  const containers = [];
  for (let i = 0; i < contents.length; i++) {
    const char = contents[i];
    if (char === '{' || char === '[') {
      if (containers.length >= MAX_COMPARISON_DEPTH)
        throw new SyntaxError('Comparison JSON exceeds 256 nesting levels; input contents omitted');
      containers.push(char === '{' ? new Set() : null);
    } else if (char === '}' || char === ']') {
      containers.pop();
    } else if (char === '"') {
      const start = i++;
      while (contents[i] !== '"') {
        if (contents[i] === '\\') i++;
        i++;
      }
      let next = i + 1;
      while (next < contents.length && ' \t\r\n'.includes(contents[next])) next++;
      if (contents[next] !== ':') continue;
      const keys = containers[containers.length - 1];
      const key = JSON.parse(contents.slice(start, i + 1));
      if (keys.has(key))
        throw new SyntaxError('Comparison JSON contains duplicate object members; input contents omitted');
      keys.add(key);
    }
  }
}

// User-provided scan artifacts may be confidential; Node JSON errors can quote
// their contents, and unrestricted reads can exhaust memory before validation.
function readComparisonReport(path) {
  let bytes;
  const checkSize = stat => {
    if (!stat.isFile() || stat.size < 1 || stat.size > MAX_COMPARISON_BYTES)
      throw new RangeError('Comparison report must be a regular JSON file of 1 byte to 8 MiB');
  };
  try {
    const target = resolve(path);
    checkSize(statSync(target));
    const fd = openSync(target, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
    try {
      checkSize(fstatSync(fd));
      // Bound the actual read even if the file grows after the metadata check.
      const buffer = Buffer.alloc(MAX_COMPARISON_BYTES + 1);
      let total = 0;
      while (total < buffer.length) {
        const count = readSync(fd, buffer, total, buffer.length - total, null);
        if (count === 0) break;
        total += count;
      }
      if (total < 1 || total > MAX_COMPARISON_BYTES)
        throw new RangeError('Comparison report must be a regular JSON file of 1 byte to 8 MiB');
      bytes = buffer.subarray(0, total);
    } finally {
      closeSync(fd);
    }
  } catch (error) {
    if (error instanceof RangeError) throw error;
    throw new Error('Cannot read comparison report; path omitted');
  }
  let contents;
  try {
    // Reject byte-corrupted evidence rather than accepting U+FFFD replacement text.
    contents = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
  } catch {
    throw new SyntaxError('Comparison JSON contains invalid UTF-8; input contents omitted');
  }
  let report;
  try {
    report = JSON.parse(contents);
  } catch {
    throw new SyntaxError('Comparison JSON is invalid; input contents omitted');
  }
  assertUniqueJsonMembers(contents);
  return {report, sha256: createHash('sha256').update(bytes).digest('hex')};
}


function safeComparisonText(value) {
  // Comparison input is caller-controlled JSON. Escape control/bidi characters
  // before emitting human CI logs; leave machine-readable JSON unchanged.
  const escaped = JSON.stringify(value).slice(1, -1).replace(/[\u007f-\uffff]/g,
    char => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'));
  return escaped.length <= 160 ? escaped : escaped.slice(0, 157) + '...';
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.verb === 'help' || args.verb === '--help') return usage();
  if (args.verb === '--version' || args.verb === 'version') {
    if (args.strict || args.json || args.out || args.before || args.after)
      throw new Error('Version command takes no options');
    console.log(inspectInstallation().tool.version);
    return;
  }
  if (!['scan', 'releases', 'compare', 'doctor'].includes(args.verb))
    throw new Error('Unknown command: ' + args.verb);
  if (args.verb === 'compare' ? (!args.before || !args.after) : (args.before || args.after))
    throw new Error('Compare requires --before FILE and --after FILE; other commands do not accept them');

  let report;
  if (args.verb === 'scan') {
    const {evaluate, checkBaseline} = await import('./differential.mjs');
    report = evaluate();
    report.baseline = checkBaseline(report);
  } else if (args.verb === 'releases') {
    const {probeAllReleases} = await import('./releases.mjs');
    report = probeAllReleases();
  } else if (args.verb === 'compare') {
    const before = readComparisonReport(args.before);
    const after = readComparisonReport(args.after);
    report = {
      ...compareScans(before.report, after.report),
      beforeScanSha256: before.sha256,
      afterScanSha256: after.sha256,
    };
  } else {
    report = inspectInstallation();
  }
  const ok = args.verb === 'scan' ? report.baseline.ok : report.ok;
  if (args.out) {
    const target = resolve(args.out);
    // Keep distinct stages: EEXIST during parent creation is NOT an existing
    // output report. Never include filesystem paths in either diagnostic.
    try {
      mkdirSync(dirname(target), {recursive: true});
    } catch {
      throw new Error('Cannot write report; path omitted');
    }
    // Exclusive creation prevents overwriting old evidence or symlink targets.
    try {
      writeFileSync(target, JSON.stringify(report, null, 2) + '\n', {flag: 'wx'});
    } catch (error) {
      if (error?.code === 'EEXIST')
        throw new Error((args.verb === 'compare' ? 'Comparison' : 'Report') +
          ' output already exists; choose a new --out path');
      throw new Error('Cannot write report; path omitted');
    }
    console.error('Wrote report');
  }
  if (args.json) console.log(JSON.stringify(report, null, 2));
  else if (args.verb === 'scan') {
    console.log('A2UI published SDK parity: ' + report.fixtureCount + ' cases, ' +
      report.divergenceCount + ' discrepancies; baseline ' + (ok ? 'MATCH' : 'DRIFT'));
    for (const row of report.rows.filter(r => r.divergent))
      console.log('  ' + row.id + ': JSON Schema=' + row.referenceValid +
        ' web_core=' + row.webCoreValid + ' (' + row.category + ')');
    if (!ok) console.error('Baseline drift: ' + JSON.stringify(report.baseline));
  } else if (args.verb === 'compare') {
    console.log('A2UI SDK parity comparison: ' + report.comparedFixtures +
      ' common fixtures; ' + (ok ? 'MATCH' : 'DRIFT'));
    console.log('  web_core ' + safeComparisonText(report.before.webCore) + ' -> ' +
      safeComparisonText(report.after.webCore));
    if (report.referenceImplementationChanged)
      console.log('  reference implementation changed; inspect before/after configuration');
    for (const key of ['resolved', 'newlyObserved', 'directionChanged', 'referenceChanged',
      'decisionChanged', 'categoryChanged', 'fixtureDefinitionChanged', 'addedFixtures', 'removedFixtures']) {
      if (report[key].length) console.log('  ' + key + ': ' +
        report[key].map(safeComparisonText).join(', '));
    }
    console.log('  persistent discrepancies: ' + report.persistent.length +
      '; stable controls: ' + report.stableControls);
    if (!ok) console.error('Review observed drift; neither report nor pinned baselines were modified');
  } else if (args.verb === 'releases') {
    for (const row of report.rows) {
      console.log(row.id + ': expected ' + row.expected +
        ', observed ' + row.observed + ' — ' + (row.matchesExpectation ? 'MATCH' : 'DRIFT'));
      if (!row.matchesExpectation && row.nextAction)
        console.error('  ' + row.failureKind +
          (row.npmErrorCode ? ' (' + row.npmErrorCode + ')' : '') + ': ' + row.nextAction);
    }
    if (!ok) console.error('Published package resolution diverged from expected baseline');
  } else {
    console.log('A2UI offline installation: ' + (ok ? 'READY' : 'NEEDS ATTENTION'));
    console.log('  Node ' + report.node.actual + ' (required ' + report.node.required +
      '): ' + (report.node.ok ? 'OK' : 'FAIL'));
    if (!report.lockfile.ok) console.log('  Lockfile: ' + report.lockfile.issues.join(', '));
    for (const item of report.packages) {
      console.log('  ' + item.name + ': pinned=' + item.expected +
        ' locked=' + (item.locked ?? 'missing') +
        ' installed=' + (item.installed ?? 'missing') +
        ' ' + (item.ok ? 'OK' : item.issues.join(', ')));
    }
  }
  if (args.strict && !ok) process.exitCode = 1;
}
main().catch(error => {
  console.error('a2ui-compat-lab: ' + (error?.message || 'Unexpected failure'));
  process.exitCode = 2;
});
