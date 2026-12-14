# Published browser-condition imports without a DOM

A real React Native A2UI consumer reported that `@a2ui/web_core@0.15.0`
exposes basic v1 catalogs through Lit custom-element imports. With the
`browser` resolver condition but **no global `HTMLElement`**, these entrypoints
throw on import. See [upstream issue #4238](https://github.com/a2ui-project/a2ui/issues/4238)
and [unmerged fix PR #4239](https://github.com/a2ui-project/a2ui/pull/4239),
which proposes a Lit-free `catalogs/basic/v1/api` export. This new export
is **not present** in published web_core 0.15.0.

This Lab probes **the installed, published package**, not an upstream source
checkout. Run from a clean Lab installation (`npm ci`):

```sh
node src/domless-browser-import-preflight.mjs
node src/domless-browser-import-preflight.mjs --strict
```

The first command reports fixed-field JSON and exits zero for the documented
DOM requirement. `--strict` exits 1 unless both the processing control and
proposed Lit-free v1 API export usable contracts; legacy Lit catalogs may
continue to need a DOM without blocking readiness for the separate API.
Unexpected import, runner, or timeout failures exit 2. Each import runs in a
separate bounded Node subprocess with `--conditions=browser`, an empty DOM and
no network requests by the Lab itself. Only four fixed SDK entrypoints are
permitted: `processing` as an importable control, the proposed Lit-free
`catalogs/basic/v1/api`, and the legacy `catalogs/basic/v1` and `v1_0`.
The report distinguishes `not-exported` from `dom-required`. Importing
`processing` is not sufficient: its export must include a `MessageProcessor`
constructor with `processMessages` and `getSurface` methods. An import-only
stub reports `incomplete-api`, not usable processing. The proposed
Lit-free API is `loaded` only when its module import also exposes the proposed
v1 component, function and theme contract (`ButtonApi`, `TextApi`,
`BASIC_COMPONENTS` with at least 18 items, nonempty `BASIC_FUNCTIONS`,
`BASIC_FUNCTION_APIS`, `createBasicCatalogFunctions` and
`BasicCatalogThemeSchema`; the Button API must be listed in `BASIC_COMPONENTS`).
An importable but
incomplete API reports `incomplete-api`; `--strict` fails until the processing
control and complete API load. `preferredEntrypoint` is advertised only on a
successfully loaded API;
legacy Lit exports need not become DOM-free for this result to improve. The
preferred entrypoint is omitted unless both usable contracts load. No private
app files, source paths, stacks or values enter reports.

This is a **developer portability preflight**, not an A2UI conformance
certificate, React Native/Metro/Hermes execution, exploit proof or direct
runtime fix. The known published 0.15.0 failure is an **observed compatibility
gap**, not a newly discovered upstream bug. Recheck official SDK releases
and rerun this test before changing any baseline or claiming the gap is fixed.

## Probe a developer-owned consumer installation

By default, the command tests the Lab's own pinned `@a2ui/web_core` install.
To check **your application's separate installed SDK** without changing the
Lab's dependency pins, opt in with an explicit application root:

```sh
node src/domless-browser-import-preflight.mjs --project-root /path/to/your/app
node src/domless-browser-import-preflight.mjs --project-root /path/to/your/app --strict
```

The selected root must have `package.json` with a direct `@a2ui/web_core`
dependency, devDependency or peerDependency and its own
`node_modules/@a2ui/web_core/package.json`. Fixed imports execute using
Node's `browser` condition from that root, not the Lab's dependencies.
A missing direct install, empty declaration, mismatched package identity,
malformed version or inaccessible root returns exit 2 without printing private
file paths. Both manifests must be regular JSON files at most 128 KiB, with
valid UTF-8 and unique object members. Excessive nesting, numeric overflow,
underflow to zero and negative zero are rejected before any SDK import runs.
The report's
`target` field identifies `lab` or `consumer`, but never includes a root
path, manifest contents or reusable application identifiers. Existing
compatibility categories and strict exit semantics are unchanged.

**Only select a trusted, developer-owned installation.** Importing an SDK
executes its module initialization code, including any code in that installed
package. The Lab does not install or upgrade dependencies, run application
scripts, or contact the network itself. This is Node export-resolution
preflight, not Metro/Hermes, React Native, supply-chain or actual UI proof.
Hoisted-only and workspace-only imports fail closed rather than risk
attributing an ancestor's SDK version to the consumer.

## Publish a strict JUnit result in consumer CI

For a CI test viewer, opt in to a fixed two-test JUnit report instead of JSON:

```sh
node src/domless-browser-import-preflight.mjs --strict --junit > domless-import.xml
```

Add `--project-root /path/to/your/app` to check a trusted consumer install.
Only the processing contract and Lit-free basic v1 API are testcases. A
known missing, DOM-dependent or incomplete required entrypoint fails that
testcase; optional legacy catalog imports are not pass/fail testcases.
Exit 0 means both required contracts loaded, exit 1 means at least one
observed contract failure, and exit 2 means invalid options, metadata or
unexpected execution failure. On exit 2 no XML is emitted; do not upload
an empty or incomplete redirected file. Preserve the command's exit code
and publish the XML only on exit 0 or 1. This format requires `--strict`
and does not change the default JSON report.

The report contains fixed contract names and failure categories, not SDK
version labels, package paths, stacks, or consumer values. Even this
reduced compatibility metadata should only be shared intentionally.
This remains a Node browser-condition import check, not an actual React
Native runtime test, renderer check or security qualification.



## Review two saved import reports before migrating

Capture the default **JSON** report from a trusted consumer installation
before and after changing its SDK. Use the same Node runtime and resolver
condition for both observations. Save only completed probes (non-strict
exit 0, or strict exit 0/1); exit 2 is not compatibility evidence.
For example, from a POSIX-compatible shell:

```sh
node src/domless-browser-import-preflight.mjs --project-root /path/to/old-install > before.json
node src/domless-browser-import-preflight.mjs --project-root /path/to/new-install > after.json
node src/domless-migration-review.mjs --before before.json --after after.json
node src/domless-migration-review.mjs --before before.json --after after.json --strict
```

The offline reviewer identifies newly ready, lost, still-blocked and
unchanged-ready required contracts, with fixed actions for missing exports,
DOM-only imports and incomplete APIs. Changes to the two legacy imports
remain informational; they do not gate the separate required API.
A state change under an identical SDK version is flagged for evidence review,
not attributed to an upgrade. Only the candidate's two required contracts
determine strict exit 0/1; default review exits 0 for valid observations.
Invalid, inconsistent, incomplete, mixed Lab/consumer or unexpected execution
evidence exits 2 without a report. Both JSON inputs must be regular files of
1 byte to 128 KiB, valid UTF-8 without duplicate object members.

The reviewer does not load either SDK, modify reports, contact the registry
or verify whether the two consumer installations share the same environment.
It emits version labels and fixed contract states/actions, not input paths,
stack traces or arbitrary metadata. Synthetic ready reports are test fixtures,
not evidence that the upstream proposal has shipped. This is not a React
Native runtime test, proof of an SDK-caused change or dependency-audit result.
Review the security policy separately before running SDK imports.
