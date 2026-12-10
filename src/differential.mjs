import {readFileSync} from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import {Catalog} from '@a2ui/web_core/catalog';
import {isFixtureId, validateScan} from './compare.mjs';
import {fixtureFingerprint} from './fixture-fingerprint.mjs';
import {installedPackageVersion} from './implementation-provenance.mjs';
import {assertUniqueJsonMembers} from './json-member-evidence.mjs';

const fixturesPath = new URL('../fixtures/catalog-cases.json', import.meta.url);
const baselinePath = new URL('../baselines/expected.json', import.meta.url);
const manifestPath = new URL('../package.json', import.meta.url);
const referenceConfiguration = ' / JSON Schema Draft 2020-12, format assertions off';

function validateCases(cases) {
  if (!Array.isArray(cases)) throw new Error('Fixture file must be an array');
  if (cases.length === 0) throw new Error('Fixture suite must include at least one fixture');
  const ids = new Set();
  for (const item of cases) {
    if (!Array.isArray(item) || item.length !== 3) throw new Error('Each fixture must be [id, schema, value]');
    if (!isFixtureId(item[0]) || ids.has(item[0]))
      throw new Error('Fixture names must be unique, nonempty strings without surrounding whitespace');
    ids.add(item[0]);
  }
  return cases;
}

function readLocalJson(path, label) {
  try {
    const contents = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(readFileSync(path));
    const data = JSON.parse(contents);
    assertUniqueJsonMembers(contents, label + ' JSON');
    return data;
  } catch {
    throw new Error('Invalid local ' + label + ' JSON; input contents omitted');
  }
}

export function getCases(path = fixturesPath) {
  return validateCases(readLocalJson(path, 'fixture'));
}

export function getBaseline(path = baselinePath) {
  return readLocalJson(path, 'baseline');
}

function categoryFor(baseline, fixtureIds) {
  const categories = new Map();
  for (const [field, category] of [
    ['knownUpstreamDisagreements', 'reported-upstream'],
    ['additionalDisagreements', 'additional'],
    ['formatDependentExcluded', 'format-opt-in'],
  ]) {
    const ids = baseline?.[field];
    if (!Array.isArray(ids)) throw new Error('Invalid baseline fixture category: ' + field);
    for (const id of ids) {
      if (!isFixtureId(id) || !fixtureIds.has(id) || categories.has(id))
        throw new Error('Invalid baseline fixture category: ' + field);
      categories.set(id, category);
    }
  }
  return id => categories.get(id) ?? 'control';
}

export function evaluate(cases = getCases()) {
  validateCases(cases);
  // Explicitly disable format assertions: Draft 2020-12 treats this as an optional vocabulary.
  const ajv = new Ajv2020({strict: false, validateFormats: false, allErrors: true, removeAdditional: false, coerceTypes: false, useDefaults: false});
  const classify = categoryFor(getBaseline(), new Set(getCases().map(([id]) => id)));
  const rows = [];
  for (const [id, schema, value] of cases) {
    const fixtureSha256 = fixtureFingerprint(schema, value);
    const reference = ajv.compile(schema);
    const referenceValid = Boolean(reference(structuredClone(value)));
    // Exercise the real published A2UI public API, not a reimplementation of its converter.
    const catalog = Catalog.fromJson({
      catalogId: 'https://example.com/a2ui-compat-lab-catalog',
      protocolVersion: '1.0',
      components: {},
      functions: [{name: 'check', parameters: schema, returnType: 'string'}],
    });
    const fn = catalog.functions.get('check');
    if (!fn) throw new Error('A2UI catalog did not load the test function: ' + id);
    const webCoreValid = fn.schema.safeParse(structuredClone(value)).success;
    rows.push({
      id,
      fixtureSha256,
      referenceValid,
      webCoreValid,
      divergent: referenceValid !== webCoreValid,
      category: classify(id),
    });
  }
  const divergences = rows.filter(row => row.divergent).map(row => row.id).sort();
  return {
    reportVersion: 1,
    implementations: {webCore: installedPackageVersion('@a2ui/web_core/catalog', '@a2ui/web_core'),
      reference: 'Ajv ' + installedPackageVersion('ajv/dist/2020.js', 'ajv') + referenceConfiguration},
    fixtureCount: rows.length,
    divergenceCount: divergences.length,
    divergenceIds: divergences,
    rows,
  };
}

export function checkBaseline(report, baseline = getBaseline()) {
  const rows = validateScan(report, 'Observed scan');
  const expectedFixtures = new Map(getCases().map(([id, schema, value]) =>
    [id, fixtureFingerprint(schema, value)]));
  const missingFixtures = [...expectedFixtures.keys()].filter(id => !rows.has(id)).sort();
  const unexpectedFixtures = [...rows.keys()].filter(id => !expectedFixtures.has(id)).sort();
  const classify = categoryFor(baseline, expectedFixtures);
  const categoryMismatches = [...expectedFixtures.keys()].filter(id => rows.has(id) &&
    rows.get(id).category !== classify(id)).sort();
  const fixtureDefinitionMismatches = [...expectedFixtures.keys()].filter(id => rows.has(id) &&
    rows.get(id).fixtureSha256 !== expectedFixtures.get(id)).sort();
  const expected = [...baseline.knownUpstreamDisagreements, ...baseline.additionalDisagreements].sort();
  const actual = [...report.divergenceIds].sort();
  const observedWebCoreVersion = report.implementations?.webCore ?? null;
  const expectedReferenceImplementation = 'Ajv ' +
    readLocalJson(manifestPath, 'manifest').dependencies.ajv + referenceConfiguration;
  const observedReferenceImplementation = report.implementations.reference;
  const ok = report.fixtureCount === baseline.cases && JSON.stringify(actual) === JSON.stringify(expected) &&
    observedWebCoreVersion === baseline.webCoreVersion &&
    observedReferenceImplementation === expectedReferenceImplementation &&
    missingFixtures.length === 0 && unexpectedFixtures.length === 0 && categoryMismatches.length === 0 &&
    fixtureDefinitionMismatches.length === 0;
  return {
    ok,
    expectedWebCoreVersion: baseline.webCoreVersion,
    observedWebCoreVersion,
    expectedReferenceImplementation,
    observedReferenceImplementation,
    expectedCount: baseline.cases,
    observedCount: report.fixtureCount,
    missingFixtures,
    unexpectedFixtures,
    categoryMismatches,
    fixtureDefinitionMismatches,
    expectedDiscrepancies: expected,
    observedDiscrepancies: actual,
    newlyObserved: actual.filter(id => !expected.includes(id)),
    resolvedSinceBaseline: expected.filter(id => !actual.includes(id)),
  };
}
