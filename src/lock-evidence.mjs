// Validate direct lockfile metadata without resolving or fetching any package.
export function hasNetworkResolution(value) {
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

export function hasIntegrityMetadata(value) {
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
