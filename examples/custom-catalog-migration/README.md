# Trusted catalog migration CI starter

Gate a saved v0.9 capture against two developer-owned catalog registrations
on one pinned, published core SDK. This starter is a synthetic,
headless registration check, not a renderer, schema or cross-SDK certification.

## Reproduce the gate locally

From the Lab root with Node.js 22, review [the security policy](../../SECURITY.md)
and your own dependency controls before installing:

```sh
node scripts/security-audit.mjs --strict
npm ci --ignore-scripts --no-audit --no-fund
node examples/custom-catalog-migration/demo.mjs --capture examples/custom-catalog-migration/capture.jsonl --junit
node examples/custom-catalog-migration/demo.mjs --capture examples/custom-catalog-migration/capture.jsonl --simulate-missing-registration --junit
```

The public, synthetic [capture.jsonl](capture.jsonl) is the same four-frame
capture as the demo's built-in example. The first command comparing captures
exits 0 (one passing JUnit case). The second intentionally exits 1 (one failed
case, three introduced rejections, first changed frame 0). An unreadable or
malformed capture, invalid argument or execution error exits 2 and emits no
report. Equal rejections also fail; safe continuation is not a clean match.

The audit is registry-dependent and must succeed before running the example.
The replay itself requires no network after pinned installation.

## Copy the manual CI recipe

1. Copy the synthetic fixture to `ci/a2ui-catalog.jsonl` in your repository.
2. Copy [workflow.yml](workflow.yml) to
   `.github/workflows/a2ui-trusted-catalog.yml`. It is not enabled in the Lab.
3. Run the manually dispatched workflow on a trusted branch. It checks out
   the exact Lab revision verified at the time of this example, runs the
   Lab's real strict two-lockfile dependency audit, installs the pinned SDK,
   then gates the saved fixture using the existing JUnit command.

To adapt this to a real application, maintain a reviewed copy of the demo's
trusted before/candidate catalog factory in your own source. Adapt the
checkout/setup and invocation to use that reviewed code with its pinned SDK;
replace the capture path with output of your trusted capture-generation
step. The unchanged example only recognizes its fixed custom catalog and
the basic catalog. It does not import catalog definitions or code from
captures. Do not treat a failure to register your application catalog as
proof of an SDK regression.

The workflow preserves exit 0/1/2. Only a nonempty report from a completed
exit-0 or exit-1 comparison is eligible for upload; invalid input, execution
or audit failure does not qualify an artifact. Default behavior is no
upload. Explicitly enable the Actions variable
`A2UI_SHARE_CATALOG_METADATA=true` only after review. The one-day artifact
contains only reduced JUnit metadata, not the capture. Artifact upload
does not override a failed gate. JUnit ingestion is a separate CI feature.

**Security and privacy:** structural counts can still reveal workflows.
Keep real captures and trusted executable catalog code private as appropriate.
The pinned Zod 3 advisory is not remediated by a green result. The strict
audit retains the existing exception cutoff, and refuses an expired or
unexpected finding. Reassess the current security policy and pinned versions
before adopting or updating; do not extend the exception, skip the audit,
or accept arbitrary untrusted catalogs. No paid API or inference service
is needed; ordinary GitHub Actions minute limits apply.

See [trusted custom catalog replay](../../docs/CUSTOM_CATALOG_REPLAY.md) for
limits and the separate browser harness when actual rendering matters.
