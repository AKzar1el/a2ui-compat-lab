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
3. The workflow pins the Lab to the verified revision that introduced offline
   review. It checks the archive using Node's built-in modules, with no npm
   installation or registry probe. Exit 0 passes the recorded expectation
   check, exit 1 requires review, and exit 2 means invalid evidence or invocation.

By default, the workflow does not print or upload the JSON summary. It optionally
uploads only the reduced counts and fixed reason labels (including on reviewable
drift) when the Actions variable `A2UI_SHARE_RELEASE_REVIEW_METADATA` is set to
`true`. Invalid or missing evidence produces no artifact. Aggregate counts may
still be sensitive; review your sharing policy first. Raw reports, package pins,
case identifiers and diagnostic excerpts remain private.

A matching report is not evidence that every package resolves: expected
dependency conflicts can match too. Keep independent dependency/security,
renderer and installed-SDK gates. The reviewer does not authenticate archived
evidence, prove registry identity, verify package contents, or certify an upgrade.
