# SDK scan migration CI starter

Use this copyable example to gate a deliberate SDK upgrade against **two saved
scan reports**, without treating every resolved discrepancy as a CI failure.
It addresses [issue #3](https://github.com/AKzar1el/a2ui-compat-lab/issues/3).
This is an advisory comparison of recorded evidence, not release approval or
a dependency/security or renderer certification.

## Try it locally (Node.js 22+, no install needed)

From the Lab repository root, run the real comparator against the committed
public demonstration inputs:

```sh
node src/cli.mjs compare --before examples/scan-migration/before.json --after examples/scan-migration/after-improvement.json --migration-gate --markdown
node src/cli.mjs compare --before examples/scan-migration/before.json --after examples/scan-migration/after-regression.json --migration-gate --markdown
```

The first command exits **0**, even though exact comparison reports DRIFT:
one disagreement is resolved and one persists. The second exits **1** because
the candidate introduces a new discrepancy in a formerly matching control.
Invalid or missing evidence exits **2**, without producing a report. These
three JSON files contain fabricated labels, decisions and fingerprints solely
to demonstrate the gate; they are not results from an actual SDK upgrade.

## JUnit-compatible CI results

Use the same advisory gate with `--junit` instead of `--markdown` or
`--json` when your CI test-report viewer accepts JUnit XML:

```sh
node src/cli.mjs compare --before examples/scan-migration/before.json --after examples/scan-migration/after-improvement.json --migration-gate --junit --out migration-gate.xml
```

The report contains one testcase for the advisory gate, not one testcase per
fixture. A blocked gate produces one failed testcase with fixed blocker labels
and aggregate counts; a passing gate produces zero failures. Exit codes remain
0 (gate passes), 1 (blocked) and 2 (invalid evidence/options/output). Invalid
evidence does not produce a misleading test report. Use a new output path on
each run; existing evidence will not be overwritten.

The XML omits fixture IDs, implementation labels, file paths and digests.
Counts can still reveal information, so apply your own sharing policy before
publishing this artifact. Keep raw scans locally for fixture-level review.
JUnit success is not an SDK release approval or renderer/security validation.

## Adopt the gate for your own migration

1. Preserve a scan from the known baseline environment before upgrading.
   Generate a second scan from the candidate environment using the **same**
   nonempty fixture suite, fixture definitions/categories and reference
   implementation/configuration. For each environment with its verified
   dependencies installed, use `node src/cli.mjs scan --json --out <new-path>`.
   Do not edit saved reports, change baseline files or assume a version label
   proves installation provenance.
2. Copy [workflow.yml](workflow.yml) to your own
   `.github/workflows/a2ui-sdk-scan-migration.yml`. It is a manually dispatched
   example, not an enabled Lab workflow. Set the two fixed paths to reports
   produced by your trusted CI generation/retrieval step. Do not commit
   private scans just to satisfy the example.
3. The pinned Lab checkout compares the saved reports offline without
   installing dependencies. Exit 0 allows this advisory gate to pass, exit 1
   blocks the migration for review and exit 2 indicates invalid evidence,
   options or output. Keep your existing release/security and renderer checks.
   The report uses a unique runner-local path and never overwrites a previous
   scan or report.

The workflow logs privacy-reduced Markdown (aggregate counts and fixed reason
labels). Counts may still disclose information about your fixtures. Review the
sharing policy first. The Markdown artifact upload is **off by default**; enable
`A2UI_SHARE_SCAN_MIGRATION_METADATA=true` as a repository Actions variable only
if aggregate metadata may be shared. Raw JSON scans are never uploaded by the
example. The original reports are necessary for fixture-level review and should
remain in your trusted evidence store. The example uses a fixed Lab revision
verified by main CI; review any change to that revision before adoption.
