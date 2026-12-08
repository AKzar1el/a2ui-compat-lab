import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';

export function fixtureFingerprint(schema, value) {
  // Hash the JSON inputs before validation; preserve property and array order.
  const inputs = [schema, value];
  let serialized;
  try {
    serialized = JSON.stringify(inputs);
    if (!isDeepStrictEqual(inputs, JSON.parse(serialized))) throw new Error();
  } catch {
    // JSON.stringify otherwise silently drops or coerces some JavaScript values.
    throw new TypeError('Fixture inputs must round-trip through lossless JSON');
  }
  return createHash('sha256').update(serialized, 'utf8').digest('hex');
}
