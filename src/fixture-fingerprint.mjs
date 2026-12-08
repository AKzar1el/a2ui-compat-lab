import {createHash} from 'node:crypto';

export function fixtureFingerprint(schema, value) {
  // Hash the JSON inputs before validation; preserve property and array order.
  return createHash('sha256').update(JSON.stringify([schema, value]), 'utf8').digest('hex');
}
