import {readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {hasNetworkResolution, hasIntegrityMetadata} from './lock-evidence.mjs';
import {assertUniqueJsonMembers} from './json-member-evidence.mjs';

const defaultRoot = fileURLToPath(new URL('../', import.meta.url));

function readJson(path) {
  try {
    // A directory or special file is not valid installation metadata.
    if (!statSync(path).isFile()) return {data: null, error: 'invalid-path'};
    const bytes = readFileSync(path);
    try {
      // Preserve the original JSON evidence: replacement characters and duplicate
      // keys must not silently turn a malformed installation into a clean report.
      const contents = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(bytes);
      const data = JSON.parse(contents);
      assertUniqueJsonMembers(contents, 'Installation metadata JSON');
      return {data, error: null};
    } catch {
      return {data: null, error: 'invalid-json'};
    }
  } catch (error) {
    if (error?.code === 'ENOENT') return {data: null, error: 'missing'};
    if (error?.code === 'EISDIR' || error?.code === 'ENOTDIR')
      return {data: null, error: 'invalid-path'};
    throw error;
  }
}

function isExactPin(value) {
  if (typeof value !== 'string') return false;
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(value);
  if (match?.[0] !== value) return false;
  if (!match.slice(1, 4).every(part => Number.isSafeInteger(Number(part)))) return false;
  // Numeric prerelease identifiers cannot contain leading zeroes; build identifiers can.
  return match[4]?.split('.').every(part => !/^0\d+$/.test(part)) ?? true;
}

function isPortablePackageName(name) {
  if (/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i.exec(name)?.[0] !== name) return false;
  // Avoid dot-segment normalization and Windows device/filename aliases.
  return name.split('/').every(segment => !segment.endsWith('.') &&
    !/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(segment));
}

// Local-only readiness signal: no registry calls, subprocesses or generated files.
export function inspectInstallation({root = defaultRoot, nodeVersion = process.versions.node, loadJson = readJson} = {}) {
  const manifest = loadJson(join(root, 'package.json'));
  if (!manifest.data || typeof manifest.data !== 'object' || Array.isArray(manifest.data)) {
    throw new Error('Project manifest is ' + (manifest.error ?? 'invalid'));
  }
  const dependencies = manifest.data.dependencies ?? {};
  if (!dependencies || typeof dependencies !== 'object' || Array.isArray(dependencies)) {
    throw new Error('Project dependencies must be an object');
  }
  const required = manifest.data.engines?.node ?? null;
  const supportedEngine = typeof required === 'string' ?
    /^>=(0|[1-9]\d*)(?:\.(0|[1-9]\d*)(?:\.(0|[1-9]\d*))?)?$/.exec(required.trim()) : null;
  // npm engine ranges exclude prereleases unless explicitly requested.
  const installedNode = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(nodeVersion);
  const minimum = supportedEngine?.slice(1).map(part => Number(part ?? 0));
  const actual = installedNode?.[0] === nodeVersion ? installedNode.slice(1).map(Number) : null;
  // Never compare rounded or infinite SemVer numeric components.
  const nodeOk = Boolean(minimum && actual && minimum.every(Number.isSafeInteger) &&
    actual.every(Number.isSafeInteger) &&
    (actual[0] > minimum[0] ||
      (actual[0] === minimum[0] &&
       (actual[1] > minimum[1] ||
        (actual[1] === minimum[1] && actual[2] >= minimum[2])))));

  const lock = loadJson(join(root, 'package-lock.json'));
  const lockRoot = lock.data?.packages?.[''];
  const lockDependencies = lockRoot?.dependencies;
  const validLockDependencies = Boolean(lockDependencies && typeof lockDependencies === 'object' && !Array.isArray(lockDependencies));
  const lockIssues = [];
  if (lock.error) lockIssues.push(lock.error);
  else {
    // Both modern npm lockfile formats carry project identity at two levels.
    if (![2, 3].includes(lock.data?.lockfileVersion)) lockIssues.push('unsupported-lockfile-version');
    if (!lockRoot || typeof lockRoot !== 'object' || Array.isArray(lockRoot)) lockIssues.push('invalid-lock-root');
    else {
      if (typeof manifest.data.name !== 'string' || !manifest.data.name.trim() ||
          lock.data.name !== manifest.data.name || lockRoot.name !== manifest.data.name)
        lockIssues.push('project-name-mismatch');
      if (typeof manifest.data.version !== 'string' || !manifest.data.version.trim() ||
          lock.data.version !== manifest.data.version || lockRoot.version !== manifest.data.version)
        lockIssues.push('project-version-mismatch');
      if (!validLockDependencies) lockIssues.push('invalid-lock-dependencies');
      else if (Object.keys(lockDependencies).length !== Object.keys(dependencies).length ||
          Object.keys(dependencies).some(name => !Object.hasOwn(lockDependencies, name)))
        lockIssues.push('lock-direct-dependency-set-mismatch');
    }
  }

  // An apparently consistent empty manifest is not an A2UI-ready installation.
  const requiredDeps = ['@a2ui/web_core', 'ajv'];
  const packageNames = [...new Set([...Object.keys(dependencies), ...requiredDeps])];
  const packages = packageNames.map(name => {
    if (!Object.hasOwn(dependencies, name)) return {
      name, expected: null, locked: null, installed: null, ok: false,
      issues: ['missing-required-dependency'],
    };
    const expected = dependencies[name];
    const issues = [];
    const safeName = isPortablePackageName(name);
    const pinned = isExactPin(expected);
    if (!safeName) issues.push('invalid-package-name');
    if (!pinned) issues.push('not-exactly-pinned');
    const lockEntry = safeName ? lock.data?.packages?.['node_modules/' + name] : null;
    const locked = lockEntry?.version ?? null;
    if (locked !== expected) issues.push('lock-version-mismatch');
    if (lockEntry?.name !== undefined && lockEntry.name !== name) issues.push('lock-name-mismatch');
    if (lockEntry?.link !== undefined && lockEntry.link !== false) issues.push('lock-link-not-allowed');
    if (lockEntry && !hasNetworkResolution(lockEntry.resolved)) issues.push('lock-invalid-resolution');
    if (lockEntry && !hasIntegrityMetadata(lockEntry.integrity)) issues.push('lock-invalid-integrity');
    if (!validLockDependencies || !Object.hasOwn(lockDependencies, name) || lockDependencies[name] !== expected)
      issues.push('lock-direct-pin-mismatch');
    const installedFile = safeName ? loadJson(join(root, 'node_modules', ...name.split('/'), 'package.json')) : null;
    const installed = installedFile?.data?.version ?? null;
    if (installedFile?.error) issues.push('install-' + installedFile.error);
    else {
      if (installed !== expected) issues.push('install-version-mismatch');
      if (installedFile && installedFile.data?.name !== name) issues.push('install-name-mismatch');
    }
    return {name, expected, locked, installed, ok: issues.length === 0, issues};
  });

  const report = {
    reportVersion: 1,
    tool: {name: manifest.data.name, version: manifest.data.version},
    node: {actual: nodeVersion, required, ok: nodeOk},
    lockfile: {ok: lockIssues.length === 0, issues: lockIssues},
    packages,
  };
  report.ok = report.node.ok && report.lockfile.ok && packages.every(item => item.ok);
  return report;
}
