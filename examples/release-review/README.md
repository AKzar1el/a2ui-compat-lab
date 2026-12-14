# Archived package-resolution review CI starter

Use this copyable example to review a saved A2UI published-package resolution
report without contacting npm. It addresses [issue #1](https://github.com/AKzar1el/a2ui-compat-lab/issues/1).
The reviewer checks recorded expectations and outcomes; it does not perform an
installation or compare two independently authenticated reports.

## Try it locally (Node.js 22+, no install needed)

From the Lab repository root:

```sh
node src/release-review.mjs --input examples/release-review/matching.json --strict
node src/release-review.mjs --input examples/release-review/mixed.json --strict
```

These public samples use fabricated package versions and observations to illustrate
the gate. They are **not** actual npm probe results.

| Sample | Matched | Improved | Regressed | Inconclusive | Strict exit |
| --- | ---: | ---: | ---: | ---: | ---: |
| matching.json | 4 | 0 | 0 | 0 | 0 |
| mixed.json | 1 | 1 | 1 | 1 | 1 |

An improvement (a formerly expected dependency conflict now resolves) still
requires baseline review. A new conflict in an expected-resolving pair requires
dependency investigation. A network failure is inconclusive, not a conflict;
retry the bounded probe only when registry access is available. Missing or
invalid evidence exits 2 and produces no JSON summary. Do not retry merely to
obtain a passing verdict.

Definitive saved observations with runner metadata must agree with the recorded
exit code, signal, runner error and npm error code. Contradictory or incomplete
runner metadata exits 2 without a report; a legacy classification-only archive
with no runner fields remains readable and is not independently authenticated.

## Locate a reviewable row in your private archive

For a report with multiple package pairs, opt into a row-level review:

```sh
node src/release-review.mjs --input examples/release-review/mixed.json --strict --review-rows
```

The optional `reviewRows` array contains only nonmatching rows, in original
input order. The 1-based `row` number locates the entry in the private
archive's `rows` array. The mixed sample identifies rows 2 (improvement),
3 (regression) and 4 (inconclusive); a fully matching report returns an empty
array. Each entry supplies a fixed `outcome`, `reason` and `action`.
For example, review a newly resolving pair before updating its baseline,
investigate peer constraints for a new conflict, and check registry access
before retrying an inconclusive network failure.

The action labels are derived from validated classifications, never copied
from archived diagnostic text or suggested commands. No package names, pins,
IDs, or raw diagnostics are added. Keep this optional report private:
row positions and reason labels may still reveal sensitive information.
The default aggregate JSON and strict/advisory exit codes remain unchanged.
The copied CI workflow can independently opt into row detail as described below.

## Adopt this gate in your repository

1. Produce a complete report in a trusted environment using the Lab's
   `node src/cli.mjs releases --strict --json --out <new-report-path>`.
   This separate, network-dependent command is opt-in. Preserve its verdict
   and report bytes even on observed drift; do not use missing or invalid
   evidence or edit recorded expectations to make the gate pass.
2. Copy [workflow.yml](workflow.yml) into your repository as
   `.github/workflows/a2ui-release-review.yml`. It is a manually dispatched
   example, not an enabled Lab workflow. Replace the fixed input path with
   an archived report from your trusted evidence step. Do not commit a private
   report solely to satisfy the example.
3. The workflow pins the Lab to the verified revision that introduced row-level
   offline review. It checks the archive using Node's built-in modules, with no npm
   installation or registry probe. Exit 0 passes the recorded expectation
   check, exit 1 requires review, and exit 2 means invalid evidence or invocation.

By default, the workflow produces aggregate JSON without printing or uploading
it. Set the Actions variable `A2UI_INCLUDE_RELEASE_REVIEW_ROWS` to `true` to
include the optional nonmatching row positions and fixed action labels. This
does not enable sharing. Separately set `A2UI_SHARE_RELEASE_REVIEW_METADATA` to
`true` to upload the selected reduced report, including on reviewable drift.
Leave both variables unset for the default behavior. Invalid or missing evidence
produces no artifact. Both aggregate counts and row positions may be sensitive;
review your sharing policy before enabling either option. Raw reports, package
pins, case identifiers and diagnostic excerpts remain private.

A matching report is not evidence that every package resolves: expected
dependency conflicts can match too. Keep independent dependency/security,
renderer and installed-SDK gates. The reviewer does not authenticate archived
evidence, prove registry identity, verify package contents, or certify an upgrade.
