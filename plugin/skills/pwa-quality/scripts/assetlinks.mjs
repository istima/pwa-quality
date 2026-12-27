// Offline comparison of a saved public statement. Never fetch includes or handle keys.
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

export function matchStatement(entries, packageName, certificate) {
  if (!Array.isArray(entries)) throw new Error('Expected an assetlinks.json array');
  if (typeof packageName !== 'string' || !/^[A-Za-z]\w*(\.[A-Za-z]\w*)+$/.test(packageName)) {
    throw new Error('Expected Android application ID');
  }
  if (typeof certificate !== 'string' || !/^(?:[A-Fa-f0-9]{2}:){31}[A-Fa-f0-9]{2}$/.test(certificate)) {
    throw new Error('Expected public SHA-256 signing certificate fingerprint with colons');
  }
  const match = entries.some(entry => {
    const target = entry?.target;
    return Array.isArray(entry?.relation) &&
      entry.relation.includes('delegate_permission/common.handle_all_urls') &&
      target?.namespace === 'android_app' && target.package_name === packageName &&
      Array.isArray(target.sha256_cert_fingerprints) &&
      target.sha256_cert_fingerprints.includes(certificate.toUpperCase());
  });
  const includes = entries.some(entry => entry && Object.hasOwn(entry, 'include'));
  return {
    status: match ? 'match' : includes ? 'inconclusive' : 'no-match',
    includesSkipped: includes,
    scope: 'Local file only. Verify the HTTPS response, each origin and a store-signed build on device.'
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 5) throw new Error('Usage: node assetlinks.mjs file.json package.name SHA256');
    const result = matchStatement(JSON.parse(readFileSync(process.argv[2], 'utf8')), ...process.argv.slice(3));
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.status === 'match' ? 0 : result.status === 'inconclusive' ? 3 : 1;
  } catch (error) {
    console.error(error instanceof SyntaxError ? 'Invalid JSON' : error.message);
    process.exitCode = 2;
  }
}
