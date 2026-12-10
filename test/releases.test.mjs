import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classifyInstallResult, getReleaseCases, releaseProbeArgs} from '../src/releases.mjs';

test('release probe explicitly overrides npm settings that weaken strict resolution', () => {
  const args = releaseProbeArgs();
  for (const required of ['--strict-peer-deps', '--legacy-peer-deps=false', '--force=false',
    '--dry-run=false', '--package-lock=true', '--package-lock-only', '--ignore-scripts',
    '--global=false', '--lockfile-version=3', '--omit-lockfile-registry-resolved=false']) {
    assert.ok(args.includes(required), `missing explicit npm setting: ${required}`);
  }
});

test('published release probes are fixed, isolated and semver-pinned', () => {
  const rows = getReleaseCases();
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(row => row.id), ['a2ui-react-webcore-0.14', 'a2ui-react-webcore-0.15']);
  assert.deepEqual(rows.map(row => row.expected), ['resolves', 'ERESOLVE']);
  for (const row of rows) {
    assert.ok(row.packages['@a2ui/react']);
    assert.ok(row.packages['@a2ui/web_core']);
    assert.ok(Object.values(row.packages).every(version => /^\d+\.\d+\.\d+$/.test(version)));
  }
});


test('release matrix rejects empty cases and probes that omit the actual SDK pair', () => {
  const cases = getReleaseCases();
  const manifest = rows => ({schemaVersion: 1, cases: rows});
  const valid = structuredClone(cases[0]);
  assert.throws(() => getReleaseCases(manifest([])), /release.matrix/i,
    'an empty matrix must never be a vacuous green');
  assert.throws(() => getReleaseCases(manifest([{
    ...valid, packages: {'react': '19.2.0', 'react-dom': '19.2.0'},
  }])), /release.matrix/i, 'an npm install without either SDK is not a valid A2UI probe');
  assert.throws(() => getReleaseCases(manifest([{
    ...valid, packages: {'@a2ui/react': '0.14.0', react: '19.2.0'},
  }])), /release.matrix/i, 'both published SDKs must be present');
  assert.throws(() => getReleaseCases(manifest([{...valid, packages: {}}])), /release.matrix/i);
  assert.throws(() => getReleaseCases(manifest([{...valid, packages: null}])), /release.matrix/i);
});

test('release matrix rejects duplicate or malformed cases before npm is invoked', () => {
  const cases = getReleaseCases();
  const manifest = rows => ({schemaVersion: 1, cases: rows});
  const first = structuredClone(cases[0]);
  assert.throws(() => getReleaseCases(manifest([first, {...first}])), /release.matrix/i,
    'duplicate IDs erase one-to-one baseline identity');
  assert.throws(() => getReleaseCases(manifest([null])), /release.matrix/i);
  assert.throws(() => getReleaseCases(manifest([{...first, id: ' '}])) , /release.matrix/i);
  assert.throws(() => getReleaseCases(manifest([{...first, expected: 'unknown'}])), /release.matrix/i);
});

test('raw release matrix evidence rejects ambiguous JSON before any probe', () => {
  const cases = getReleaseCases();
  const valid = JSON.stringify({schemaVersion: 1, cases});
  for (const raw of [
    valid.replace('"schemaVersion":1', '"schemaVersion":2,"schemaVersion":1'),
    valid.replace('"schemaVersion":1', '"schemaVersion":2,"schema\\u0056ersion":1'),
    '\uFEFF' + valid,
    ...['1e400', '1e-400', '-0', '['.repeat(256) + '1' + ']'.repeat(256)]
      .map(value => valid.replace('{', '{"ignored":' + value + ',')),
    Buffer.concat([Buffer.from('{"ignored":"'), Buffer.from([0xff]), Buffer.from('",' + valid.slice(1))]),
  ]) {
    assert.throws(() => getReleaseCases(raw), /release.matrix.*input contents omitted/i);
  }
  const control = valid.replace('{', '{"ignored":{"one":{"n":"1e400"},"two":{"n":5e-324}},');
  assert.deepEqual(getReleaseCases(control), cases);
  assert.deepEqual(getReleaseCases(Buffer.from(control)), cases);
});

test('release matrix requires canonical stable npm version pins for every package', () => {
  const first = getReleaseCases()[0];
  const manifest = version => ({schemaVersion: 1, cases: [{...first,
    packages: {...first.packages, react: version}}]});
  for (const version of ['00.14.0', '0.014.0', '0.14.00', '0.14.0\n', ' 0.14.0',
    '0.14.0-rc.1', '0.14.0+build', '9007199254740992.0.0']) {
    assert.throws(() => getReleaseCases(manifest(version)), /pinned names and semver/i,
      `invalid stable pin ${JSON.stringify(version)} must not reach npm`);
  }
  for (const version of ['0.0.0', '19.2.0', '100.200.300']) {
    assert.equal(getReleaseCases(manifest(version))[0].packages.react, version);
  }
});

test('a real npm dependency-conflict code is distinguished from advisory text', () => {
  assert.deepEqual(classifyInstallResult({status: 1, stderr: 'npm error code ERESOLVE\nnpm error ERESOLVE unable to resolve dependency tree'}),
    {observed: 'ERESOLVE', failureKind: 'dependency-conflict', npmErrorCode: 'ERESOLVE'});
  assert.deepEqual(classifyInstallResult({status: 1, stderr: 'npm ERR! ERESOLVE unable to resolve dependency tree'}),
    {observed: 'ERESOLVE', failureKind: 'dependency-conflict', npmErrorCode: null});
  assert.deepEqual(classifyInstallResult({status: 1, stderr: 'npm error package graph mentions ERESOLVE in a suggestion'}),
    {observed: 'install-error', failureKind: 'other-npm-error', npmErrorCode: null});
});

test('network errors never masquerade as an expected ERESOLVE baseline', () => {
  const result = classifyInstallResult({status: 1, stderr: 'npm error code ENOTFOUND\nnpm error ERESOLVE may be mentioned in help text'});
  assert.deepEqual(result, {observed: 'infrastructure-error', failureKind: 'registry-or-network', npmErrorCode: 'ENOTFOUND'});
  const offline = classifyInstallResult({status: 1, stderr: 'npm ERR! code ENOTCACHED'});
  assert.equal(offline.observed, 'infrastructure-error');
});

test('conflicting authoritative npm codes cannot confirm a dependency conflict', () => {
  const conflict = 'npm error code ERESOLVE';
  const network = 'npm ERR! code ECONNRESET';
  for (const [stderr, stdout] of [[network, conflict], [conflict, network],
    [network + '\n' + conflict, ''], [conflict + '\n' + network, '']]) {
    assert.deepEqual(classifyInstallResult({status: 1, stderr, stdout}),
      {observed: 'infrastructure-error', failureKind: 'registry-or-network', npmErrorCode: null});
  }
  assert.deepEqual(classifyInstallResult({status: 1, stderr: 'npm error code ETARGET', stdout: conflict}),
    {observed: 'install-error', failureKind: 'ambiguous-npm-error', npmErrorCode: null});
  assert.deepEqual(classifyInstallResult({status: 1, stderr: conflict, stdout: 'npm ERR! code ERESOLVE'}),
    {observed: 'ERESOLVE', failureKind: 'dependency-conflict', npmErrorCode: 'ERESOLVE'});
});

test('runner timeouts and process failures override stale npm output', () => {
  const timedOut = classifyInstallResult({status: null, signal: 'SIGTERM', error: {code: 'ETIMEDOUT'}, stderr: 'npm error code ERESOLVE'});
  assert.deepEqual(timedOut, {observed: 'infrastructure-error', failureKind: 'timeout', npmErrorCode: 'ERESOLVE'});
  assert.equal(classifyInstallResult({status: null, error: {code: 'ENOENT'}, stderr: 'npm error code ERESOLVE'}).failureKind, 'runner-failure');
  assert.equal(classifyInstallResult({status: null, signal: 'SIGTERM'}).failureKind, 'interrupted');
  assert.equal(classifyInstallResult({status: null}).failureKind, 'unknown-runner-state');
});

test('invalid or contradictory runner results cannot establish release compatibility', () => {
  for (const status of [undefined, null, NaN, -1, 1.5, '1']) {
    assert.deepEqual(classifyInstallResult({status, stderr: 'npm error code ERESOLVE'}),
      {observed: 'infrastructure-error', failureKind: 'unknown-runner-state', npmErrorCode: 'ERESOLVE'});
  }
  assert.deepEqual(classifyInstallResult({status: 0, error: new Error('spawn failed')}),
    {observed: 'infrastructure-error', failureKind: 'runner-failure', npmErrorCode: null});
  for (const code of ['ERESOLVE', 'ENOTFOUND', 'ETARGET']) {
    assert.deepEqual(classifyInstallResult({status: 0, stderr: `npm error code ${code}`}),
      {observed: 'infrastructure-error', failureKind: 'contradictory-runner-state', npmErrorCode: code});
  }
  assert.deepEqual(classifyInstallResult({status: 0, stderr: 'npm ERR! ERESOLVE unable to resolve dependency tree'}),
    {observed: 'infrastructure-error', failureKind: 'contradictory-runner-state', npmErrorCode: null});
  assert.deepEqual(classifyInstallResult({status: 0, stderr: 'npm warn ERESOLVE overriding peer dependency'}),
    {observed: 'resolves', failureKind: null, npmErrorCode: null});
});

test('successful and other-failure probes have stable machine-readable outcomes', () => {
  assert.deepEqual(classifyInstallResult({status: 0, stdout: 'added 0 packages'}),
    {observed: 'resolves', failureKind: null, npmErrorCode: null});
  assert.deepEqual(classifyInstallResult({status: 1, stderr: 'npm ERR! code ETARGET'}),
    {observed: 'install-error', failureKind: 'other-npm-error', npmErrorCode: 'ETARGET'});
});

test('a successful npm probe requires a fresh lockfile with the exact direct package pins', () => {
  const {packages} = getReleaseCases()[0];
  const name = 'a2ui-compat-lab-clean-install';
  const digest = (algorithm, bytes) => `${algorithm}-${Buffer.alloc(bytes, 1).toString('base64')}`;
  const lock = {name, version: '0.0.0', lockfileVersion: 3, packages: {
    '': {name, version: '0.0.0', dependencies: {...packages}},
    ...Object.fromEntries(Object.entries(packages).map(([pkg, version]) =>
      [`node_modules/${pkg}`, {version, resolved: `https://registry.npmjs.org/${pkg}/-/${pkg.split('/').at(-1)}-${version}.tgz`,
        integrity: digest('sha512', 64)}])),
  }};
  const classify = readLockfile => classifyInstallResult({status: 0}, {packages, readLockfile});
  const invalid = {observed: 'infrastructure-error', failureKind: 'invalid-resolution-evidence', npmErrorCode: null};
  assert.deepEqual(classify(() => { throw new Error('missing lockfile'); }), invalid);
  assert.deepEqual(classify(() => '{'), invalid);
  const rawLock = JSON.stringify(lock);
  for (const raw of [
    rawLock.replace('"lockfileVersion":3', '"lockfileVersion":1,"lockfileVersion":3'),
    rawLock.replace('"lockfileVersion":3', '"lockfileVersion":1,"lockfile\\u0056ersion":3'),
    rawLock.replace(`"@a2ui/react":"${packages['@a2ui/react']}"`,
      `"@a2ui/react":"0.0.0","@a2ui/react":"${packages['@a2ui/react']}"`),
    '\uFEFF' + rawLock,
    ...['1e400', '1e-400', '-0', '['.repeat(256) + '1' + ']'.repeat(256)]
      .map(value => rawLock.replace('{', '{"ignored":' + value + ',')),
    Buffer.concat([Buffer.from('{"ignored":"'), Buffer.from([0xff]), Buffer.from('",' + rawLock.slice(1))]),
  ]) {
    assert.deepEqual(classify(() => raw), invalid);
  }
  const control = rawLock.replace('{', '{"ignored":{"one":{"n":"1e400"},"two":{"n":5e-324}},');
  for (const raw of [control, Buffer.from(control)]) {
    assert.deepEqual(classify(() => raw), {observed: 'resolves', failureKind: null, npmErrorCode: null});
  }
  for (const mutate of [
    copy => { copy.lockfileVersion = 1; },
    copy => { copy.name = 'foreign-project'; },
    copy => { copy.packages[''].version = '1.0.0'; },
    copy => { copy.packages[''].dependencies.react = '^19.2.0'; },
    copy => { copy.packages[''].dependencies.extra = '1.0.0'; },
    copy => { delete copy.packages['node_modules/@a2ui/react']; },
    copy => { copy.packages['node_modules/@a2ui/web_core'].version = '0.15.0'; },
    copy => { copy.packages['node_modules/react'].link = true; },
    copy => { copy.packages['node_modules/react'].name = 'other-package'; },
    copy => { delete copy.packages['node_modules/react'].resolved; },
    copy => { copy.packages['node_modules/react'].resolved = 'file:../react.tgz'; },
    copy => { copy.packages['node_modules/react'].resolved = 'git+https://example.test/react.git#abc'; },
    copy => { copy.packages['node_modules/react'].resolved = 'https://'; },
    copy => { copy.packages['node_modules/react'].resolved = 'https:///example.test/react.tgz'; },
    copy => { copy.packages['node_modules/react'].resolved = 'https://user:password@example.test/react.tgz'; },
    copy => { copy.packages['node_modules/react'].resolved = ' https://example.test/react.tgz'; },
    copy => { copy.packages['node_modules/react'].resolved = 'https:\\example.test\\react.tgz'; },
    copy => { copy.packages['node_modules/react'].resolved = 'https://example.test/'; },
    copy => { copy.packages['node_modules/react'].resolved = 'https://example.test/react.tgz#abc'; },
    copy => { delete copy.packages['node_modules/react'].integrity; },
    ...[null, 42, '', 'sha512-not-a-digest', 'sha512-YQ==', digest('md5', 16),
      digest('sha512', 63), digest('sha1', 21), `${digest('sha512', 64)} invalid`,
      digest('sha512', 64).replace(/==$/, '='), digest('sha512', 64).replace(/Q==$/, 'R==')].map(integrity =>
      copy => { copy.packages['node_modules/react'].integrity = integrity; }),
  ]) {
    const copy = structuredClone(lock);
    mutate(copy);
    assert.deepEqual(classify(() => JSON.stringify(copy)), invalid);
  }
  for (const lockfileVersion of [2, 3]) {
    assert.deepEqual(classify(() => JSON.stringify({...lock, lockfileVersion})),
      {observed: 'resolves', failureKind: null, npmErrorCode: null});
  }
  const mirror = structuredClone(lock);
  mirror.packages['node_modules/react'].resolved = 'https://mirror.example.test/?package=react';
  assert.equal(classify(() => JSON.stringify(mirror)).observed, 'resolves');
  for (const integrity of [digest('sha1', 20), digest('sha256', 32), digest('sha384', 48),
    digest('sha512', 64).replace(/=+$/, ''),
    `${digest('sha1', 20)} ${digest('sha512', 64)}`]) {
    mirror.packages['node_modules/react'].integrity = integrity;
    assert.equal(classify(() => JSON.stringify(mirror)).observed, 'resolves');
  }
  assert.equal(classifyInstallResult({status: 1, stderr: 'npm error code ERESOLVE'}, {
    packages, readLockfile: () => { throw new Error('no lockfile expected'); },
  }).observed, 'ERESOLVE');
});
