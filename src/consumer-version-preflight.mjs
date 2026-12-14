#!/usr/bin/env node
// Offline declaration preflight. This cannot establish that an app's installed
// dependency graph or private capture actually matches the lab's renderer.
import {readFileSync, statSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {assertUniqueJsonMembers} from './json-member-evidence.mjs';

const MAX_MANIFEST_BYTES = 128 * 1024;
const MAX_LOCKFILE_BYTES = 8 * 1024 * 1024;
const SDK = ['@a2ui/react', '@a2ui/web_core'];
const SECTIONS = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];
const WORKSPACE_PATH = /^[A-Za-z0-9_@-][A-Za-z0-9._@-]*(?:\/[A-Za-z0-9_@-][A-Za-z0-9._@-]*)*$/;
const PACKAGE_NAME = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/i;

// A caller must select an exact npm lockfile package path, not a filesystem traversal.
function selectedWorkspace(workspace) {
  if (workspace === undefined) return null;
  if (typeof workspace !== 'string' || workspace.length > 512 ||
      !WORKSPACE_PATH.test(workspace) || workspace.split('/').includes('node_modules'))
    throw new Error('Invalid npm workspace path; input omitted');
  return workspace;
}

// A local file: dependency also gets a lockfile link. A named npm workspace
// must additionally match a declaration on the lockfile root. Accept only
// unambiguous exact paths, segment '*' and trailing '**'; unsupported and
// exclusion patterns fail closed rather than overstate compatibility.
function rootDeclaresWorkspace(lockfileRoot, selected) {
  const patterns = lockfileRoot.workspaces;
  if (!Array.isArray(patterns) || !patterns.length ||
      patterns.some(pattern => typeof pattern !== 'string' || pattern.startsWith('!')))
    return false;
  const chosen = selected.split('/');
  return patterns.some(raw => {
    const parts = (raw.startsWith('./') ? raw.slice(2) : raw).split('/');
    if (parts.some(part => part !== '*' && part !== '**' &&
        (!WORKSPACE_PATH.test(part) || part.includes('/')))) return false;
    if (parts.slice(0, -1).includes('**')) return false;
    const recursive = parts.at(-1) === '**';
    const prefix = recursive ? parts.slice(0, -1) : parts;
    return chosen.length >= prefix.length + Number(recursive) &&
      (recursive || chosen.length === prefix.length) &&
      prefix.every((part, i) => part === '*' || part === chosen[i]);
  });
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function declaredSpecs(manifest, name) {
  const specs = [];
  for (const section of SECTIONS) {
    if (manifest[section] === undefined) continue;
    if (!isRecord(manifest[section]))
      throw new Error('Invalid dependency section; input contents omitted');
    if (Object.hasOwn(manifest[section], name)) {
      const spec = manifest[section][name];
      specs.push(typeof spec === 'string' ? spec : '');
    }
  }
  return specs;
}

function category(specs) {
  if (!specs.length) return 'missing';
  if (specs.every(spec => spec === '0.14.0')) return 'exact-0.14.0';
  if (specs.some(spec => /^(?:\^|~)?0\.15(?:\.|$)/.test(spec))) return '0.15-family';
  return 'other-or-range';
}

function result(reason, protocol, classifications) {
  const definitions = {
    eligible_declared_pair: [
      true, 'Exact published 0.14.0 declarations and v0.9 protocol match the lab test lane.',
      'Check the installed lockfile and actual captured protocol before interpreting replay results.',
    ],
    protocol_outside_test_lane: [
      false, 'The lab Chromium consumer example validates only explicit v0.9 captures.',
      'Use a separately verified renderer/protocol test lane; do not treat v0.9 CI as v1.0 coverage.',
    ],
    missing_sdk_declaration: [
      false, 'Both A2UI renderer packages must be declared to establish a version-lane match.',
      'Inspect the application lockfile or workspace resolution and select a verified renderer pair.',
    ],
    conflicting_declarations: [
      false, 'A2UI package declarations conflict across dependency sections.',
      'Resolve the application package graph without force or peer-dependency overrides.',
    ],
    sdk_generation_not_tested: [
      false, 'At least one A2UI package targets the 0.15 family, outside this v0.9/0.14 lab lane.',
      'Test with an independently strict-peer-resolved v0.15/v1.0 renderer lane when available.',
    ],
    non_exact_sdk_pin: [
      false, 'A manifest range or alternate version cannot prove the lab-tested exact SDK pair.',
      'Verify installed lockfile resolutions and explicit v0.9 capture provenance.',
    ],
    lockfile_unsupported: [
      false, 'The optional npm lockfile lacks a supported v2/v3 root package record.',
      'Supply the target application npm package-lock.json, not a yarn/pnpm lockfile or workspace-only submanifest.',
    ],
    lockfile_root_mismatch: [
      false, 'The npm lockfile root SDK declarations differ from the application manifest.',
      'Regenerate and review the lockfile with strict npm dependency resolution before replay.',
    ],
    lockfile_workspace_mismatch: [
      false, 'The selected npm workspace has no matching package record or verified lockfile link.',
      'Select a named npm workspace and its exact package-lock.json path without bypassing strict resolution.',
    ],
    lockfile_sdk_mismatch: [
      false, 'The npm lockfile does not record the exact direct React/core 0.14.0 installation pair.',
      'Inspect the resolved direct package entries before interpreting Chromium results.',
    ],
  };
  const [eligible, explanation, nextStep] = definitions[reason];
  return {
    reportVersion: 1,
    eligible,
    reason,
    protocol,
    sdkDeclarations: classifications,
    explanation,
    nextStep,
    limitations: 'Declarations only; no npm resolution, installed-package verification, capture validation, or customer compatibility claim.',
  };
}

export function evaluateManifest(manifest, protocol) {
  if (!isRecord(manifest)) throw new Error('Manifest must be a JSON object; input contents omitted');
  const react = declaredSpecs(manifest, SDK[0]);
  const core = declaredSpecs(manifest, SDK[1]);
  const classifications = {react: category(react), webCore: category(core)};
  let reason;
  if (protocol !== 'v0.9') reason = 'protocol_outside_test_lane';
  else if (!react.length || !core.length) reason = 'missing_sdk_declaration';
  else if ([react, core].some(specs => new Set(specs).size !== 1))
    reason = 'conflicting_declarations';
  else if (react[0] === '0.14.0' && core[0] === '0.14.0')
    reason = 'eligible_declared_pair';
  else if (Object.values(classifications).includes('0.15-family'))
    reason = 'sdk_generation_not_tested';
  else reason = 'non_exact_sdk_pin';
  return result(reason, protocol === 'v0.9' ? 'v0.9' : 'unverified', classifications);
}


// Report fixed reason labels, never private package names, paths or values.
function classifySdkLockRecord(packages, name, selected) {
  // A malformed nearest record still shadows a valid hoisted record.
  const ancestors = selected === null ? [] : selected.split('/');
  const candidates = [];
  while (ancestors.length > 0) {
    candidates.push(`${ancestors.join('/')}/node_modules/${name}`);
    ancestors.pop();
  }
  candidates.push(`node_modules/${name}`);
  const key = candidates.find(candidate => Object.hasOwn(packages, candidate));
  if (key === undefined) return 'missing_record';
  const installed = packages[key];
  if (!isRecord(installed)) return 'invalid_record';
  if (installed.link !== undefined && installed.link !== false) return 'linked_or_invalid_link';
  if (installed.name !== undefined && installed.name !== name) return 'package_name_mismatch';
  if (installed.version !== '0.14.0') return 'unexpected_version';
  return 'exact_version_record';
}

// An npm lockfile is metadata, not proof of the files loaded by a live app.
// Check both its root declarations and direct resolution entries, without
// reporting private package names, lockfile paths or dependency graph data.
export function evaluateConsumer(manifest, protocol, lockfile, {workspace} = {}) {
  const selected = selectedWorkspace(workspace);
  const base = evaluateManifest(manifest, protocol);
  if (lockfile === undefined) {
    if (selected !== null)
      throw new Error('Npm workspace checking requires a lockfile; input omitted');
    return base;
  }
  if (!isRecord(lockfile)) throw new Error('Invalid lockfile shape; input contents omitted');
  let reason = 'lockfile_unsupported';
  let sdkRecords;
  if ([2, 3].includes(lockfile.lockfileVersion) &&
      isRecord(lockfile.packages) && isRecord(lockfile.packages[''])) {
    const root = selected === null ? lockfile.packages[''] : lockfile.packages[selected];
    const link = selected !== null && typeof manifest.name === 'string' &&
        PACKAGE_NAME.test(manifest.name)
      ? lockfile.packages[`node_modules/${manifest.name}`] : null;
    if (selected !== null && (!isRecord(root) || !isRecord(link) ||
        link.link !== true || link.resolved !== selected ||
        !rootDeclaresWorkspace(lockfile.packages[''], selected))) {
      reason = 'lockfile_workspace_mismatch';
    } else {
      // A package moved between dependency sections changes the npm install lane.
      // Compare location and version. Workspace-local installs shadow hoisted packages.
      const matchingRoot = SDK.every(name => SECTIONS.every(section => {
        const declared = declaredSpecs({[section]: manifest[section]}, name);
        const locked = declaredSpecs({[section]: root[section]}, name);
        return declared.length === locked.length &&
          declared.every((value, index) => value === locked[index]);
      }));
      if (!matchingRoot) reason = 'lockfile_root_mismatch';
      else {
        sdkRecords = {
          react: classifySdkLockRecord(lockfile.packages, SDK[0], selected),
          webCore: classifySdkLockRecord(lockfile.packages, SDK[1], selected),
        };
        reason = Object.values(sdkRecords).every(label => label === 'exact_version_record')
          ? 'lockfile_exact_pair' : 'lockfile_sdk_mismatch';
      }
    }
  }
  const report = base.eligible && reason !== 'lockfile_exact_pair'
    ? result(reason, base.protocol, base.sdkDeclarations) : base;
  return {
    ...report,
    lockfileCheck: {
      recordedExactPair: reason === 'lockfile_exact_pair',
      reason,
      ...(reason === 'lockfile_sdk_mismatch' ? {sdkRecords} : {}),
      ...(selected !== null ? {scope: 'npm-workspace'} : {}),
    },
    limitations: 'Manifest and npm lockfile metadata only; no installed-files, runtime, capture or third-party compatibility verification.',
  };
}

function readJsonFile(path, maxBytes, label) {
  let bytes;
  try {
    const target = resolve(path);
    const stat = statSync(target);
    if (!stat.isFile() || stat.size === 0 || stat.size > maxBytes)
      throw new RangeError(`${label} must be a regular JSON file of 1 byte to ${maxBytes} bytes`);
    bytes = readFileSync(target);
  } catch (error) {
    if (error instanceof RangeError) throw error;
    throw new Error(`Cannot read ${label.toLowerCase()}; path omitted`);
  }
  let data;
  try {
    data = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
  } catch {
    throw new Error(`Invalid ${label.toLowerCase()} UTF-8; input contents omitted`);
  }
  try {
    const parsed = JSON.parse(data);
    assertUniqueJsonMembers(data, label + ' JSON');
    return parsed;
  } catch {
    throw new Error(`Invalid ${label.toLowerCase()} JSON; input contents omitted`);
  }
}

export function readManifest(path) {
  return readJsonFile(path, MAX_MANIFEST_BYTES, 'Manifest');
}

export function readLockfile(path) {
  return readJsonFile(path, MAX_LOCKFILE_BYTES, 'Lockfile');
}

function parseArgs(argv) {
  let manifest, protocol, lockfile, workspace;
  const seen = new Set();
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!['--manifest', '--protocol', '--lockfile', '--workspace'].includes(token) || seen.has(token))
      throw new Error('Unknown or duplicate option');
    seen.add(token);
    const value = argv[++i];
    if (!value || value.startsWith('--')) throw new Error('Missing option value');
    if (token === '--manifest') manifest = value;
    else if (token === '--lockfile') lockfile = value;
    else if (token === '--workspace') workspace = value;
    else protocol = value;
  }
  if (!manifest || !protocol || (workspace && !lockfile))
    throw new Error('Usage: --manifest FILE --protocol v0.9 [--lockfile FILE --workspace PATH]');
  return {manifest, protocol, lockfile, workspace};
}

function run() {
  try {
    const {manifest, protocol, lockfile, workspace} = parseArgs(process.argv.slice(2));
    const report = evaluateConsumer(readManifest(manifest), protocol,
      lockfile ? readLockfile(lockfile) : undefined, {workspace});
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.eligible ? 0 : 1;
  } catch (error) {
    // Never emit original manifest strings, private paths, or JSON parser excerpts.
    console.error(error.message);
    process.exitCode = 2;
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) run();
