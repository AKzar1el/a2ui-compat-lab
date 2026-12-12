#!/usr/bin/env node
import {closeSync, constants, fstatSync, mkdirSync, openSync, readSync, statSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {dirname, resolve} from 'node:path';
import {inspectInstallation} from './doctor.mjs';
import {compareScans} from './compare.mjs';
import {compareParityReports} from './parity-compare.mjs';
import {assertUniqueJsonMembers} from './json-member-evidence.mjs';

function usage() {
  console.log('a2ui-compat-lab — published A2UI SDK parity and release checks');
  console.log('  node src/cli.mjs scan [--strict] [--json] [--out FILE]');
  console.log('  node src/cli.mjs releases [--strict] [--json] [--out FILE]');
  console.log('  node src/cli.mjs compare --before FILE --after FILE [--strict | --migration-gate] [--json | --markdown | --junit] [--out FILE]');
  console.log('  node src/cli.mjs compare-parity --before FILE --after FILE [--strict | --migration-gate] [--json | --markdown | --junit] [--out FILE]');
  console.log('  node src/cli.mjs doctor [--strict] [--json] [--out FILE]  (offline install check)');
  console.log('  node src/cli.mjs --version');
  console.log('  npm test  (offline, deterministic regression tests)');
  console.log('Note: releases accesses npm and can take minutes; scan is fully offline after npm ci.');
}

function parseArgs(argv) {
  const verb = argv[0] ?? 'help';
  let strict = false, migrationGate = false, json = false, markdown = false, junit = false, out = null, before = null, after = null;
  const known = new Set(['--strict', '--migration-gate', '--json', '--markdown', '--junit', '--out', '--before', '--after']);
  const seen = new Set();
  for (let i = 1; i < argv.length; i++) {
    const token = argv[i];
    if (!known.has(token)) throw new Error('Unknown or incomplete option: ' + token);
    if (seen.has(token)) throw new Error('Duplicate option: ' + token);
    seen.add(token);
    if (token === '--strict') strict = true;
    else if (token === '--migration-gate') migrationGate = true;
    else if (token === '--json') json = true;
    else if (token === '--markdown') markdown = true;
    else if (token === '--junit') junit = true;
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
  return {verb, strict, migrationGate, json, markdown, junit, out, before, after};
}

const MAX_COMPARISON_BYTES = 8 * 1024 * 1024;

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

function formatComparisonMarkdown(report) {
  const {towardReference, awayFromReference, needsEvidenceReview} = report.migrationReview;
  const counts = [
    ['Common fixtures', report.comparedFixtures],
    ['SDK decisions toward reference', towardReference.length],
    ['SDK decisions away from reference', awayFromReference.length],
    ['Decisions needing evidence review', needsEvidenceReview.length],
    ['Persistent discrepancies', report.persistent.length],
    ['Stable controls', report.stableControls],
    ['Changed SDK decisions', report.decisionChanged.length],
    ['Changed reference decisions', report.referenceChanged.length],
    ['Changed categories', report.categoryChanged.length],
    ['Changed fixture definitions', report.fixtureDefinitionChanged.length],
    ['Added fixtures', report.addedFixtures.length],
    ['Removed fixtures', report.removedFixtures.length],
  ];
  const reasons = ['missing-fixture-fingerprint', 'fixture-fingerprint-changed',
    'reference-implementation-changed', 'reference-decision-changed', 'sdk-label-unchanged'];
  const lines = [
    '# A2UI SDK migration review', '',
    '**' + (report.ok ? 'MATCH' : 'DRIFT') + '**', '',
    '- SDK implementation label changed: ' + (report.webCoreImplementationChanged ? 'yes' : 'no'),
    '- Reference implementation label changed: ' + (report.referenceImplementationChanged ? 'yes' : 'no'),
    '', '| Evidence | Count |', '| --- | ---: |',
    ...counts.map(([label, count]) => '| ' + label + ' | ' + count + ' |'),
    '', '## Evidence review reasons', '',
    '| Reason | Fixtures |', '| --- | ---: |',
    ...reasons.map(reason => '| ' + reason + ' | ' +
      needsEvidenceReview.filter(item => item.reasons.includes(reason)).length + ' |'),
    '', 'Counts can overlap; observed transitions are not causal proof.', '',
  ];
  if (report.migrationGate) {
    lines.push('## Opt-in migration gate', '',
      '**Migration gate: ' + (report.migrationGate.ok ? 'PASS' : 'BLOCKED') + '**', '',
      'This gate evaluates only recorded scan decisions and evidence consistency; it is not upgrade approval.', '');
    if (report.migrationGate.blockers.length) {
      lines.push('| Blocker | Count |', '| --- | ---: |',
        ...report.migrationGate.blockers.map(({reason, count}) => '| ' + reason + ' | ' + count + ' |'), '');
    }
  }
  lines.push('## Next steps', '');
  if (awayFromReference.length) lines.push('- Investigate decisions away from the reference before upgrading.');
  if (towardReference.length) lines.push('- Review decisions toward the reference before changing the pinned baseline.');
  if (needsEvidenceReview.length || report.referenceImplementationChanged ||
      report.fixtureDefinitionChanged.length || report.addedFixtures.length || report.removedFixtures.length)
    lines.push('- Repeat both scans with identical fixture inputs and reference configuration.');
  if (report.categoryChanged.length)
    lines.push('- Review changed fixture category metadata before accepting the comparison.');
  if (report.webCoreImplementationChanged || needsEvidenceReview.some(item => item.reasons.includes('sdk-label-unchanged')))
    lines.push('- Verify exact installed SDK versions and the execution environment.');
  if (report.ok) lines.push('- No drift was observed in the supplied scans; this does not certify broader compatibility.');
  lines.push('- Keep the original JSON evidence locally for fixture-level review; this summary omits input identifiers, labels, paths and digests.');
  return lines.join('\n') + '\n';
}

function formatParityMarkdown(report) {
  const {crossSdk, python, webCore, needsEvidenceReview} = report;
  const counts = [
    ['Common fixtures', report.commonFixtures],
    ['Comparable fixtures', report.comparableFixtures],
    ['Resolved disagreements', crossSdk.resolved.length],
    ['New disagreements', crossSdk.newlyObserved.length],
    ['Persistent disagreements', crossSdk.persistent.length],
    ['Reversed disagreements', crossSdk.directionChanged.length],
    ['Stable agreement', crossSdk.stableAgreement.length],
    ['Python decisions toward reference', python.towardReference.length],
    ['Python decisions away from reference', python.awayFromReference.length],
    ['Web core decisions toward reference', webCore.towardReference.length],
    ['Web core decisions away from reference', webCore.awayFromReference.length],
    ['Decisions needing evidence review', needsEvidenceReview.length],
    ['Added fixtures', report.addedFixtures.length],
    ['Removed fixtures', report.removedFixtures.length],
  ];
  const reasons = ['fixture-fingerprint-changed', 'reference-implementation-changed',
    'reference-decision-changed', 'python-label-unchanged', 'web-core-label-unchanged'];
  const lines = [
    '# A2UI cross-SDK parity review', '',
    '**' + (report.ok ? 'MATCH' : 'DRIFT') + '**', '',
    '- Python SDK label changed: ' + (report.pythonVersionChanged ? 'yes' : 'no'),
    '- Web core SDK label changed: ' + (report.webCoreVersionChanged ? 'yes' : 'no'),
    '- Reference implementation label changed: ' + (report.referenceImplementationChanged ? 'yes' : 'no'),
    '- Baseline verdict changed: ' + (report.baselineVerdictChanged ? 'yes' : 'no'),
    '', '| Evidence | Count |', '| --- | ---: |',
    ...counts.map(([label, count]) => '| ' + label + ' | ' + count + ' |'),
    '', '## Evidence review reasons', '',
    '| Reason | Fixtures |', '| --- | ---: |',
    ...reasons.map(reason => '| ' + reason + ' | ' +
      needsEvidenceReview.filter(item => item.reasons.includes(reason)).length + ' |'),
    '', 'Counts can overlap; agreement between SDKs is not necessarily correctness.', '',
  ];
  if (report.migrationGate) {
    lines.push('## Opt-in migration gate', '',
      '**Migration gate: ' + (report.migrationGate.ok ? 'PASS' : 'BLOCKED') + '**', '',
      'Archived parity evidence only; not upgrade approval.', '');
    if (report.migrationGate.blockers.length)
      lines.push('| Blocker | Count |', '| --- | ---: |',
        ...report.migrationGate.blockers.map(({reason, count}) => '| ' + reason + ' | ' + count + ' |'), '');
  }
  lines.push('## Next steps', '');
  if (python.awayFromReference.length || webCore.awayFromReference.length)
    lines.push('- Investigate decisions away from the reference even if both SDKs agree.');
  if (python.towardReference.length || webCore.towardReference.length)
    lines.push('- Review improvements before separately changing the pinned baseline.');
  if (needsEvidenceReview.length || report.addedFixtures.length || report.removedFixtures.length ||
      report.referenceImplementationChanged)
    lines.push('- Repeat both parity runs with identical fixture definitions and reference configuration.');
  if (report.pythonVersionChanged || report.webCoreVersionChanged ||
      needsEvidenceReview.some(item => item.reasons.includes('python-label-unchanged') ||
        item.reasons.includes('web-core-label-unchanged')))
    lines.push('- Verify recorded SDK versions against the actual installed packages.');
  lines.push('- Keep original JSON evidence locally for fixture-level review. Counts may still be sensitive.');
  return lines.join('\n') + '\n';
}

// A JUnit testcase represents the single advisory gate, not individual fixtures.
function formatMigrationJunit(report) {
  const {ok, blockers} = report.migrationGate;
  const parity = report.kind === 'python-parity-comparison';
  const suite = parity ? 'A2UI cross-SDK parity migration' : 'A2UI SDK scan migration';
  const classname = parity ? 'a2ui.parity.migration' : 'a2ui.scan.migration';
  const failures = ok ? 0 : 1;
  const counts = 'tests="1" failures="' + failures + '" errors="0" skipped="0"';
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<testsuites ' + counts + '>',
    '  <testsuite name="' + suite + '" ' + counts + '>',
    '    <testcase classname="' + classname + '" name="Advisory migration gate">',
  ];
  // Blocker names are fixed by the comparators; counts are derived from validated
  // reports. Never include fixture IDs, user labels, paths or hashes here.
  if (!ok) {
    lines.push('      <failure message="Migration gate blocked">' +
      blockers.map(({reason, count}) => reason + ': ' + count).join('; ') + '</failure>');
  }
  lines.push('    </testcase>', '  </testsuite>', '</testsuites>');
  return lines.join('\n') + '\n';
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.migrationGate && (!['compare', 'compare-parity'].includes(args.verb) || args.strict))
    throw new Error('--migration-gate requires compare or compare-parity and cannot be combined with --strict');
  if (args.markdown && (!['compare', 'compare-parity'].includes(args.verb) || args.json))
    throw new Error('--markdown requires compare or compare-parity and cannot be combined with --json');
  if (args.junit && (!['compare', 'compare-parity'].includes(args.verb) || !args.migrationGate || args.json || args.markdown))
    throw new Error('--junit requires a comparison with --migration-gate and cannot be combined with --json or --markdown');
  if (args.verb === 'help' || args.verb === '--help') return usage();
  if (args.verb === '--version' || args.verb === 'version') {
    if (args.strict || args.json || args.out || args.before || args.after)
      throw new Error('Version command takes no options');
    console.log(inspectInstallation().tool.version);
    return;
  }
  if (!['scan', 'releases', 'compare', 'compare-parity', 'doctor'].includes(args.verb))
    throw new Error('Unknown command: ' + args.verb);
  const isComparison = ['compare', 'compare-parity'].includes(args.verb);
  if (isComparison ? (!args.before || !args.after) : (args.before || args.after))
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
      ...compareScans(before.report, after.report, {migrationGate: args.migrationGate}),
      beforeScanSha256: before.sha256,
      afterScanSha256: after.sha256,
    };
  } else if (args.verb === 'compare-parity') {
    const before = readComparisonReport(args.before);
    const after = readComparisonReport(args.after);
    report = {
      ...compareParityReports(before.report, after.report, {migrationGate: args.migrationGate}),
      beforeParitySha256: before.sha256,
      afterParitySha256: after.sha256,
    };
  } else {
    report = inspectInstallation();
  }
  const ok = args.verb === 'scan' ? report.baseline.ok : report.ok;
  const formatted = args.markdown ?
    (args.verb === 'compare-parity' ? formatParityMarkdown(report) : formatComparisonMarkdown(report)) :
    args.junit ? formatMigrationJunit(report) : null;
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
      writeFileSync(target, formatted ?? (JSON.stringify(report, null, 2) + '\n'), {flag: 'wx'});
    } catch (error) {
      if (error?.code === 'EEXIST')
        throw new Error((isComparison ? 'Comparison' : 'Report') +
          ' output already exists; choose a new --out path');
      throw new Error('Cannot write report; path omitted');
    }
    console.error('Wrote report');
  }
  if (formatted !== null) process.stdout.write(formatted);
  else if (args.json) console.log(JSON.stringify(report, null, 2));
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
    const {towardReference, awayFromReference, needsEvidenceReview} = report.migrationReview;
    if (towardReference.length || awayFromReference.length || needsEvidenceReview.length) {
      console.log('  SDK migration triage (observations, not causal proof):');
      if (towardReference.length) console.log('    toward reference: ' + towardReference.map(safeComparisonText).join(', '));
      if (awayFromReference.length) console.log('    away from reference: ' + awayFromReference.map(safeComparisonText).join(', '));
      for (const {id, reasons} of needsEvidenceReview)
        console.log('    evidence review: ' + safeComparisonText(id) + ' (' + reasons.join(', ') + ')');
    }
    console.log('  persistent discrepancies: ' + report.persistent.length +
      '; stable controls: ' + report.stableControls);
    if (!ok) console.error('Review observed drift; neither report nor pinned baselines were modified');
    if (report.migrationGate) {
      console.log('  Migration gate: ' + (report.migrationGate.ok ? 'PASS' : 'BLOCKED'));
      for (const {reason, count} of report.migrationGate.blockers)
        console.log('    ' + reason + ': ' + count);
      console.log('  Scan evidence only; not upgrade approval.');
    }
  } else if (args.verb === 'compare-parity') {
    console.log('A2UI archived cross-SDK parity: ' + report.comparableFixtures + ' / ' +
      report.commonFixtures + ' common fixtures comparable; ' + (ok ? 'MATCH' : 'DRIFT'));
    const {crossSdk, python, webCore} = report;
    console.log('  cross-SDK disagreements: ' + crossSdk.resolved.length + ' resolved, ' +
      crossSdk.newlyObserved.length + ' new, ' + crossSdk.persistent.length + ' persistent, ' +
      crossSdk.directionChanged.length + ' reversed; stable agreement: ' + crossSdk.stableAgreement.length);
    console.log('  Python decisions toward/away from reference: ' +
      python.towardReference.length + '/' + python.awayFromReference.length);
    console.log('  web_core decisions toward/away from reference: ' +
      webCore.towardReference.length + '/' + webCore.awayFromReference.length);
    console.log('  evidence review: ' + report.needsEvidenceReview.length +
      '; added: ' + report.addedFixtures.length + '; removed: ' + report.removedFixtures.length);
    console.log('  recorded label changes: Python=' + report.pythonVersionChanged +
      ', web_core=' + report.webCoreVersionChanged + ', reference=' + report.referenceImplementationChanged +
      '; baseline verdict changed=' + report.baselineVerdictChanged);
    if (report.migrationGate) {
      console.log('  Migration gate: ' + (report.migrationGate.ok ? 'PASS' : 'BLOCKED'));
      for (const {reason, count} of report.migrationGate.blockers)
        console.log('    ' + reason + ': ' + count);
      console.log('  Archived parity evidence only; not upgrade approval.');
    }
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
  if ((args.strict && !ok) || (args.migrationGate && !report.migrationGate.ok)) process.exitCode = 1;
}
main().catch(error => {
  console.error('a2ui-compat-lab: ' + (error?.message || 'Unexpected failure'));
  process.exitCode = 2;
});
