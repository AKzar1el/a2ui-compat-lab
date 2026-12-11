const scanCategories = new Set(['reported-upstream', 'additional', 'format-opt-in', 'control']);

export function isFixtureId(value) {
  return typeof value === 'string' && value.length > 0 && value === value.trim();
}

function isImplementationLabel(value) {
  // Keep producer-supplied provenance exact and single-line, without hidden controls.
  return typeof value === 'string' && value.length > 0 && value === value.trim() &&
    !/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value);
}

function validateCategories(rows, label) {
  for (const row of rows.values()) {
    // Older version-1 reports may omit category; supplied labels must be valid.
    if (Object.hasOwn(row, 'category') && !scanCategories.has(row.category))
      throw new Error(label + ' contains an invalid fixture category');
  }
}

/** Compare two observed scan reports without changing the pinned baseline. */
export function compareScans(before, after, {migrationGate = false} = {}) {
  const oldRows = validateScan(before, 'before');
  const newRows = validateScan(after, 'after');
  validateCategories(oldRows, 'before');
  validateCategories(newRows, 'after');
  const ids = [...new Set([...oldRows.keys(), ...newRows.keys()])].sort();
  const resolved = [], newlyObserved = [], persistent = [], directionChanged = [];
  const referenceChanged = [], decisionChanged = [], categoryChanged = [], fixtureDefinitionChanged = [];
  const addedFixtures = [], removedFixtures = [];
  let stableControls = 0;
  const referenceImplementationChanged = before.implementations.reference !== after.implementations.reference;
  const webCoreImplementationChanged = before.implementations.webCore !== after.implementations.webCore;
  const migrationReview = {towardReference: [], awayFromReference: [], needsEvidenceReview: []};

  for (const id of ids) {
    const previous = oldRows.get(id);
    const current = newRows.get(id);
    if (!previous) { addedFixtures.push(id); continue; }
    if (!current) { removedFixtures.push(id); continue; }
    if (previous.category !== current.category) categoryChanged.push(id);
    if (previous.fixtureSha256 !== current.fixtureSha256) fixtureDefinitionChanged.push(id);
    const referenceDecisionChanged = previous.referenceValid !== current.referenceValid;
    const sdkDecisionChanged = previous.webCoreValid !== current.webCoreValid;
    if (referenceDecisionChanged) referenceChanged.push(id);
    if (sdkDecisionChanged) decisionChanged.push(id);
    // Divergence transitions alone cannot distinguish SDK behavior from changed evidence.
    if (referenceDecisionChanged || sdkDecisionChanged) {
      const reasons = [];
      if (!previous.fixtureSha256 || !current.fixtureSha256)
        reasons.push('missing-fixture-fingerprint');
      else if (previous.fixtureSha256 !== current.fixtureSha256)
        reasons.push('fixture-fingerprint-changed');
      if (referenceImplementationChanged) reasons.push('reference-implementation-changed');
      if (referenceDecisionChanged) reasons.push('reference-decision-changed');
      if (sdkDecisionChanged && !webCoreImplementationChanged) reasons.push('sdk-label-unchanged');
      if (reasons.length) migrationReview.needsEvidenceReview.push({id, reasons});
      else if (current.webCoreValid === current.referenceValid) migrationReview.towardReference.push(id);
      else migrationReview.awayFromReference.push(id);
    }
    if (previous.divergent && current.divergent) {
      if (previous.referenceValid !== current.referenceValid || previous.webCoreValid !== current.webCoreValid)
        directionChanged.push(id);
      else persistent.push(id);
    } else if (previous.divergent) resolved.push(id);
    else if (current.divergent) newlyObserved.push(id);
    else if (previous.referenceValid === current.referenceValid && previous.webCoreValid === current.webCoreValid)
      stableControls++;
  }

  const ok = !resolved.length && !newlyObserved.length && !directionChanged.length &&
    !referenceChanged.length && !decisionChanged.length && !categoryChanged.length &&
    !fixtureDefinitionChanged.length && !addedFixtures.length && !removedFixtures.length &&
    !referenceImplementationChanged && !webCoreImplementationChanged;
  const blockers = [];
  if (migrationGate) {
    // Unlike exact parity, this opt-in gate allows deliberate SDK changes only
    // when the complete comparison evidence is stable and no regression appears.
    const common = ids.filter(id => oldRows.has(id) && newRows.has(id));
    const add = (reason, count) => { if (count) blockers.push({reason, count}); };
    add('fixture-set-changed', addedFixtures.length + removedFixtures.length);
    add('fixture-fingerprints-missing', common.filter(id =>
      !oldRows.get(id).fixtureSha256 || !newRows.get(id).fixtureSha256).length);
    add('fixture-definitions-changed', fixtureDefinitionChanged.length);
    add('fixture-categories-missing', common.filter(id =>
      !Object.hasOwn(oldRows.get(id), 'category') || !Object.hasOwn(newRows.get(id), 'category')).length);
    add('fixture-categories-changed', categoryChanged.length);
    add('reference-implementation-changed', Number(referenceImplementationChanged));
    add('reference-decisions-changed', referenceChanged.length);
    add('new-discrepancies', newlyObserved.length);
    add('discrepancy-direction-changed', directionChanged.length);
    add('decision-evidence-needs-review', migrationReview.needsEvidenceReview.length);
  }
  return {
    reportVersion: 1,
    kind: 'scan-comparison',
    // Export only the fields validated and compared above, not arbitrary input metadata.
    before: {webCore: before.implementations.webCore, reference: before.implementations.reference},
    after: {webCore: after.implementations.webCore, reference: after.implementations.reference},
    comparedFixtures: ids.length - addedFixtures.length - removedFixtures.length,
    stableControls,
    resolved,
    newlyObserved,
    persistent,
    directionChanged,
    referenceChanged,
    referenceImplementationChanged,
    webCoreImplementationChanged,
    decisionChanged,
    categoryChanged,
    fixtureDefinitionChanged,
    addedFixtures,
    removedFixtures,
    migrationReview,
    ...(migrationGate ? {migrationGate: {ok: blockers.length === 0, blockers}} : {}),
    ok,
  };
}

export function validateScan(report, label) {
  if (!report || report.reportVersion !== 1 || !Array.isArray(report.rows) ||
      !report.implementations || !isImplementationLabel(report.implementations.webCore) ||
      !isImplementationLabel(report.implementations.reference))
    throw new Error(label + ' must be a version-1 A2UI scan report with implementation provenance');
  if (report.rows.length === 0)
    throw new Error(label + ' scan must include at least one fixture');
  const rows = new Map();
  for (const row of report.rows) {
    if (!row || !isFixtureId(row.id) || rows.has(row.id) ||
        typeof row.referenceValid !== 'boolean' || typeof row.webCoreValid !== 'boolean' ||
        typeof row.divergent !== 'boolean' || row.divergent !== (row.referenceValid !== row.webCoreValid))
      throw new Error(label + ' contains a malformed or duplicate fixture');
    // Historical version-1 reports may omit fingerprints, but supplied ones must be canonical.
    if (Object.hasOwn(row, 'fixtureSha256') && (typeof row.fixtureSha256 !== 'string' ||
        row.fixtureSha256.length !== 64 || !/^[0-9a-f]{64}$/.test(row.fixtureSha256)))
      throw new Error(label + ' contains an invalid fixture fingerprint');
    rows.set(row.id, row);
  }
  const observed = [...rows.values()].filter(row => row.divergent).map(row => row.id).sort();
  if (report.fixtureCount !== rows.size || report.divergenceCount !== observed.length ||
      !Array.isArray(report.divergenceIds) ||
      JSON.stringify([...report.divergenceIds].sort()) !== JSON.stringify(observed))
    throw new Error(label + ' has inconsistent fixture or discrepancy totals');
  return rows;
}
