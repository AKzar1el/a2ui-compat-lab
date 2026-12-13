import assert from 'node:assert/strict';

// Keep the immutable consumer checkout contract shared by offline and Chromium tests.
export function assertConsumerCiPin(workflow) {
  assert.match(workflow, /^[ \t]+ref: b812c18f2c7bae6058343baab15a56cd941649e0[ \t]*\r?$/m,
    'Consumer checkout must pin the verified one-pass Chromium runtime and consumer metadata preflight');
}
