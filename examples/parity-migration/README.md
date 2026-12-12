# Cross-SDK parity migration CI starter

Use this copyable example to review a deliberate A2UI SDK upgrade against two
archived Python/TypeScript parity reports. It addresses [issue #3](https://github.com/AKzar1el/a2ui-compat-lab/issues/3).
The advisory gate compares recorded evidence offline, not live SDK installations.

## Try it locally (Node.js 22+, no install needed)

From the Lab repository root:

```sh
node src/cli.mjs compare-parity --before examples/parity-migration/before.json --after examples/parity-migration/after-improvement.json --migration-gate --markdown
node src/cli.mjs compare-parity --before examples/parity-migration/before.json --after examples/parity-migration/after-regression.json --migration-gate --markdown
```

The first command exits **0**: a disagreement is resolved, both SDKs now agree
with the recorded reference, and the fixture evidence is comparable. Exact
comparison still reports DRIFT. The second exits **1**: a formerly matching
control introduces a new cross-SDK disagreement and web_core moves away from
the reference. Missing or invalid evidence exits **2**, with no report.

These three public examples use fabricated SDK labels, digests and decisions
only to illustrate the gate. They are not results of a real SDK upgrade.

To produce JUnit XML for a CI test viewer:

```sh
node src/cli.mjs compare-parity --before examples/parity-migration/before.json --after examples/parity-migration/after-improvement.json --migration-gate --junit --out parity-gate.xml
```

JUnit contains one advisory testcase, not one testcase per fixture. A blocked
gate creates one failed testcase; invalid evidence creates no report. Use a
fresh output path. Raw parity reports and existing outputs are not overwritten.

## Adopt this gate in your repository

1. Preserve a parity report from the verified baseline environment before
   upgrading. In each compatible, independently verified environment, run
   `node src/cli.mjs scan --json --out <new-scan-path>` followed by
   `python scripts/python_parity.py --ts <new-scan-path> --out <new-parity-path>`.
   Keep the same nonempty fixture definitions, fixture fingerprints, reference
   implementation and semantics. Use that environment's matching pinned
   validator configuration; do not edit reports or bypass parity validation
   to make a candidate comparable. Preserve the exit verdict from generation:
   candidate baseline drift may be reviewable, but missing or invalid reports
   must not be used. The starting report must match its baseline.
2. Copy [workflow.yml](workflow.yml) into your repository as
   `.github/workflows/a2ui-parity-migration.yml`. It is a manually dispatched
   example, not an enabled Lab workflow. Replace the two fixed report paths
   with files generated or retrieved by your own trusted CI evidence steps.
   Do not commit private reports solely to satisfy the example.
3. The workflow checks out the pinned, CI-verified Lab revision and runs the
   existing comparator offline without installing dependencies. Exit 0 passes
   the advisory gate, exit 1 blocks for review, and exit 2 means invalid
   evidence/options/output. Keep independent release, dependency/security
   and renderer gates. Do not treat agreement between SDKs as correctness.

JUnit output omits fixture IDs, SDK labels, digests and file paths. Aggregate
counts and fixed blocker labels may still be sensitive. The example prints only
that reduced report and uploads it only when the repository Actions variable
`A2UI_SHARE_PARITY_MIGRATION_METADATA` is set to `true`. Review your sharing
policy first; raw reports should remain in a trusted evidence store. The
comparator does not establish signed provenance, re-run SDKs, or certify an
upgrade, renderer or production deployment.
