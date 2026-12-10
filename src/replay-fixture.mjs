import {readFileSync} from 'node:fs';
import {assertUniqueJsonMembers} from './json-member-evidence.mjs';

// Validate the original fixture bytes before normalizing them into replay JSONL.
export function readReplayFixture(path) {
  try {
    const contents = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(readFileSync(path));
    const value = JSON.parse(contents);
    assertUniqueJsonMembers(contents, 'Bundled replay fixture JSON');
    if (!Array.isArray(value) || value.length === 0) throw new Error();
    return value;
  } catch {
    throw new Error('Invalid bundled replay fixture JSON; input contents omitted');
  }
}
