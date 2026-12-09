import {existsSync, readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

export function installedPackageVersion(entrypoint, name) {
  // Resolve the code actually loaded, not a possibly unrelated root manifest.
  let dir = dirname(fileURLToPath(import.meta.resolve(entrypoint)));
  for (let i = 0; i < 12; i++) {
    const path = join(dir, 'package.json');
    if (existsSync(path)) {
      const manifest = JSON.parse(readFileSync(path, 'utf8'));
      if (manifest.name === name && typeof manifest.version === 'string')
        return manifest.version;
    }
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error('Cannot identify the installed ' + name + ' version');
}

export function installedWebCoreLabel() {
  try {
    const version = installedPackageVersion('@a2ui/web_core/v0_9', '@a2ui/web_core');
    if (!/^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(version) ||
        version !== version.trim()) throw new Error('Invalid version');
    return '@a2ui/web_core@' + version;
  } catch {
    throw new Error('Cannot identify the installed @a2ui/web_core version');
  }
}

// A report's implementation field is producer-controlled metadata, not an attestation.
// Keep known published core-SDK labels useful without copying arbitrary captured text
// or terminal control sequences into public review artifacts and CI output.
const PUBLISHED_CORE_LABEL = /^@a2ui\/web_core@(?:0|[1-9][0-9]{0,2})\.(?:0|[1-9][0-9]{0,2})\.(?:0|[1-9][0-9]{0,2})(?: MessageProcessor)?$/;

export function safeImplementationLabel(value) {
  return typeof value === 'string' && value.length <= 80 && PUBLISHED_CORE_LABEL.test(value)
    ? value : 'unverified implementation';
}
