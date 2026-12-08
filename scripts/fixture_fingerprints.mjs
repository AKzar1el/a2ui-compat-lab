// Read the exact fixture JSON consumed by the Python parity runner.
import {readFileSync} from 'node:fs';
import {fixtureFingerprint} from '../src/fixture-fingerprint.mjs';

const cases = JSON.parse(readFileSync(0, 'utf8'));
const fingerprints = Object.fromEntries(cases.map(([id, schema, value]) =>
  [id, fixtureFingerprint(schema, value)]));
process.stdout.write(JSON.stringify(fingerprints));
