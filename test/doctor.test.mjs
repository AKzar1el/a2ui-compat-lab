import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {inspectInstallation} from '../src/doctor.mjs';

const validLockEvidence = {
  resolved: 'https://registry.npmjs.org/example/-/example-1.0.0.tgz',
  integrity: 'sha512-' + Buffer.alloc(64, 42).toString('base64'),
};

function fixture({nodeVersion = '22.22.2', nodeEngine = '>=22', expected = '0.15.0', installed = expected, locked = expected,
  lockRootPin = expected, lockRootVersion = '0.1.0', malformedLock = false,
  lockName = 'a2ui-compat-lab', lockRootName = 'a2ui-compat-lab', lockVersion = '0.1.0', lockfileVersion = 3,
  dependencyName = '@a2ui/web_core', installedName = dependencyName, absentInstall = false, omitDependencies = [],
  lockEntryFields = {}, mutateLockRoot = () => {}, readPaths = []} = {}) {
  const files = new Map([
    ['package.json', {name: 'a2ui-compat-lab', version: '0.1.0', engines: {node: nodeEngine}, dependencies: {[dependencyName]: expected}}],
    ['package-lock.json', {name: lockName, version: lockVersion, lockfileVersion,
      packages: {'': {name: lockRootName, version: lockRootVersion, dependencies: {[dependencyName]: lockRootPin}},
      ['node_modules/' + dependencyName]: {version: locked, ...validLockEvidence, ...lockEntryFields}}}],
    ['node_modules/' + dependencyName + '/package.json', {name: installedName, version: installed}],
  ]);
  // Keep the normal fixture a complete, internally consistent A2UI Lab install.
  files.get('package.json').dependencies.ajv = '8.20.0';
  files.get('package-lock.json').packages[''].dependencies.ajv = '8.20.0';
  files.get('package-lock.json').packages['node_modules/ajv'] = {version: '8.20.0', ...validLockEvidence};
  files.set('node_modules/ajv/package.json', {name: 'ajv', version: '8.20.0'});
  for (const missing of omitDependencies) {
    delete files.get('package.json').dependencies[missing];
    delete files.get('package-lock.json').packages[''].dependencies[missing];
    delete files.get('package-lock.json').packages['node_modules/' + missing];
    files.delete('node_modules/' + missing + '/package.json');
  }
  if (absentInstall) files.delete('node_modules/' + dependencyName + '/package.json');
  mutateLockRoot(files.get('package-lock.json').packages['']);
  return inspectInstallation({root: '/virtual', nodeVersion, loadJson(path) {
    const key = path.replaceAll('\\', '/').replace(/^\/virtual\//, '');
    readPaths.push(key);
    if (malformedLock && key === 'package-lock.json') return {data: null, error: 'invalid-json'};
    const data = files.get(key);
    return data ? {data, error: null} : {data: null, error: 'missing'};
  }});
}

test('doctor validates exact installed, locked and manifest versions without network access', () => {
  const report = fixture();
  assert.equal(report.ok, true);
  assert.equal(report.node.ok, true);
  assert.equal(report.packages[0].name, '@a2ui/web_core');
  assert.deepEqual(report.packages[0].issues, []);
});

test('doctor rejects missing core SDK or Ajv even with consistent manifest and lock', () => {
  for (const missing of [
    ['@a2ui/web_core'], ['ajv'], ['@a2ui/web_core', 'ajv'],
  ]) {
    const report = fixture({omitDependencies: missing});
    assert.equal(report.node.ok, true);
    assert.equal(report.lockfile.ok, true);
    assert.equal(report.ok, false, 'missing: ' + missing.join(', '));
    for (const name of missing) {
      const entry = report.packages.find(item => item.name === name);
      assert.deepEqual(entry, {
        name, expected: null, locked: null, installed: null, ok: false,
        issues: ['missing-required-dependency'],
      });
    }
  }
});

test('doctor respects three-part Node engine minimums including patch floors', () => {
  for (const [nodeEngine, nodeVersion, expected] of [
    ['>=22.12.0', '22.22.2', true],
    ['>=22.12.1', '22.12.0', false],
    ['>=22.12.1', '22.12.1', true],
    ['>=22.12.0', '22.11.99', false],
    ['>=23.0.0', '22.22.2', false],
  ]) {
    assert.equal(fixture({nodeEngine, nodeVersion}).node.ok, expected,
      `${nodeVersion} should ${expected ? '' : 'not '}satisfy ${nodeEngine}`);
  }
});

test('doctor rejects noncanonical or unsafe numeric Node engine versions', () => {
  for (const [nodeEngine, nodeVersion] of [
    ['>=022', '22.22.2'],
    ['>=22.01', '22.22.2'],
    ['>=22.0.01', '22.22.2'],
    ['>=9007199254740992', '9007199254740992.0.0'],
    ['>=22', '9007199254740992.0.0'],
    ['>=22', '22.9007199254740992.0'],
    ['>=22', '22.0.9007199254740992'],
  ]) {
    const report = fixture({nodeEngine, nodeVersion});
    assert.equal(report.node.ok, false, `${nodeVersion} / ${nodeEngine}`);
    assert.equal(report.ok, false);
  }
  for (const nodeEngine of ['>=22', '>=22.0', '>=22.0.0', ' >=22.12.0 ']) {
    assert.equal(fixture({nodeEngine}).ok, true, nodeEngine);
  }
});

test('doctor requires a stable, complete Node runtime version', () => {
  for (const [nodeVersion, expected] of [
    ['22.0.0', true],
    ['22.0.0+custom.1', true],
    ['22.0.0-rc.1', false],
    ['23.0.0-nightly20261206', false],
    ['22.22.2garbage', false],
    ['022.22.2', false],
    ['22.22.2+', false],
    ['22.22.2\n', false],
  ]) {
    const report = fixture({nodeVersion});
    assert.equal(report.node.ok, expected, nodeVersion);
    assert.equal(report.ok, expected, nodeVersion);
  }
});

test('doctor fails closed when the locally installed SDK is absent', () => {
  const report = fixture({absentInstall: true});
  assert.equal(report.ok, false);
  assert.deepEqual(report.packages[0].issues, ['install-missing']);
});

test('doctor reports non-file metadata paths without leaking absolute paths', () => {
  const root = mkdtempSync(join(tmpdir(), 'a2ui-doctor-metadata-'));
  try {
    const dependencies = {'@a2ui/web_core': '0.15.0', ajv: '8.20.0'};
    const project = {name: 'a2ui-compat-lab', version: '0.1.0', dependencies};
    const writeJson = (path, data) => writeFileSync(join(root, path), JSON.stringify(data));
    mkdirSync(join(root, 'package.json'));
    assert.throws(() => inspectInstallation({root}), {message: 'Project manifest is invalid-path'});
    rmdirSync(join(root, 'package.json'));
    writeJson('package.json', {...project, engines: {node: '>=22'}});
    mkdirSync(join(root, 'package-lock.json'));
    const invalidLock = inspectInstallation({root});
    assert.equal(invalidLock.ok, false);
    assert.deepEqual(invalidLock.lockfile.issues, ['invalid-path']);
    rmdirSync(join(root, 'package-lock.json'));
    writeJson('package-lock.json', {...project, lockfileVersion: 3, packages: {
      '': project,
      'node_modules/@a2ui/web_core': {version: dependencies['@a2ui/web_core'], ...validLockEvidence},
      'node_modules/ajv': {version: dependencies.ajv, ...validLockEvidence},
    }});
    mkdirSync(join(root, 'node_modules', '@a2ui', 'web_core', 'package.json'), {recursive: true});
    mkdirSync(join(root, 'node_modules', 'ajv'), {recursive: true});
    writeJson('node_modules/ajv/package.json', {name: 'ajv', version: dependencies.ajv});
    const invalidInstall = inspectInstallation({root});
    assert.equal(invalidInstall.ok, false);
    assert.equal(invalidInstall.lockfile.ok, true);
    assert.deepEqual(invalidInstall.packages[0].issues, ['install-invalid-path']);
    assert.equal(invalidInstall.packages[1].ok, true);
    assert.equal(JSON.stringify(invalidInstall).includes(root), false);
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});

test('doctor rejects an installed package with a matching version but wrong or missing identity', () => {
  for (const installedName of ['unrelated-sdk', null, '']) {
    const report = fixture({installedName});
    assert.equal(report.ok, false);
    assert.equal(report.packages[0].installed, '0.15.0');
    assert.deepEqual(report.packages[0].issues, ['install-name-mismatch']);
  }
});

test('doctor rejects lossy JSON evidence at every on-disk metadata boundary', () => {
  const root = mkdtempSync(join(tmpdir(), 'a2ui-doctor-json-'));
  try {
    const dependencies = {'@a2ui/web_core': '0.15.0', ajv: '8.20.0'};
    const project = {name: 'a2ui-compat-lab', version: '0.1.0', engines: {node: '>=22'}, dependencies};
    const files = {
      'package.json': project,
      'package-lock.json': {...project, lockfileVersion: 3, packages: {
        '': project,
        'node_modules/@a2ui/web_core': {version: dependencies['@a2ui/web_core'], ...validLockEvidence},
        'node_modules/ajv': {version: dependencies.ajv, ...validLockEvidence},
      }},
      'node_modules/@a2ui/web_core/package.json': {name: '@a2ui/web_core', version: dependencies['@a2ui/web_core']},
      'node_modules/ajv/package.json': {name: 'ajv', version: dependencies.ajv},
    };
    mkdirSync(join(root, 'node_modules', '@a2ui', 'web_core'), {recursive: true});
    mkdirSync(join(root, 'node_modules', 'ajv'), {recursive: true});
    const write = (path, contents) => writeFileSync(join(root, path), contents);
    for (const [path, data] of Object.entries(files)) write(path, JSON.stringify(data));
    const inspect = () => inspectInstallation({root, nodeVersion: '22.22.2'});
    assert.equal(inspect().ok, true);

    for (const [path, data] of Object.entries(files)) {
      const original = JSON.stringify(data);
      const variants = [
        '{"version":"99.0.0",' + original.slice(1),
        '{"\\u0076ersion":"99.0.0",' + original.slice(1),
        '{"extra":1e400,' + original.slice(1),
        '{"extra":1e-400,' + original.slice(1),
        '{"extra":-0,' + original.slice(1),
        '{"extra":' + '['.repeat(256) + '0' + ']'.repeat(256) + ',' + original.slice(1),
        Buffer.concat([Buffer.from('{"extra":"'), Buffer.from([0xff]), Buffer.from('",' + original.slice(1))]),
        '\ufeff' + original,
      ];
      for (const [index, raw] of variants.entries()) {
        write(path, raw);
        const label = `${path} variant ${index}`;
        if (path === 'package.json') {
          assert.throws(inspect, {message: 'Project manifest is invalid-json'}, label);
        } else {
          const report = inspect();
          assert.equal(report.ok, false, label);
          if (path === 'package-lock.json') assert.deepEqual(report.lockfile.issues, ['invalid-json'], label);
          else assert.deepEqual(report.packages.find(pkg => path === 'node_modules/' + pkg.name + '/package.json').issues,
            ['install-invalid-json'], label);
          assert.equal(JSON.stringify(report).includes(root), false);
        }
      }
      write(path, original);
    }
    // Repeated names in separate object scopes and numeric-looking strings are valid.
    write('package.json', JSON.stringify({...project, extra: [{key: '1e400'}, {key: 5e-324}]}));
    assert.equal(inspect().ok, true);
  } finally {
    rmSync(root, {recursive: true, force: true});
  }
});

test('doctor detects a mismatched lockfile and an installed-package version', () => {
  const report = fixture({locked: '0.14.0', installed: '0.14.0', lockRootPin: '0.14.0'});
  assert.equal(report.ok, false);
  assert.deepEqual(report.packages[0].issues, [
    'lock-version-mismatch', 'lock-direct-pin-mismatch', 'install-version-mismatch',
  ]);
});

test('doctor rejects linked or misidentified direct lockfile entries with matching versions', () => {
  for (const [lockEntryFields, issue] of [
    [{name: 'different-sdk'}, 'lock-name-mismatch'],
    [{name: null}, 'lock-name-mismatch'],
    [{link: true}, 'lock-link-not-allowed'],
    [{link: 'false'}, 'lock-link-not-allowed'],
  ]) {
    const report = fixture({lockEntryFields});
    assert.equal(report.ok, false, JSON.stringify(lockEntryFields));
    assert.deepEqual(report.packages[0].issues, [issue]);
  }
  for (const lockEntryFields of [{}, {name: '@a2ui/web_core'}, {link: false}]) {
    assert.equal(fixture({lockEntryFields}).ok, true);
  }
});

test('doctor requires direct lockfile network resolution and integrity metadata', () => {
  for (const [lockEntryFields, issue] of [
    [{resolved: undefined}, 'lock-invalid-resolution'],
    [{resolved: 'file:../local-sdk.tgz'}, 'lock-invalid-resolution'],
    [{resolved: 'git+https://example.com/sdk.git'}, 'lock-invalid-resolution'],
    [{resolved: 'https://user:password@example.com/sdk.tgz'}, 'lock-invalid-resolution'],
    [{resolved: 'https://example.com/sdk.tgz#fragment'}, 'lock-invalid-resolution'],
    [{integrity: undefined}, 'lock-invalid-integrity'],
    [{integrity: 'sha512-invalid'}, 'lock-invalid-integrity'],
    [{integrity: 'md5-' + Buffer.alloc(16).toString('base64')}, 'lock-invalid-integrity'],
  ]) {
    const report = fixture({lockEntryFields});
    assert.equal(report.ok, false, JSON.stringify(lockEntryFields));
    assert.deepEqual(report.packages[0].issues, [issue]);
  }
  assert.equal(fixture({lockEntryFields: {
    resolved: 'https://mirror.example.com/sdk.tgz',
    integrity: 'sha1-' + Buffer.alloc(20, 42).toString('base64'),
  }}).ok, true);
});

test('doctor requires canonical exact dependency pins even when all metadata agrees', () => {
  for (const expected of [
    '00.15.0', '0.015.0', '0.15.00', '0.15.0-..', '0.15.0-rc..1',
    '0.15.0-rc.01', '0.15.0-01', '0.15.0-', '0.15.0+bad..metadata',
    '9007199254740992.0.0', '0.9007199254740992.0', '0.15.9007199254740992',
    '9007199254740993.0.0-rc.1',
    '0.15.0\n', '^0.15.0', 'latest',
  ]) {
    const report = fixture({expected});
    assert.equal(report.ok, false, JSON.stringify(expected));
    assert.deepEqual(report.packages[0].issues, ['not-exactly-pinned']);
  }
  for (const expected of [
    '0.15.0', '0.15.0-rc.1', '0.15.0-01a', '0.15.0+build.01',
    '9007199254740991.0.0', '0.9007199254740991.0', '0.15.9007199254740991',
  ]) {
    assert.equal(fixture({expected}).ok, true, expected);
  }
});

test('doctor rejects unsupported Node runtime and malformed lockfile', () => {
  const report = fixture({nodeVersion: '20.11.1', malformedLock: true});
  assert.equal(report.ok, false);
  assert.equal(report.node.ok, false);
  assert.deepEqual(report.lockfile.issues, ['invalid-json']);
});

test('doctor rejects unsafe package path segments before reading install metadata', () => {
  for (const dependencyName of [
    '../../outside', '.', '@scope/.', '@scope/..', 'package.', '@scope./package',
    'NUL', 'aux.json', '@scope/COM1', '@scope/lpt9.bin', 'package\n',
  ]) {
    const readPaths = [];
    const report = fixture({dependencyName, readPaths});
    assert.equal(report.ok, false);
    assert.ok(report.packages[0].issues.includes('invalid-package-name'), JSON.stringify(dependencyName));
    assert.deepEqual(readPaths, ['package.json', 'package-lock.json', 'node_modules/ajv/package.json'],
      JSON.stringify(dependencyName));
  }
  for (const dependencyName of ['package-name', '@scope/package.name', 'console-utils', 'auxiliary']) {
    const readPaths = [];
    const report = fixture({dependencyName, readPaths});
    assert.deepEqual(report.packages[0].issues, [], dependencyName);
    assert.ok(readPaths.includes('node_modules/' + dependencyName + '/package.json'));
  }
});

test('doctor catches lockfile project-version drift independently of installed SDK', () => {
  const report = fixture({lockRootVersion: '0.0.1'});
  assert.equal(report.ok, false);
  assert.deepEqual(report.lockfile.issues, ['project-version-mismatch']);
});

test('doctor verifies the complete direct lockfile dependency declaration set', () => {
  const extra = fixture({mutateLockRoot(root) {
    root.dependencies['retired-package'] = '1.0.0';
  }});
  assert.equal(extra.packages.every(item => item.ok), true);
  assert.equal(extra.ok, false);
  assert.deepEqual(extra.lockfile.issues, ['lock-direct-dependency-set-mismatch']);

  const missing = fixture({mutateLockRoot(root) { delete root.dependencies.ajv; }});
  assert.equal(missing.ok, false);
  assert.deepEqual(missing.lockfile.issues, ['lock-direct-dependency-set-mismatch']);
  assert.ok(missing.packages.find(item => item.name === 'ajv').issues.includes('lock-direct-pin-mismatch'));

  for (const dependencies of [null, [], 'invalid', undefined]) {
    const report = fixture({mutateLockRoot(root) { root.dependencies = dependencies; }});
    assert.equal(report.ok, false);
    assert.deepEqual(report.lockfile.issues, ['invalid-lock-dependencies']);
  }
  assert.equal(fixture({mutateLockRoot(root) {
    root.dependencies = {ajv: '8.20.0', '@a2ui/web_core': '0.15.0'};
  }}).ok, true);
});

test('doctor verifies both lockfile project identities and the supported lockfile format', () => {
  for (const [options, issue] of [
    [{lockName: 'foreign-project'}, 'project-name-mismatch'],
    [{lockRootName: 'foreign-project'}, 'project-name-mismatch'],
    [{lockName: null}, 'project-name-mismatch'],
    [{lockRootName: null}, 'project-name-mismatch'],
    [{lockVersion: '0.0.1'}, 'project-version-mismatch'],
    [{lockVersion: null}, 'project-version-mismatch'],
    [{lockfileVersion: 1}, 'unsupported-lockfile-version'],
    [{lockfileVersion: 4}, 'unsupported-lockfile-version'],
    [{lockfileVersion: '3'}, 'unsupported-lockfile-version'],
    [{lockfileVersion: null}, 'unsupported-lockfile-version'],
  ]) {
    const report = fixture(options);
    assert.equal(report.packages.every(item => item.ok), true, JSON.stringify(options));
    assert.equal(report.ok, false, JSON.stringify(options));
    assert.deepEqual(report.lockfile.issues, [issue]);
  }
  for (const lockfileVersion of [2, 3]) {
    assert.equal(fixture({lockfileVersion}).ok, true);
  }
});
