import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const recipe = () => read('../examples/v1-binding-migration/workflow-pair.yml');

test('paired v1 starter uses the pinned dependency-free coverage gate', () => {
  const workflow = recipe();
  assert.match(workflow, /^          ref: e4a46f30da07d68ac3dc90c526f9ba94c642a002$/m);
  assert.match(workflow, /^          BEFORE_CAPTURE: ci\/a2ui-v1-before\.jsonl$/m);
  assert.match(workflow, /^          AFTER_CAPTURE: ci\/a2ui-v1-after\.jsonl$/m);
  assert.match(workflow, /node a2ui-lab\/src\/v1-binding-migration-compare\.mjs \\\n\s+--before "\$BEFORE_CAPTURE" --after "\$AFTER_CAPTURE" \\\n\s+--strict --markdown --out "\$report" \|\| status=\$\?/);
  assert.doesNotMatch(workflow, /\bnpm\b|\bnpx\b|continue-on-error|security-audit/);
  assert.match(workflow, /^  contents: read$/m);
  assert.equal((workflow.match(/persist-credentials: false/g) ?? []).length, 2);
});

test('paired v1 starter shares only a completed nonempty reduced report by explicit opt-in', () => {
  const workflow = recipe();
  assert.match(workflow, /report_dir="\$\(mktemp -d "\$RUNNER_TEMP\/a2ui-v1-pair\.XXXXXX"\)"/);
  assert.match(workflow, /if \[\[ "\$status" == 0 \|\| "\$status" == 1 \]\]; then\n\s+\[\[ -s "\$report" \]\] \|\| exit 2\n\s+printf 'report=%s\\n' "\$report" >> "\$GITHUB_OUTPUT"\n\s+fi\n\s+exit "\$status"/);
  assert.match(workflow, /always\(\) && vars\.A2UI_SHARE_V1_PAIR_METADATA == 'true' && steps\.compare\.outputs\.report != ''/);
  assert.match(workflow, /^          path: \$\{\{ steps\.compare\.outputs\.report \}\}$/m);
  assert.match(workflow, /^          retention-days: 1$/m);
  const guide = read('../examples/v1-binding-migration/README.md');
  assert.match(guide, /\[paired consumer workflow\]\(workflow-pair\.yml\)/);
  assert.match(guide, /A2UI_SHARE_V1_PAIR_METADATA=true/);
});
