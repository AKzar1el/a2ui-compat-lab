import {readFileSync, mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';

const path = new URL('../fixtures/release-pairs.json', import.meta.url);
const probeName = 'a2ui-compat-lab-clean-install';
const probeVersion = '0.0.0';

// npm can mention ERESOLVE in advisory text even when the actual error is a
// registry failure. Only its error-code line (or a legacy error heading) is
// authoritative for dependency-conflict classification.
const infrastructureCodes = new Set([
  'EAI_AGAIN', 'ECONNABORTED', 'ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH',
  'ENETUNREACH', 'ENOTCACHED', 'ENOTFOUND', 'ETIMEDOUT', 'E401', 'E403',
  'E429', 'E500', 'E502', 'E503', 'E504',
]);

function hasNetworkResolution(value) {
  if (typeof value !== 'string' || !/^https?:\/\/[^/?#@]+(?:[/?]|$)/i.test(value) || /[\s\\\x00-\x1f\x7f]/.test(value))
    return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname) && !url.username && !url.password && !url.hash &&
      (url.pathname !== '/' || Boolean(url.search));
  } catch {
    return false;
  }
}

function hasIntegrityMetadata(value) {
  if (typeof value !== 'string' || !value || value.trim() !== value) return false;
  const digestLengths = {sha1: 20, sha256: 32, sha384: 48, sha512: 64};
  return value.split(/\s+/).every(token => {
    const match = /^(sha1|sha256|sha384|sha512)-([A-Za-z0-9+/]+={0,2})$/.exec(token);
    if (!match) return false;
    const [, algorithm, encoded] = match;
    const digest = Buffer.from(encoded, 'base64');
    const canonical = digest.toString('base64');
    return digest.length === digestLengths[algorithm] &&
      (encoded === canonical || encoded === canonical.replace(/=+$/, ''));
  });
}

function hasExpectedResolution({packages, readLockfile}) {
  try {
    const lock = JSON.parse(readLockfile());
    const root = lock?.packages?.[''];
    if (![2, 3].includes(lock?.lockfileVersion) || lock.name !== probeName ||
        lock.version !== probeVersion || root?.name !== probeName || root.version !== probeVersion ||
        !root.dependencies || Object.keys(root.dependencies).length !== Object.keys(packages).length)
      return false;
    return Object.entries(packages).every(([pkg, version]) => {
      const entry = lock.packages[`node_modules/${pkg}`];
      return Object.hasOwn(root.dependencies, pkg) && root.dependencies[pkg] === version &&
        entry?.version === version && (entry.link === undefined || entry.link === false) &&
        (entry.name === undefined || entry.name === pkg) && hasNetworkResolution(entry.resolved) &&
        hasIntegrityMetadata(entry.integrity);
    });
  } catch {
    return false;
  }
}

export function classifyInstallResult(result, resolutionEvidence) {
  const output = (result.stderr || '') + '\n' + (result.stdout || '');
  const codes = new Set([...output.matchAll(/^\s*npm\s+(?:error|ERR!)\s+code\s+([A-Z][A-Z0-9_-]*)\s*$/gmi)]
    .map(match => match[1].toUpperCase()));
  const npmErrorCode = codes.size === 1 ? [...codes][0] : null;
  const runnerErrorCode = result.error?.code ?? null;
  const legacyConflictHeading = /^\s*npm\s+(?:error|ERR!)\s+ERESOLVE(?:\s|$)/mi.test(output);
  if (runnerErrorCode === 'ETIMEDOUT') return {observed: 'infrastructure-error', failureKind: 'timeout', npmErrorCode};
  if (result.error != null) return {observed: 'infrastructure-error', failureKind: 'runner-failure', npmErrorCode};
  if (result.signal) return {observed: 'infrastructure-error', failureKind: 'interrupted', npmErrorCode};
  if (!Number.isSafeInteger(result.status) || result.status < 0)
    return {observed: 'infrastructure-error', failureKind: 'unknown-runner-state', npmErrorCode};
  if (result.status === 0) {
    if (codes.size || legacyConflictHeading)
      return {observed: 'infrastructure-error', failureKind: 'contradictory-runner-state', npmErrorCode};
    if (resolutionEvidence !== undefined && !hasExpectedResolution(resolutionEvidence))
      return {observed: 'infrastructure-error', failureKind: 'invalid-resolution-evidence', npmErrorCode};
    return {observed: 'resolves', failureKind: null, npmErrorCode};
  }
  // stdout and stderr are captured separately: their concatenation is not a timeline.
  if ([...codes].some(code => infrastructureCodes.has(code)))
    return {observed: 'infrastructure-error', failureKind: 'registry-or-network', npmErrorCode};
  if (codes.size > 1) return {observed: 'install-error', failureKind: 'ambiguous-npm-error', npmErrorCode};
  if (npmErrorCode === 'ERESOLVE' || (!npmErrorCode && legacyConflictHeading)) {
    return {observed: 'ERESOLVE', failureKind: 'dependency-conflict', npmErrorCode};
  }
  return {observed: 'install-error', failureKind: 'other-npm-error', npmErrorCode};
}

function nextAction(kind) {
  if (kind === 'registry-or-network') return 'Check npm registry access and retry; this does not prove a dependency conflict.';
  if (kind === 'timeout' || kind === 'interrupted') return 'Retry the bounded probe when the runner is available; compatibility remains unverified.';
  if (kind === 'runner-failure' || kind === 'unknown-runner-state' || kind === 'contradictory-runner-state')
    return 'Check local npm invocation and runner health before retrying.';
  if (kind === 'invalid-resolution-evidence')
    return 'Check that npm produced a local lockfile containing every exact requested package pin, network resolution and integrity digest before retrying.';
  if (kind === 'dependency-conflict') return 'Review the pinned peer dependency constraints before changing the expected baseline.';
  if (kind === 'ambiguous-npm-error' || kind === 'other-npm-error')
    return 'Inspect the npm error output; do not classify this as a peer dependency conflict.';
  return null;
}

export function getReleaseCases(manifest = JSON.parse(readFileSync(path, 'utf8'))) {
  // A zero-case matrix would make probeAllReleases().ok true without probing any SDK.
  if (!manifest || manifest.schemaVersion !== 1 || !Array.isArray(manifest.cases) ||
      manifest.cases.length < 1 || manifest.cases.length > 32)
    throw new Error('Invalid release-matrix manifest: require 1 to 32 cases');
  const seenIds = new Set();
  for (const item of manifest.cases) {
    if (!item || typeof item !== 'object' || Array.isArray(item) ||
        typeof item.id !== 'string' || !/^[a-z0-9][a-z0-9._-]*$/i.test(item.id) ||
        seenIds.has(item.id) || !['resolves', 'ERESOLVE'].includes(item.expected) ||
        !item.packages || typeof item.packages !== 'object' || Array.isArray(item.packages))
      throw new Error('Invalid release-matrix case');
    seenIds.add(item.id);
    const entries = Object.entries(item.packages);
    // A successful npm install without the published SDK pair proves nothing.
    if (entries.length > 16 || !Object.hasOwn(item.packages, '@a2ui/react') ||
        !Object.hasOwn(item.packages, '@a2ui/web_core'))
      throw new Error('Invalid release-matrix case: published A2UI SDK pair required');
    for (const [pkg, ver] of entries) {
      if (!/^[@a-zA-Z0-9/._-]+$/.test(pkg) || typeof ver !== 'string' ||
          !/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)$/.test(ver) ||
          !ver.split('.').every(part => Number.isSafeInteger(Number(part))))
        throw new Error('Package probes require pinned names and semver');
    }
  }
  return manifest.cases;
}

export function releaseProbeArgs() {
  // Ambient npm configuration must not weaken or skip the strict lockfile resolution.
  return ['install', '--package-lock-only', '--strict-peer-deps', '--ignore-scripts',
    '--legacy-peer-deps=false', '--force=false', '--dry-run=false', '--package-lock=true',
    '--global=false', '--lockfile-version=3', '--omit-lockfile-registry-resolved=false',
    '--no-audit', '--no-fund', '--progress=false', '--fetch-retries=0'];
}

export function probeRelease(item, options = {}) {
  const root = mkdtempSync(join(tmpdir(), 'a2ui-compat-matrix-'));
  try {
    writeFileSync(join(root, 'package.json'), JSON.stringify({
      name: probeName,
      version: probeVersion,
      private: true,
      dependencies: item.packages,
    }, null, 2) + '\n');
    // Package names and versions are validated and pinned; package lifecycle scripts are disabled.
    const npmArgs = releaseProbeArgs();
    const runner = process.platform === 'win32' ? 'npm.cmd' : 'npm';
    const result = spawnSync(runner, npmArgs, {
      cwd: root, shell: process.platform === 'win32', encoding: 'utf8',
      timeout: options.timeoutMs ?? 120000, maxBuffer: 2_000_000,
    });
    const combined = (result.stderr || '') + '\n' + (result.stdout || '');
    const classification = classifyInstallResult(result, {
      packages: item.packages,
      readLockfile: () => readFileSync(join(root, 'package-lock.json'), 'utf8'),
    });
    return {id: item.id, packages: item.packages, expected: item.expected, observed: classification.observed,
      matchesExpectation: classification.observed === item.expected, exitCode: result.status,
      signal: result.signal ?? null, errorCode: result.error?.code ?? null,
      npmErrorCode: classification.npmErrorCode, failureKind: classification.failureKind,
      nextAction: nextAction(classification.failureKind),
      diagnostic: [...new Set(combined.split(/\r?\n/).filter(line =>
        /npm\s+(?:ERR!|error)\s+(?:code\s+|ERESOLVE|network|fetch)|Could not resolve dependency|peer @a2ui\/web_core|Found: @a2ui\/web_core/i.test(line))
        .map(line => line.trim().slice(0, 260)))].slice(0, 7)};
  } finally {
    // The path is created by mkdtemp in the OS temp directory and never supplied by a user.
    rmSync(root, {recursive: true, force: true, maxRetries: 2});
  }
}

export function probeAllReleases(options = {}) {
  const rows = getReleaseCases().map(item => probeRelease(item, options));
  return {reportVersion: 1, kind: 'published-package-resolution', rows, ok: rows.every(row => row.matchesExpectation)};
}
