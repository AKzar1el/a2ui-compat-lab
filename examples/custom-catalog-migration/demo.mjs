import {constants, openSync, fstatSync, readSync, closeSync, statSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {Catalog} from '@a2ui/web_core/v0_9';
import {basicCatalog} from '@a2ui/web_core/v0_9/basic_catalog';
import {compareTrustedCatalogCapture} from '../../src/trusted-catalog-capture.mjs';

const catalogId = 'https://example.invalid/a2ui/migration-demo/v0_9';
const surfaceId = 'example-private-surface';

function makeCatalog(id) {
  return new Catalog(id, '0.9', [
    ...basicCatalog.components.values(),
    {...basicCatalog.components.get('Text'), name: 'ExampleText'},
  ], [...basicCatalog.functions.values()], basicCatalog.themeSchema);
}

// A small synthetic JSONL capture. Replace these bytes with your own saved
// capture only after supplying both trusted, application-owned catalog sets.
function captureBytes() {
  const messages = [
    {version:'v0.9', createSurface:{surfaceId, catalogId}},
    {version:'v0.9', updateDataModel:{surfaceId, path:'/', value:{label:'example-private-value'}}},
    {version:'v0.9', updateComponents:{surfaceId, components:[
      {id:'root', component:'ExampleText', text:{path:'/label'}},
    ]}},
    {version:'v0.9', createSurface:{surfaceId:'basic-control', catalogId:'__BASIC_CATALOG__'}},
  ];
  return Buffer.from(messages.map(message => JSON.stringify(message)).join('\n') + '\n');
}

const MAX_CAPTURE_BYTES = 512 * 1024;
const USAGE = 'Usage: node examples/custom-catalog-migration/demo.mjs [--capture FILE] [--simulate-missing-registration] [--markdown | --junit]';

function parseArgs(args) {
  let capture, simulate = false, format = 'json';
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--simulate-missing-registration' && !simulate) {
      simulate = true;
    } else if (['--markdown', '--junit'].includes(args[i]) && format === 'json') {
      format = args[i].slice(2);
    } else if (args[i] === '--capture' && capture === undefined &&
        args[i + 1] && !args[i + 1].startsWith('--')) {
      capture = args[++i];
    } else {
      return null;
    }
  }
  return {capture, simulate, format};
}

function readCapture(path) {
  // Avoid opening non-files, and bound the read even if the file grows.
  if (!statSync(path).isFile()) throw new Error('Not a regular capture');
  const fd = openSync(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || info.size < 1 || info.size > MAX_CAPTURE_BYTES)
      throw new Error('Invalid capture size');
    const buffer = Buffer.alloc(MAX_CAPTURE_BYTES + 1);
    let offset = 0;
    while (offset < buffer.length) {
      const bytes = readSync(fd, buffer, offset, buffer.length - offset, null);
      if (bytes === 0) break;
      offset += bytes;
    }
    if (offset < 1 || offset > MAX_CAPTURE_BYTES) throw new Error('Invalid capture size');
    return buffer.subarray(0, offset);
  } finally {
    closeSync(fd);
  }
}

// Format only the reduced, internally generated comparison, never capture content.
function renderMarkdown(review) {
  const lines = [
    '# Trusted catalog migration review',
    '',
    'Verdict: **' + review.verdict + '**',
    '',
    'Input frames: ' + review.inputFrames +
      ' | Byte chunks verified: ' + (review.chunksVerified ? 'yes' : 'no'),
    '',
    '| Observation | Before | Candidate |',
    '| --- | ---: | ---: |',
  ];
  for (const [label, key] of [
    ['Processed frames', 'processedFrames'],
    ['Applied frames', 'appliedCount'],
    ['Rejected frames', 'rejectedCount'],
    ['Observed actions', 'actionCount'],
    ['Safe to continue', 'safeToContinue'],
    ['Halted', 'halted'],
  ]) {
    lines.push('| ' + label + ' | ' + review.before[key] + ' | ' + review.after[key] + ' |');
  }
  lines.push('', 'Introduced rejections: ' + review.introducedRejections,
    'Resolved rejections: ' + review.resolvedRejections,
    'First changed frame (zero-based): ' + (review.firstChangedIndex ?? 'none'), '');
  if (review.changedSteps.length) {
    lines.push('| Frame | Operation | Before | Candidate | Changes |',
      '| ---: | --- | --- | --- | --- |');
    for (const step of review.changedSteps) {
      lines.push('| ' + step.index + ' | ' + step.operation + ' | ' +
        step.beforeOutcome + ' | ' + step.afterOutcome + ' | ' +
        step.changes.join(', ') + ' |');
    }
  } else {
    lines.push('No changed observed frames.');
  }
  const next = {
    'observed-match-clean': 'No observed drift or rejection; review the original capture and test rendering separately.',
    'observed-match-with-rejections': 'Investigate the rejected frames in the original local capture before proceeding.',
    'observed-drift': 'Inspect the changed frame indices in the original local capture; safe continuation does not erase drift.',
    'unsafe-recovery': 'Investigate the halted lane and any unprocessed frames before proceeding.',
  };
  lines.push('', next[review.verdict], '',
    'Headless comparison on one installed SDK; not browser, schema, or cross-SDK certification. Review structural metadata before sharing.');
  return lines.join('\n');
}

// The comparison supplies only fixed verdicts, numeric counts and booleans.
// No capture identifiers, component names, errors or values enter the XML.
function renderJUnit(review) {
  const verdicts = new Set([
    'observed-match-clean', 'observed-match-with-rejections', 'observed-drift', 'unsafe-recovery',
  ]);
  if (!verdicts.has(review.verdict)) throw new Error('Unsupported review verdict');
  const clean = review.verdict === 'observed-match-clean';
  const details = [
    'Verdict: ' + review.verdict,
    'Input frames: ' + review.inputFrames,
    'Byte chunks verified: ' + (review.chunksVerified ? 'yes' : 'no'),
    'Rejected frames (before/candidate): ' + review.before.rejectedCount + '/' + review.after.rejectedCount,
    'Introduced rejections: ' + review.introducedRejections,
    'Resolved rejections: ' + review.resolvedRejections,
    'First changed frame (zero-based): ' + (review.firstChangedIndex ?? 'none'),
  ].join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<testsuite name="a2ui-trusted-catalog-migration" tests="1" failures="' + (clean ? '0' : '1') + '" errors="0">',
    '  <testcase classname="a2ui.trusted-catalog" name="clean-migration">',
    clean ? '    <system-out>' + details + '</system-out>' :
      '    <failure message="' + review.verdict + '">' + details + '</failure>',
    '  </testcase>',
    '</testsuite>',
  ].join('\n');
}

export function runDemo(args, {
  write = line => console.log(line),
  writeError = line => console.error(line),
} = {}) {
  const options = parseArgs(args);
  if (!options) {
    writeError(USAGE);
    return 2;
  }
  try {
    const {capture, simulate, format} = options;
    const raw = capture === undefined ? captureBytes() : readCapture(capture);
    const review = compareTrustedCatalogCapture(raw, {
      beforeCatalogs: [makeCatalog(catalogId)],
      // A replacement registration ID no longer satisfies the saved capture.
      afterCatalogs: [makeCatalog(simulate ? catalogId + '/replacement' : catalogId)],
      verifyChunks: true,
    });
    write(format === 'markdown' ? renderMarkdown(review) :
      format === 'junit' ? renderJUnit(review) : JSON.stringify(review, null, 2));
    return review.verdict === 'observed-match-clean' ? 0 : 1;
  } catch {
    writeError('Custom catalog migration demo failed.');
    return 2;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]))
  process.exitCode = runDemo(process.argv.slice(2));
