const digest = value => typeof value === 'string' && value.length === 64 && /^[a-f0-9]{64}$/.test(value);
const label = value => typeof value === 'string' && value.length > 0 &&
  value === value.trim() && !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value);
const sameIds = (actual, expected) => Array.isArray(actual) &&
  actual.every(id => typeof id === 'string') &&
  JSON.stringify([...actual].sort()) === JSON.stringify([...expected].sort());

function validate(report, side) {
  const fail = reason => { throw new Error(side + ' parity report ' + reason); };
  if (!report || report.reportVersion !== 1 || !digest(report.sourceScanSha256) ||
      !label(report.pythonCoreVersion) || !label(report.webCoreVersion) ||
      !label(report.referenceImplementation) || typeof report.baselineMatches !== 'boolean' ||
      !Array.isArray(report.rows) || !report.rows.length || report.cases !== report.rows.length)
    fail('must contain version-1 provenance and complete fixture totals');
  const rows = new Map(), disagreements = [], pythonMismatches = [];
  for (const row of report.rows) {
    if (!row || !label(row.id) || rows.has(row.id) || !digest(row.fixtureSha256) ||
        typeof row.pythonCoreValid !== 'boolean' || typeof row.webCoreValid !== 'boolean' ||
        typeof row.referenceValid !== 'boolean' ||
        row.pythonMatchesReference !== (row.pythonCoreValid === row.referenceValid) ||
        row.pythonDiffersFromWebCore !== (row.pythonCoreValid !== row.webCoreValid))
      fail('contains malformed, contradictory or duplicate fixture evidence');
    rows.set(row.id, row);
    if (row.pythonDiffersFromWebCore) disagreements.push(row.id);
    if (!row.pythonMatchesReference) pythonMismatches.push(row.id);
  }
  if (!sameIds(report.crossSdkDisagreements, disagreements) ||
      !sameIds(report.pythonReferenceMismatches, pythonMismatches))
    fail('has inconsistent discrepancy summaries');
  if (report.baselineMatches && pythonMismatches.length) fail('has inconsistent baseline verdict');
  return rows;
}

/** Compare archived Python parity artifacts without re-running either SDK. */
export function compareParityReports(before, after, {migrationGate = false} = {}) {
  const oldRows = validate(before, 'Before'), newRows = validate(after, 'After');
  const pythonVersionChanged = before.pythonCoreVersion !== after.pythonCoreVersion;
  const webCoreVersionChanged = before.webCoreVersion !== after.webCoreVersion;
  const referenceImplementationChanged = before.referenceImplementation !== after.referenceImplementation;
  const baselineVerdictChanged = before.baselineMatches !== after.baselineMatches;
  const addedFixtures = [], removedFixtures = [], needsEvidenceReview = [];
  const crossSdk = {resolved: [], newlyObserved: [], persistent: [], directionChanged: [], stableAgreement: []};
  const python = {towardReference: [], awayFromReference: []};
  const webCore = {towardReference: [], awayFromReference: []};
  let commonFixtures = 0;
  for (const id of [...new Set([...oldRows.keys(), ...newRows.keys()])].sort()) {
    const old = oldRows.get(id), next = newRows.get(id);
    if (!old) { addedFixtures.push(id); continue; }
    if (!next) { removedFixtures.push(id); continue; }
    commonFixtures++;
    const pythonChanged = old.pythonCoreValid !== next.pythonCoreValid;
    const webCoreChanged = old.webCoreValid !== next.webCoreValid;
    const reasons = [];
    if (old.fixtureSha256 !== next.fixtureSha256) reasons.push('fixture-fingerprint-changed');
    if (referenceImplementationChanged) reasons.push('reference-implementation-changed');
    if (old.referenceValid !== next.referenceValid) reasons.push('reference-decision-changed');
    if (pythonChanged && !pythonVersionChanged) reasons.push('python-label-unchanged');
    if (webCoreChanged && !webCoreVersionChanged) reasons.push('web-core-label-unchanged');
    if (reasons.length) { needsEvidenceReview.push({id, reasons}); continue; }
    if (old.pythonDiffersFromWebCore) {
      const transition = !next.pythonDiffersFromWebCore ? 'resolved' :
        pythonChanged ? 'directionChanged' : 'persistent';
      crossSdk[transition].push(id);
    } else crossSdk[next.pythonDiffersFromWebCore ? 'newlyObserved' : 'stableAgreement'].push(id);
    if (pythonChanged)
      python[next.pythonMatchesReference ? 'towardReference' : 'awayFromReference'].push(id);
    if (webCoreChanged)
      webCore[next.webCoreValid === next.referenceValid ? 'towardReference' : 'awayFromReference'].push(id);
  }
  const provenance = report => ({sourceScanSha256: report.sourceScanSha256,
    pythonCoreVersion: report.pythonCoreVersion, webCoreVersion: report.webCoreVersion,
    referenceImplementation: report.referenceImplementation, baselineMatches: report.baselineMatches});
  const ok = !pythonVersionChanged && !webCoreVersionChanged && !referenceImplementationChanged &&
    !baselineVerdictChanged && !addedFixtures.length && !removedFixtures.length &&
    !needsEvidenceReview.length && !crossSdk.resolved.length && !crossSdk.newlyObserved.length &&
    !crossSdk.directionChanged.length &&
    !python.towardReference.length && !python.awayFromReference.length &&
    !webCore.towardReference.length && !webCore.awayFromReference.length;
  const blockers = [];
  if (migrationGate) {
    // Candidate baseline drift can describe a resolved expected disagreement.
    // Require a matched starting baseline, comparable evidence and no regression.
    const add = (reason, count) => { if (count) blockers.push({reason, count}); };
    add('before-baseline-mismatch', Number(!before.baselineMatches));
    add('fixture-set-changed', addedFixtures.length + removedFixtures.length);
    add('reference-implementation-changed', Number(referenceImplementationChanged));
    add('decision-evidence-needs-review', needsEvidenceReview.length);
    add('new-cross-sdk-disagreements', crossSdk.newlyObserved.length);
    add('cross-sdk-direction-changed', crossSdk.directionChanged.length);
    add('python-away-from-reference', python.awayFromReference.length);
    add('web-core-away-from-reference', webCore.awayFromReference.length);
  }
  return {reportVersion: 1, kind: 'python-parity-comparison', before: provenance(before),
    after: provenance(after), commonFixtures, comparableFixtures: commonFixtures - needsEvidenceReview.length,
    pythonVersionChanged, webCoreVersionChanged, referenceImplementationChanged, baselineVerdictChanged,
    addedFixtures, removedFixtures, crossSdk, python, webCore, needsEvidenceReview,
    ...(migrationGate ? {migrationGate: {ok: blockers.length === 0, blockers}} : {}), ok};
}
