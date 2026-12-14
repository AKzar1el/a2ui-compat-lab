# A2UI Compatibility Lab

**Local-first, reproducible compatibility testing for the A2UI ecosystem.** This is an experimental developer tool, not an official A2UI conformance certification program.

[![A2UI Compatibility CI](https://github.com/AKzar1el/a2ui-compat-lab/actions/workflows/ci.yml/badge.svg)](https://github.com/AKzar1el/a2ui-compat-lab/actions/workflows/ci.yml)

## Choose a consumer CI starter

Start with the evidence you already have, rather than installing every SDK or
running Chromium for a headless question. These eight copyable examples are
manual workflows, not official A2UI certification or hosted services.

| What you want to check | Start here | What a passing result does not prove |
| --- | --- | --- |
| Visible Text, Button geometry or keyboard Tab reachability changed between two v0.9 captures | [Real Chromium replay](examples/consumer-ci/README.md) (pinned React/core 0.14; verify your consumer SDK lane first) | Button activation, a different renderer, or v1.0 behavior |
| Workflow structure changed between saved JSONL or WebSocket server-frame captures | [Headless structural comparison](examples/headless-structural-ci/README.md) (pinned core, explicit v0.9.1 normalization opt-in) | Rendered UI, live WebSocket behavior or action-value parity |
| A directly installed SDK must expose DOM-less import contracts | [DOM-less consumer import](examples/domless-import-ci/README.md) (Node browser condition, fixed required exports) | React Native/Metro/Hermes execution or renderer compatibility |
| A trusted application catalog registration changed | [Custom catalog migration](examples/custom-catalog-migration/README.md) (one capture, before/candidate trusted registration, one pinned core) | Cross-SDK compatibility, browser rendering or arbitrary catalog validity |
| A deliberate SDK upgrade changed recorded validator decisions | [SDK scan migration](examples/scan-migration/README.md) (two archived scans, offline comparator) | Installed package provenance, dependency security or browser behavior |
| TypeScript and Python decisions changed during an SDK upgrade | [Cross-SDK parity migration](examples/parity-migration/README.md) (two archived parity reports, offline comparator) | Live SDK execution or correctness merely because the SDKs agree |
| An archived package-resolution probe needs review | [Release report review](examples/release-review/README.md) (one saved report, offline reviewer) | A new registry probe or successful installation; expected conflicts can match |
| A v1.0 capture may retain old binding shapes | [v1.0 binding migration review](examples/v1-binding-migration/README.md) (one capture, opt-in input/event-context scopes) | That a literal object is invalid, or that a v1 renderer or writeback works |

Run the public demo in the selected starter before adapting its paths; examples
use deliberately constructed evidence, not proof of a real consumer upgrade.
For the strict gates, inspect each starter's exit-code contract: exit 1 can
mean reviewable drift or an advisory, and exit 2 means invalid evidence or
execution/output failure. Neither is a passing qualification.

Use only developer-owned, trusted local captures and catalog code. Follow the
[security policy](SECURITY.md) and each starter's dependency/audit gates before
running a pinned SDK; a green result under the temporary Zod 3 exception is not
a clean audit. Never remove the audit to make an expired or unexpected finding
pass. Keep raw captures and reports private; reduced metadata can still be
sensitive, so sharing is opt-in. The offline archive reviewers do not replace
independent dependency, live SDK or renderer checks.

**v1.0 migration check (experimental):** Inspect a developer-owned v1.0 surface JSONL
capture for ambiguous old v0.9-shaped Text bindings before interpreting its UI.
Run `node src/v1-text-binding-preflight.mjs --input PRIVATE.jsonl`;
add `--strict` only to opt into a nonzero advisory result. For the five
published input `value` slots (TextField, CheckBox, Slider, ChoicePicker,
DateTimeInput), add `--include-input-values` to request a separate, bounded
migration advisory without changing default Text-only reports. A plain object
with `path` or `call` may be an intentional v1 literal, not an invalid payload.
This does not render a v1 browser surface or test two-way input writeback.
See [scope, evidence, and privacy limits](docs/V1_TEXT_BINDING_PREFLIGHT.md).
Optional `--include-event-context` also flags direct and **bounded nested** legacy Button event context path/call shapes, including objects and arrays, using published v1 action-dispatch evidence. It fails closed on cycles, accessors, depth over 12 or more than 2,048 visited nodes per Button; reports retain structural-only private coordinates.

**DOM-less browser-condition SDK portability:** The installed published 0.15.0
basic v1 catalog currently imports Lit when resolved with Node's browser
condition, failing on platforms without `HTMLElement` (reported by an
actual React Native integrator). A proposed Lit-free API export remains
unpublished; the probe distinguishes missing API exports from DOM-only imports. Run `node src/domless-browser-import-preflight.mjs`
to see a bounded JSON import diagnostic, or append `--strict` to flag the
known incompatibility in CI. Opt into `--project-root /path/to/your/app` to
probe a trusted consumer's directly installed SDK instead of the Lab pin. This tests Node's browser condition, **not**
React Native/Metro/Hermes. [Diagnostic and limitations](docs/DOMLESS_IMPORT_PREFLIGHT.md).

## Replay saved Go A2UI WebSocket server frames (opt-in)

The independent [Go/React A2UI producer](https://github.com/nigma888/a2ui-go-react)
wraps its v0.9.1 messages in WebSocket frames such as
`{"kind":"a2ui","message":{...}}`, with `thinking` / `idle` status
frames. Its [upstream WebSocket transport test](https://github.com/nigma888/a2ui-go-react/blob/main/backend/internal/transport/ws/handler_test.go)
uses a scripted local LLM, so these envelope semantics can be checked without
Gemini credentials. For developer-owned, **server-to-client** frames saved
as one JSON frame per line (newline-terminated), replay them directly:

```sh
node renderer-react/scripts/browser-capture-replay.mjs --input PRIVATE-server-frames.jsonl --input-format websocket-frames --accept-v091 --click-single-button
```

This is a local input import, **not** a WebSocket client or a full external-app
test. The importer accepts only `a2ui` message frames and known `status`
frames, rejects errors and outbound/client frames, requires the explicit
v0.9.1 opt-in, and reuses the strict JSONL event count, size, version and
operation validator. The Chromium harness denies off-origin requests and
sockets; its report omits component IDs, values and action payloads.
Never publish original captures or treat synthetic frame-wrapping tests as
independent production usage. The previous JSONL and CopilotKit input modes
remain unchanged.

### Verify one outbound Go client action against actual Chromium output

When you own both a saved server-frame log and a **separate**, saved
client-to-server Go WebSocket action envelope of the form
`{"kind":"action","message":{"version":"v0.9.1","action":{...}},"dataModel":{...}}`,
you can compare the expected action name, source and context with the actual
published React/Chromium Button event, not just check that some event fired:

```sh
node renderer-react/scripts/browser-capture-replay.mjs --input PRIVATE-server-frames.jsonl --input-format websocket-frames --accept-v091 --click-single-button --expect-client-action-frame PRIVATE-client-action.json
```

A mismatch exits nonzero; a match adds `expectedClientActionMatched: true` to
the privacy-reduced count report. Input files are bounded and read locally,
private action values, component IDs and file paths are never printed, and
the comparison is exact for stable action fields (object key order ignored);
the Go envelope's volatile `timestamp` is validated then excluded because the
published React/core harness omits its own generated timestamp.
This mode requires one explicit Button activation and never performs a network
request. The default action-only check intentionally does not inspect the Go
frame's `dataModel`. When the saved Go client frame includes its full data model,
opt in to compare that model with the **real published renderer's state at the
moment of Button activation**:

```sh
node renderer-react/scripts/browser-capture-replay.mjs --input PRIVATE-server-frames.jsonl --input-format websocket-frames --accept-v091 --click-single-button --expect-client-action-frame PRIVATE-client-action.json --compare-client-data-model
```

This adds `expectedClientDataModelMatched: true` only for a verified model
match. A missing model, different nested value, or action mismatch fails
closed without printing model contents, paths or reusable digests; JSON object
key order is ignored. Unlike action-only comparison, this detects a captured
client model that would change the backend's next-turn behavior. It still does
**not** execute the Go backend or prove the full bidirectional WebSocket
session, real-world usage, or third-party adoption. Use only developer-owned captures,
do not publish them, and do not pass private action JSON on the command line.

### Replay interleaved Go action-response transcripts (opt-in)

For a **developer-owned**, newline-delimited WebSocket transcript containing
server-to-client `{"kind":"a2ui","message":...}` frames, optional
`{"kind":"status","state":"thinking"|"idle"}` frames, and outbound
`{"kind":"action","message":...,"dataModel":...}` frames, replay in order
through the real published React/Chromium renderer without splitting action
frames into separate files.

For one action between server messages:

```sh
node renderer-react/scripts/browser-capture-replay.mjs --input PRIVATE-bidirectional-transcript.jsonl --input-format websocket-transcript --accept-v091 --click-single-button --compare-client-data-model
```

For **two to eight action/response turns**, supply one explicit activation per
outbound frame at its captured server-event boundary:

```sh
node renderer-react/scripts/browser-capture-replay.mjs --input PRIVATE-multiturn.jsonl --input-format websocket-transcript --accept-v091 --compare-client-data-model --action-step 2:0:click --action-step 3:0:click
```

Each `EVENT:BUTTON:click|enter|space` step selects a Chromium Button by
zero-based index immediately after the numbered A2UI server event. The steps
must match the number and ordered event boundaries of outbound frames.
An outbound action requires an earlier server A2UI message and a subsequent
server response before the next action. Stable action fields and optional
full client data models are compared in memory **on every activation**; any
mismatch fails the run. No Go server or live WebSocket is executed.

Strict UTF-8, newline termination, 512 KiB total, 64 KiB per frame, 100
server A2UI events and eight client actions are hard limits. Missing,
malformed, duplicate, unsupported or out-of-order frames fail closed.
Existing single-action and server-only `websocket-frames` modes remain unchanged.

The fixed-schema report omits private client action/model values, component
IDs and paths. Counts and event timing can still be sensitive: inspect
reports before sharing. The tests reconstruct illustrative Go-format
fixtures and execute actual pinned React 0.14/Chromium interactions. They
do **not** execute the independent Go backend, validate a production
capture, prove a full live bidirectional session, or demonstrate external
adoption or revenue. No API key is needed.

## Try a real Chromium CI regression

The [consumer CI starter](examples/consumer-ci/README.md) includes a public v0.9
capture pair with a reproducible Text-rendering drift, an actual Chromium
regression assertion, and a copyable **manual** GitHub Actions recipe for
comparing private captures. Artifacts and step summaries are opt-in because
structural metadata can still be sensitive. It requires no paid APIs.

## What it tests

**1. Actual published SDK behavior:** Run 25 controlled JSON Schema Draft 2020-12 fixtures against `@a2ui/web_core@0.15.0` and Ajv. The observed pinned baseline contains **9 TypeScript validation discrepancies**: 3 in [upstream issue #3998](https://github.com/a2ui-project/a2ui/issues/3998) and 6 additional cases. The expectation baseline records *observed defects*, not desirable behavior. A future upstream fix should be reported as a baseline change, not silently discarded.

**2. Cross-language behavior:** An optional Python runner compares the same fixtures against the real `a2ui-core==0.5.0` package. No LLM, paid API, database or browser session is required.

**3. Published release compatibility:** A clean npm project is generated in OS temp for each pinned React + web_core combination. Using `npm install --package-lock-only --strict-peer-deps --ignore-scripts`, the previous 0.14.0 pair resolves; the 0.15.0 pair currently fails `ERESOLVE` because `@a2ui/markdown-it@0.2.2` requires `web_core ^0.14.0`. A rejected install is reported as a compatibility finding, not hidden as a green install.

**4. Real browser replay (isolated compatible pair):** `renderer-react/` strictly installs `@a2ui/react@0.14.0`, `@a2ui/web_core@0.14.0`, and React 19.2.0 independently of the root 0.15 parity experiments. Playwright Chromium mounts a real `A2uiSurface`, clicks a Button with pointer input, verifies the emitted action, applies a simulated agent update and checks changed DOM text, uses keyboard Enter for a second action, then deletes the surface and checks that no stale action fires. It writes a JSON trace and screenshot.

## Start here

Requires **Node.js 22+** and npm; Python 3.10+ is optional.

```bash
npm ci --ignore-scripts --no-audit --no-fund
npm test
npm run scan:check
node src/cli.mjs scan --strict --out out/differential.json
npm run doctor
node src/cli.mjs --version
```

Optional cross-SDK parity:

```bash
python -m pip install a2ui-core==0.5.0
python scripts/python_parity.py --ts out/differential.json --out out/python.json
python -B -m unittest discover -s test -p python_parity_test.py
```

Python parity checks the installed Python SDK version and rejects scan reports with missing, extra or duplicate fixture IDs, non-boolean or contradictory decisions, inconsistent totals, or a mismatched TypeScript SDK version. It also requires the exact Ajv version and reference configuration from the current project pin, fixture categories matching the local baseline, and a matching input fingerprint for every fixture. Node 22+ must be available on PATH: parity uses the same offline JavaScript fingerprint implementation as the scan instead of approximating JavaScript JSON serialization in Python. Missing or changed fingerprints fail closed, including legacy reports without fingerprints. This checks consistency with local fixture inputs, not signed provenance or installed package bytes; generate the input with the strict TypeScript scan from the same checkout.

The Python parity runner accepts regular UTF-8 JSON scan files from 1 byte to 8 MiB, matching the saved-scan comparison limit. Duplicate object members, nesting beyond 256 container levels, numeric overflow outside the JavaScript finite range, nonzero numbers that underflow to zero, and negative zero are rejected. This applies even to additional report fields; it does not promise arbitrary-precision numeric parity. Invalid, unreadable or oversized inputs fail with exit status 2 and a diagnostic that omits the input path and contents. `--out` creates a new report exclusively: it refuses existing files (including the input scan) and fails with exit status 2 and a path-redacted diagnostic if the output cannot be created. Choose a new output path for each run.

Parity reports and their stdout summaries include `sourceScanSha256`, the SHA-256 of the exact scan bytes read (including whitespace), the validated `webCoreVersion` and `referenceImplementation`, and the installed `pythonCoreVersion`. Full report rows include the validated `fixtureSha256`. These additive version-1 fields let readers match archived reports to the source scan and fixture definitions; they are not signatures or proof of authentic SDK execution.

### Compare archived Python and TypeScript parity reports

When reviewing an intentional SDK upgrade, save the **full** Python parity JSON
artifact (not its stdout summary) from each checkout with the same fixture
inputs and reference configuration. Compare the archived evidence offline:

```bash
node src/cli.mjs compare-parity --before out/python-before.json --after out/python-after.json --strict --json --out out/parity-review.json
```

The version-1 comparison distinguishes resolved, new, persistent and reversed
cross-SDK disagreements. It also reports each SDK's decisions toward or away
from the recorded reference independently: agreement between SDKs is not
necessarily correctness. Changed fixture fingerprints, changed reference
labels/decisions or decision changes under unchanged SDK labels require
evidence review instead of attribution. Added and removed fixtures are
reported separately. The JSON includes digests of the exact archived parity
report bytes, along with their recorded source-scan digests.

Default output is an aggregate, identifier-free summary; `--json` and
`--out` contain fixture identifiers and recorded provenance and should be
reviewed before sharing. Only complete modern version-1 reports with canonical
digests, row decisions and consistent summaries are accepted. Input handling
uses the same bounded strict JSON reader and exclusive report creation as
`compare`. Valid input exits 0 by default; `--strict` exits 1 on any
observed drift (including a deliberate version change or improvement), and
invalid input or output errors exit 2. A strict match is not a guarantee of
baseline correctness or SDK compatibility. This comparison never executes
either SDK or updates the inputs, baselines, or dependencies.

**Opt-in cross-SDK migration gate.** When comparing a matched starting baseline
with an intentional upgrade, use:

```bash
node src/cli.mjs compare-parity --before out/python-before.json --after out/python-after.json --migration-gate --json --out out/parity-gate.json
```

This gate accepts version-only changes, persistent disagreements and resolved
disagreements when the evidence is comparable and neither SDK moves away from
the reference. It blocks an unmatched starting baseline, changed fixture sets,
changed reference implementation, any confounded fixture or decision evidence,
new or reversed cross-SDK disagreements, and any movement away from the
reference by either SDK. Even agreement between two SDKs newly making the same
wrong decision is blocked. The candidate's `baselineMatches` verdict remains
visible but is not itself a blocker: a resolved expected disagreement can
change that verdict before a separately reviewed baseline update.

The additive `migrationGate: {ok, blockers}` verdict uses fixed reason codes
and counts. Exit 0 means the advisory gate passed, exit 1 means blocked, and
exit 2 means invalid evidence, options or output. The original exact
comparison `ok` remains unchanged; do not combine this option with
`--strict`. Human output is aggregate only; inspect JSON privately before
sharing. This is recorded evidence review, not a signed attestation, dependency
audit, renderer check or SDK release approval.

For a CI step summary or JUnit test viewer, choose one of the offline formats:

```bash
node src/cli.mjs compare-parity --before out/python-before.json --after out/python-after.json --migration-gate --markdown --out out/parity-gate.md
node src/cli.mjs compare-parity --before out/python-before.json --after out/python-after.json --migration-gate --junit --out out/parity-gate.xml
```

Markdown also supports exact comparison with `--strict`; JUnit requires
`--migration-gate` and represents one advisory testcase, not one per fixture.
A blocked gate produces a failed testcase; invalid evidence produces no report.
Both formats preserve exit codes and refuse existing output files. They omit
input fixture IDs, SDK labels, paths and digests, but aggregate counts and
fixed reason codes may still be sensitive. Review your sharing policy and keep
the original parity reports in a trusted evidence store. No SDK is re-run.

Try the [cross-SDK parity migration CI starter](examples/parity-migration/README.md)
with public synthetic passing and blocked reports, a copyable workflow pinned
to verified main, and opt-in sharing of reduced JUnit metadata.

Network-dependent published-release matrix (do not run on every commit or wake):

```bash
npm run probe:releases
node src/cli.mjs releases --strict --json --out out/releases.json
```

`scan` and `npm test` are deterministic and offline after dependency installation. `releases` downloads npm metadata, writes no other repositories, runs no lifecycle scripts and deletes its temporary test directories.

The probe explicitly disables legacy peer resolution, force and dry-run modes, and enables lockfile generation, so inherited npm configuration cannot silently weaken or skip strict dependency resolution. Registry access and other network configuration remain environment-dependent.

Every package in the release matrix must use a canonical stable `major.minor.patch` pin with no leading zeroes, ranges, tags, prerelease/build suffixes, or numeric components outside JavaScript's safe integer range. Invalid pins fail before npm is invoked; they are not compatibility findings.

Release-matrix JSON and generated lockfile evidence must also decode as valid UTF-8 and contain unambiguous JSON: duplicate object members (including escaped-equivalent names), a transport BOM, numbers that overflow or collapse to zero, negative zero and excessive nesting are rejected before classification. Invalid matrix evidence stops the probe; invalid lockfile evidence cannot establish `resolves`. This guards against lossy parsing, not arbitrary-precision numeric attestation.

The release report records `observed`, `matchesExpectation`, `npmErrorCode`, `failureKind`, `nextAction` and a bounded diagnostic excerpt for each pinned pair. Possible outcomes are `resolves`, `ERESOLVE`, `infrastructure-error` (registry/network or runner failure) and `install-error` (other npm failure). **Only an actual npm dependency-conflict error can satisfy an expected `ERESOLVE` baseline**; an unreachable registry or timeout always causes drift in `--strict` mode. Conflicting authoritative npm error codes cannot confirm a dependency conflict: registry/network evidence takes precedence, other conflicts report `ambiguous-npm-error`, and `npmErrorCode` is null when multiple distinct codes appear. An upstream fix that makes 0.15 resolve also causes reviewable baseline drift. The offline unit tests exercise these classifications without contacting npm.

An exit status of zero is not sufficient when the same probe emits an authoritative npm error code or legacy dependency-conflict error heading. Such contradictory results report `contradictory-runner-state`; missing or invalid exit statuses and spawn errors likewise leave compatibility unverified. Ordinary npm warnings do not invalidate a successful install.

The probe also explicitly selects local installation, lockfile format 3 and retention of resolved package URLs. A zero exit must produce a readable lockfile with the generated project's identity and every exact direct package pin, with no linked or differently named substitutions. Each direct package must have a well-formed HTTP(S) resolution URL without embedded credentials or a fragment and validly encoded SHA-1, SHA-256, SHA-384 or SHA-512 integrity digest metadata. Local files, Git sources, absent URLs and missing or malformed digests cannot prove published-release resolution. Registry mirrors remain supported. Missing, malformed or contradictory lockfile metadata reports `invalid-resolution-evidence` instead of `resolves`. This checks direct resolution metadata, not registry identity, actual package-content integrity or the full transitive dependency graph; no tarball bytes are verified by the lockfile-only probe.

### Review a saved package-resolution report offline

```bash
node src/release-review.mjs --input out/releases.json --strict
```

This produces a privacy-reduced JSON count of matches, improved resolution (previously expected conflict), regressed resolution (previously expected success), and inconclusive infrastructure or other install errors. Inconclusive probes are not compatibility regressions or successes; the fixed reason counts indicate whether to retry registry access, inspect runner health, or investigate npm output. The reviewer checks recorded row classifications, pinned case metadata and consistency of the baseline verdict. It does not rerun npm, authenticate the archived evidence, or certify an upgrade. It omits raw diagnostics, package pins, identifiers, paths and free-text actions. Keep the original report private; use a different file if redirecting the summary.

With `--strict`, exit 0 means every recorded observation matches its expected outcome, 1 means at least one improvement, regression or inconclusive result, and 2 means invalid evidence or invocation. Without `--strict`, a valid review exits 0 even when it reports drift. No registry access or input modification is performed.

Try the [archived package-resolution review CI starter](examples/release-review/README.md) for copyable synthetic reports, a pinned offline consumer workflow, and opt-in sharing of reduced review metadata.

### Review SDK upgrades without overwriting evidence

Save a scan report **before** upgrading the pinned dependency, then scan again after the update. The scan records the **installed** `@a2ui/web_core` version rather than the expected baseline version. A version mismatch fails `scan --strict` even if all discrepancy IDs remain unchanged. The strict baseline also validates the observed report's row decisions and totals, and checks its complete fixture ID set against the current checked-in fixture suite. Missing or unexpected fixture IDs are reported separately from newly observed or resolved discrepancies; changing the fixture definitions themselves still requires review.

Strict scan also compares the observed Ajv version and reference configuration with the current exact Ajv dependency pin and expected Draft 2020-12 configuration (format assertions off). The expected and observed reference implementation strings appear in the baseline result. This checks provenance consistency with the current project manifest, not the integrity of installed package bytes or historical reference versions; use saved scan comparisons when reviewing intentional dependency upgrades.

Strict scan checks fixture category labels against the pinned baseline (reported-upstream, additional, format-opt-in or control). Missing, unknown or incorrectly assigned labels on known fixtures are listed by ID in `categoryMismatches` and fail strict verification even when validator decisions and discrepancy totals match. This checks classification consistency, not new SDK behavior.

Saved scan comparisons also report changed, added or removed category labels on common fixtures in `categoryChanged`. Category-only drift fails `compare --strict` without being counted as a validator decision change. Legacy version-1 reports may omit labels; two absent labels compare equal, while an invalid supplied label is rejected as malformed evidence.

Each new scan row includes `fixtureSha256`, the SHA-256 of the UTF-8 JSON serialization of `[schema, value]` before validation. Fixture list order and JSON file whitespace do not affect these fingerprints; object property order and array order are preserved. Strict scan checks fingerprints against the current checked-in fixture inputs (`fixtureDefinitionMismatches`), and saved comparisons flag changed or missing fingerprints on common IDs (`fixtureDefinitionChanged`). A comparison of two legacy rows without fingerprints can still match on recorded decisions, but cannot establish input identity. These are consistency checks, not signed attestations or proof that the checked-in fixture suite never changed.

Custom fixture suites must contain at least one case. Fixture inputs must survive a JSON serialization round trip without changing their JavaScript data values: for example, `undefined`, non-finite numbers, negative zero, sparse arrays, `BigInt`, and cyclic structures are rejected instead of being silently dropped or coerced. Ordinary JSON fixture fingerprints remain unchanged. This check is for trusted local fixture data, not a sandbox for executable JavaScript objects.

The TypeScript scan and Python parity runner also validate the local fixture suite, expected baseline and reference-version manifest before using their JSON values. Invalid UTF-8, duplicate object members (including escaped-equivalent names), numeric overflow, underflow to zero, negative zero and excessive nesting fail closed rather than silently changing the evidence. This does not provide arbitrary-precision numeric parsing or signed provenance.

The TypeScript scan and headless replay reports apply the same strict JSON evidence checks to the resolved installed package manifests before recording SDK or reference-validator versions. Malformed manifest bytes are rejected without publishing a report or exposing manifest contents. This validates metadata, not installed package contents or signed execution provenance.

```bash
node src/cli.mjs scan --strict --out out/before.json
# After a deliberate package upgrade and npm ci:
node src/cli.mjs scan --out out/after.json
node src/cli.mjs compare --before out/before.json --after out/after.json --strict --json --out out/comparison.json
```

`compare` runs offline and never changes the source reports or the pinned baseline. With `--out`, comparison refuses to overwrite **any existing file**, including an input report or earlier comparison; choose a fresh output path for each run. All CLI JSON report outputs now use exclusive creation; `scan`, `doctor`, `compare` and `releases` refuse to overwrite existing evidence. It distinguishes **resolved**, **newly observed**, and **persistent** discrepancies; flips of a discrepancy's direction; reference-validator and SDK decision changes; changed reference configuration; and added/missing fixture IDs. A strict comparison exits nonzero on observed drift, making an upstream fix a **review gate**, not a silent baseline update. SDK and reference provenance appear in `before` and `after` metadata. Compare scan outputs from the same fixture suite; real Python A2UI parity remains a separate CI check and is not inferred from the comparison.

The comparison also includes `migrationReview` and a matching human-readable triage. `towardReference` and `awayFromReference` list observed SDK decision changes only when both fixture fingerprints are present and equal, the recorded reference implementation and decision agree, and the recorded SDK labels differ. These are review candidates, not proof of an upstream fix or regression. `needsEvidenceReview` lists decision transitions with explicit reason codes: `missing-fixture-fingerprint`, `fixture-fingerprint-changed`, `reference-implementation-changed`, `reference-decision-changed` or `sdk-label-unchanged`. Re-run both scans with the same fixture inputs and reference configuration to resolve confounded evidence; for an unchanged SDK label, check the installed version and execution environment. Added/removed fixtures, category drift and version-only drift remain visible in their existing fields. The new triage is additive and does not change strict exit codes or update baselines.

For pull-request or CI review, generate a reduced Markdown summary from the same saved scans:

```bash
node src/cli.mjs compare --before out/before.json --after out/after.json --strict --markdown --out out/migration-review.md
```

`--markdown` is compare-only and mutually exclusive with `--json`. It reports match/drift, decision and evidence-review counts, provenance-label changes, and suggested next steps without input fixture IDs, raw labels, paths, or fingerprints. Counts may still disclose sensitive aggregate metadata; review before sharing. The Markdown file is created exclusively, and strict exit codes remain 0 (match), 1 (drift), and 2 (invalid input or output error). Keep the original JSON scans for fixture-level review.

**Opt-in no-new-regression migration gate.**

For CI that deliberately compares two SDK versions, exact `compare --strict`
still exits 1 on any version or decision drift. Use the separate migration
gate to distinguish an evidence-consistent migration from a new discrepancy:

```sh
node src/cli.mjs compare --before out/before.json --after out/after.json --migration-gate --markdown --out out/migration-gate.md
```

Exit 0 means the supplied scans have the same nonempty fixture ID set, complete
matching fixture fingerprints and categories, unchanged reference implementation
label and decisions, and no new discrepancy, direction change or unexplained
SDK decision change. Persistent known discrepancies are allowed; decisions
toward the reference are allowed when the recorded SDK label changes.
Exit 1 reports fixed-label blocker counts (which may overlap); exit 2 means
invalid evidence, options or output. The JSON form (`--json`) adds
`migrationGate: {ok, blockers}` while leaving the exact-comparison `ok` intact:
a migration can pass this gate and still report exact comparison DRIFT.
Legacy reports without fingerprints or categories must be regenerated.
Use a fresh output path; the input reports are not modified.

This is an opt-in review aid, **not** release approval, baseline acceptance,
a signed attestation, a dependency/security check or proof of renderer parity.
Keep the original scans and review all persistent discrepancies before upgrading.
The Markdown form omits input identifiers, implementation labels, paths and
digests. The JSON form retains fixture-level evidence for private review.
Do not combine `--migration-gate` with `--strict`; existing strict and default
comparison behavior is unchanged.

Try the [SDK scan migration CI starter](examples/scan-migration/README.md)
with public synthetic pass/block reports and a copyable, opt-in artifact workflow.

Saved scan comparison JSON includes `beforeScanSha256` and `afterScanSha256`, the SHA-256 digests of the exact bytes parsed from each input, with the 8 MiB limit enforced on the read itself. Formatting-only changes affect these digests but do not count as semantic drift. These fields associate archived comparisons with their inputs; they do not authenticate SDK execution or prove that a concurrently modified file was a stable snapshot.

Comparison exports only the two validated implementation provenance fields (`webCore` and `reference`) in its `before` and `after` objects. Both labels must be nonempty, single-line strings without surrounding whitespace, control characters or invisible Unicode formatting characters. Ambiguous labels are rejected rather than normalized, even when both reports contain the same malformed label. Unknown implementation metadata is neither copied into the comparison nor treated as decision drift; it still contributes to the source-byte digests. The documented fields themselves remain caller-supplied evidence, not authenticated or automatically anonymized values.

Comparison rejects duplicate JSON object members (including escaped-equivalent names) at any depth, reports nested more than 256 container levels, and numbers that overflow the JavaScript finite range. Invalid inputs exit 2 without publishing a comparison or disclosing their contents. Identical member names in separate objects are allowed.

Fixture identifiers must be unique, nonempty strings without surrounding whitespace. The scan producer and saved scan validator enforce the same rule; identifiers are rejected rather than silently trimmed or renamed. Internal characters remain unchanged for compatibility with existing reports; the human-readable comparison continues escaping unsafe display characters.

`doctor` is a fast, read-only, offline installation preflight. It checks the declared stable Node.js minimum (rejecting prerelease and malformed runtime versions), canonical exact SemVer dependency pins, package-lock entries and the installed package names and versions. Malformed pins (including leading zeroes, empty prerelease identifiers and trailing whitespace) fail with `not-exactly-pinned` even when all metadata agrees. It also requires npm lockfile format 2 or 3 and matching project names and versions in both the lockfile header and its root package entry. A matching installed version with a different or missing package name fails with `install-name-mismatch`. Use `doctor --json --strict --out out/doctor.json` for a machine-readable report (exit 1 on mismatch; exit 2 on invalid invocation). It checks *this workspace's direct packages*, not the npm registry, package-content integrity, transitive dependency provenance, React's isolated renderer workspace or remote published-release compatibility. Run `npm ci --ignore-scripts --no-audit --no-fund` to repair a missing or stale installation before retrying.

Exact dependency pins also require safe-integer major, minor and patch components, matching the release probe's numeric bounds. Oversized components fail with `not-exactly-pinned` instead of yielding a misleading ready result.

The Lab's `doctor` also rejects direct lockfile entries with a conflicting explicit package name (`lock-name-mismatch`) or a link marker other than `false` (`lock-link-not-allowed`), even if installed and locked versions agree. Ordinary npm entries may omit both fields. The lockfile root's direct dependency declarations must be an object (`invalid-lock-dependencies`) with exactly the same dependency names as the manifest (`lock-direct-dependency-set-mismatch`); declaration order does not matter. This is a metadata check, not a verification of package contents or filesystem links.

The offline doctor also uses the release probe's direct package resolution checks: a missing or invalid HTTP(S) resolution URL fails with `lock-invalid-resolution`, and missing or malformed SHA integrity metadata fails with `lock-invalid-integrity`. Registry mirrors and legacy SHA-1 metadata are supported. This does not fetch packages, establish registry identity or verify installed bytes.

The doctor rejects ambiguous or lossy JSON in the project manifest, lockfile and installed direct-package manifests: invalid UTF-8, BOMs, duplicate object members (including escaped equivalents), overflow, underflow to zero, negative zero and excessive nesting. These are reported as `invalid-json` (or `install-invalid-json` for an installed package), without copying parser excerpts. This is an evidence-format check, not arbitrary-precision numeric validation.

Dependency names containing path aliases (such as `.`), trailing-dot segments, Windows reserved device names or trailing control characters fail with `invalid-package-name` before that package's installed metadata is read. This is a portable lexical path check, not filesystem link or package-content verification.

The supported Node engine minimum uses canonical numeric components (`>=22`, `>=22.12` or `>=22.12.0`). Leading zeroes and components exceeding JavaScript's safe integer range fail the offline Node check rather than being silently normalized or rounded.

Non-file metadata paths (for example, a directory named `package-lock.json` or an installed `package.json`) fail with `invalid-path` or `install-invalid-path` instead of a native filesystem exception. An invalid manifest path prevents the report from being constructed and returns a short diagnostic without the absolute path.

For an **npm v2/v3 monorepo lockfile**, the separate offline consumer version preflight can check a named workspace instead of comparing that workspace's SDK declarations with the monorepo root. Both the manifest and the exact lockfile workspace link must match. Recorded SDK resolutions follow Node's nearest-first lookup through workspace-local, ancestor and root `node_modules` entries:

```bash
node src/consumer-version-preflight.mjs --manifest packages/app/package.json --protocol v0.9 --lockfile package-lock.json --workspace packages/app
```

The selector is an exact forward-slash lockfile package path, not a filesystem traversal. The lockfile root must also declare a matching workspace pattern (exact path, segment `*`, or terminal `**`); missing, unsupported or negated patterns fail closed. A generic local `file:` package link alone is not a verified npm workspace. The check reports only fixed eligibility categories and does not verify installed package files, runtime behavior, non-npm lockfiles, or a v1.0/0.15 renderer lane.

Both manifest and lockfile inputs reject duplicate JSON object members (including escaped-equivalent names), numeric overflow, underflow to zero, negative zero and nesting beyond 256 containers. Ambiguous metadata exits 2 with a redacted diagnostic instead of reporting an eligible SDK pair. Ordinary UTF-8 BOM handling is unchanged; this is not arbitrary-precision numeric validation.

### Share a structural capture summary without raw values

A raw `replay-file` JSON report contains all observed A2UI model values and IDs.
For issue triage or review, opt into a **value-free, offline** summary:

```sh
node src/replay-file.mjs --input capture.jsonl --summary --verify-chunks --out out/capture-summary.json
```

The summary records ordered step indices, fixed v0.9 message operation names
(`createSurface`, `updateComponents`, `updateDataModel`, `deleteSurface`, or
`unclassified`), surface presence, component/action counts, actions emitted
at each step, and whether byte-chunk replay was verified. It excludes model values,
surface/component identifiers, implementation labels and the input digest.
The source capture remains local and the output refuses to overwrite existing
evidence. Headless replay rejects duplicate JSON object members (including
escaped-equivalent names), JSON nesting beyond 256 levels, and numbers that
overflow to JavaScript infinities (which would otherwise serialize as null).
Nonzero numbers that underflow to zero and negative zero are also rejected
rather than silently becoming ordinary zero. Positive zero and representable
nonzero subnormal values remain supported.
This is not an arbitrary-precision numeric replay guarantee.
JSONL framing also rejects byte-order marks and non-JSON whitespace outside
strings; ordinary space, tab, CRLF and blank lines remain supported.
Counts and event patterns can still be sensitive: inspect before
sharing. This summary is not a complete SDK trace, browser test, cryptographic
attestation or proof of anonymity. See [capture comparison guidance](docs/CAPTURE_REPORT_COMPARISON.md).

### Replay a CopilotKit A2UI tool-result wrapper offline

The public [CopilotKit Python A2UI helper](https://github.com/CopilotKit/CopilotKit/blob/7b88608455528bd2dd62752a01cc25b8c917d35c/sdk-python/copilotkit/a2ui.py) returns a JSON object with an `a2ui_operations` array, not JSONL.
With an explicitly saved, developer-owned tool result, replay the v0.9 operations
through the same pinned published SDK **without unpacking raw model values to a second file**:

```sh
node src/replay-file.mjs --input saved-copilotkit-result.json --input-format copilotkit-operations --summary --verify-chunks --out out/copilotkit-summary.json
```

This opt-in format requires `--summary`, accepts only the exact top-level
`a2ui_operations` array of v0.9 operation objects, and rejects unknown/mixed
protocols, oversized inputs, duplicate JSON object members, nesting beyond 256
levels in the wrapper, numbers outside the finite JavaScript range, byte-order
marks outside strings, and invalid JSON. Chunk verification applies to
the in-memory normalized JSONL sequence, not to CopilotKit's outer transport
framing. Only fixed operation labels and aggregate structure are exported;
counts and chronology can still be sensitive. This tests a documented producer
format against the lab's real headless SDK. It does **not** execute a third-party
application, certify CopilotKit renderer behavior, support v1.0, or establish
customer adoption. The original input is never modified.

For a **real pinned React/Chromium renderer** replay of the same saved CopilotKit
v0.9 tool result (instead of headless structural checks), opt into the browser CLI:

```sh
cd renderer-react
node scripts/browser-capture-replay.mjs --input ../saved-copilotkit-result.json --input-format copilotkit-operations --click-single-button --out ../out/copilot-browser-report.json
```

This runs the published React 0.14.0 / web_core 0.14.0 renderer on loopback with
external HTTP/WebSocket requests blocked, exercising one visible Button action.
The wrapper is validated as exactly one `a2ui_operations` array containing
1–100 v0.9 messages, with a 512 KiB total and 64 KiB normalized per-event limit.
Browser JSONL, CopilotKit wrappers, WebSocket server/transcript frames and standalone
expected client action frames reject duplicate object members (including escaped-equivalent
names), nesting beyond 256 levels, numeric overflow to infinity, and byte-order marks outside strings before rendering.
No unpacked JSONL file is written; evidence omits private UI values and IDs,
but structural counts can still be sensitive. This does not run CopilotKit
itself, certify third-party applications, or support A2UI v1.0.
Install the renderer's pinned dependencies and Playwright Chromium first.

For an opt-in **structural regression comparison** against a saved CopilotKit
tool-result wrapper, use the existing privacy-reduced comparator directly
without saving an unpacked JSONL capture:

```sh
node src/summary-compare.mjs --before-capture before.jsonl --after-capture saved-copilotkit-result.json --after-format copilotkit-operations --strict --out out/copilotkit-structure-diff.json
```

Use `--before-format copilotkit-operations` when the before-capture is also a
CopilotKit wrapper. These options only apply to private `--before-capture` /
`--after-capture` inputs, never to already-produced safe summary reports.
Only the allowed operation sequence and counts are compared: a value-only
change can still report MATCH. No intermediate raw JSONL file is written,
and structural metadata in the output can still be sensitive.

**Verified CopilotKit catalog-ID compatibility gap (opt-in):** At pinned upstream
CopilotKit Python helper commit `7b88608455528bd2dd62752a01cc25b8c917d35c`,
`a2ui.create_surface()` defaults to
`https://a2ui.org/specification/v0_9/basic_catalog.json`; the installed
published `@a2ui/web_core@0.14.0` Basic Catalog instead has ID
`https://a2ui.org/specification/v0_9/catalogs/basic/catalog.json`.
A saved tool result using the producer default fails at the first real Chromium
surface creation. For **developer-owned** CopilotKit v0.9 captures, you can
explicitly opt into rewriting **only this exact catalog ID in memory**:

```sh
cd renderer-react
node scripts/browser-capture-replay.mjs --input ../saved-copilotkit-result.json --input-format copilotkit-operations --compat-copilotkit-basic-catalog --click-single-button
```

The private-capture pair comparator accepts the same opt-in flag; it applies
only to sides identified as `copilotkit-operations`. Without the flag, the
published SDK's original failure is preserved. Unknown/custom catalog IDs,
v1.0 and JSONL captures are never silently remapped. No source capture
is changed or second raw file written. A pinned upstream-helper-generated
**public synthetic** fixture in `fixtures/copilotkit-python-helper-v09.json`
tests the default failure, opt-in actual Chromium Button action and
mixed-format Chromium parity in CI. This establishes producer-helper-to-renderer
interoperability only, not a running third-party CopilotKit application or
broader catalog support. Application owners can alternatively pass the exact
published catalog ID to CopilotKit's `create_surface(catalog_id=...)` directly.

### Compare private CopilotKit and JSONL captures in real Chromium

A developer can now compare a saved, explicitly owned CopilotKit v0.9 tool
result with a v0.9 JSONL capture **directly in the pinned React/Chromium
renderer**, without unpacking private model values into another raw file:

```sh
node src/browser-capture-error-boundary-compare.mjs --before-capture old.jsonl --after-capture saved-copilotkit-result.json --after-input-format copilotkit-operations --require-no-observed-failures --compare-rendered-text --strict --out out/copilotkit-browser-parity.json
```

For a saved CopilotKit input on the left, specify
`--before-input-format copilotkit-operations`; each side independently defaults
to `jsonl`. Only `jsonl` and `copilotkit-operations` are accepted. This reuses
the existing bounded v0.9 capture validation, one-use HMAC Text comparisons,
observed-failure policy, path-free diagnostics and exclusive report writing.
A Text-only change can fail CI even when structural event counts match.
The report excludes model values, surface IDs, filenames and transient digests,
but timing/count metadata can still be sensitive. No Button action is activated.
This tests saved producer envelopes, **not** a running CopilotKit app, A2UI v1.0,
other published React SDK lanes, customer adoption or security certification.

### Diagnose growing-string replace overhead locally

`updateDataModel` v0.9 replaces values, so repeatedly sending longer strings can
resend earlier content. For developer-owned private captures, opt into a value-free estimate:

```sh
node src/replay-file.mjs --input private.jsonl --summary --stream-efficiency --out out/stream-efficiency.json
```

`streamEfficiency` reports strictly prefix-growing string runs at a stable surface/path.
Omitted, empty and slash-only paths replace the model root; equivalent slash-separated
paths share a run, and root replacements interrupt earlier descendant runs.
`replacementValueBytes` counts UTF-8 bytes of the full values and `incrementalValueBytes`
counts the starting values plus only their growth suffixes. The ratio excludes
JSON envelopes, escapes, framing, compression and actual network transfer.
Strings containing unpaired UTF-16 surrogates interrupt a run rather than
being counted as UTF-8 append growth.
It is not a real network-savings measurement or SDK append capability.
The option requires `--summary`; it emits no model strings, paths or IDs, although
aggregate counts and event patterns may still be sensitive.

Motivation: [upstream replace-stream issue #3927](https://github.com/a2ui-project/a2ui/issues/3927).
This diagnostic does not implement a protocol extension or prove customer demand.

### Compare two privacy-reduced capture summaries

To check whether the **shape** of two A2UI capture sessions changed without putting
raw model values or IDs into a CI artifact, save each opt-in summary separately:

```sh
node src/replay-file.mjs --input before.jsonl --summary --out before-summary.json
node src/replay-file.mjs --input after.jsonl --summary --out after-summary.json
node src/summary-compare.mjs --before before-summary.json --after after-summary.json --strict --out structural-diff.json
```

Saved headless summaries, browser summaries (including saved action plans),
and browser traces reject duplicate JSON members (including escaped-equivalent
names), nesting beyond 256 levels, numeric overflow, nonzero underflow to
zero, and negative zero before comparison. Invalid evidence exits 2 without
publishing a comparison or disclosing captured values.

For a one-command CI check against a saved baseline, pass the **new private
capture directly**; no intermediate summary or raw replay report is written:

```sh
node src/summary-compare.mjs --before before-summary.json --after-capture new-private.jsonl --strict --out structural-diff.json
```

Add `--verify-chunks` when the baseline was generated with chunk verification.
This internally runs the pinned published SDK in a bounded child process, never
calls a hosted service, and refuses invalid captures with path-free diagnostics.
The original private JSONL stays local. This checks observed v0.9 **structure**,
not value-level parity, user intent, or browser behavior.

The comparison reports changed operation labels, surface presence, component and
action counts, and chunk-verification coverage with a bounded list of affected
step indices. Exit codes: 0 match, 1 drift with `--strict`, 2 invalid inputs
or failed output. It never copies values, IDs, implementation metadata or digests.
**This compares structural workflow shapes, not exact captures or SDK parity:**
different captures with identical shapes can match. For same-input SDK behavioral
drift, use the private full-report comparator documented separately.


To detect **surface routing** drift that structural counts alone miss, opt in
when comparing two trusted, developer-owned captures directly:

```sh
node src/summary-compare.mjs --before-capture before.jsonl --after-capture after.jsonl --compare-surface-targets --strict
```

This checks whether each operation still targets the same surface using a
new random HMAC key for **each invocation**. Raw IDs and HMAC digests are
never included in the comparison report, persisted as intermediate files, or
passed on the command line. Only changed event indices and the fixed
`surfaceTarget` label appear. Matching requires consistent IDs inside
the same paired run; renaming equivalent IDs between captures can intentionally
report drift. This flag only works with two direct captures, including the
opt-in `copilotkit-operations` format, **not** saved v1 safe summaries
(which intentionally exclude routing identity). A HMAC match is not proof of
browser rendering, semantic equivalence or anonymization; event chronology
can still be sensitive. Existing default structural comparison is unchanged.

### Compare real React/Chromium capture baselines in CI

The private-capture browser replay above produces a **value-free structural JSON report**.
To catch *renderer-visible* drift (Button counts and action chronology) that a
headless SDK summary alone cannot observe, compare two reports offline:

```sh
node src/browser-capture-summary-compare.mjs --before baseline-browser.json --after fresh-browser.json --strict --out browser-diff.json
```

When neither side has a saved browser report yet, compare **two local private
JSONL captures directly** in real React/Chromium. Both captures are rendered
independently; no intermediate browser reports or raw values are written:

```sh
node src/browser-capture-summary-compare.mjs --before-capture old-private.jsonl --after-capture new-private.jsonl --strict --out browser-diff.json
```

By default, direct paired capture mode tests UI structure, visible Button
counts and event order **without activating Buttons**. To compare real pointer
or keyboard interaction behavior across both private captures, first explicitly
review and save a trusted browser report with an action plan
(`--action-step` or a single-Button mode), then opt in:

```sh
node src/browser-capture-summary-compare.mjs --before-capture old-private.jsonl --after-capture new-private.jsonl --action-plan vetted-browser-report.json --strict --out planned-browser-diff.json
```

The saved fixed-schema report must contain at least one verified action. The
same bounded plan is replayed independently in both real Chromium sessions;
invalid, unreachable or stale targets fail closed without exposing capture
values, paths or SDK errors. Default comparisons do **not** compare private action payloads or execute
unreviewed actions. To detect a changed emitted action (including name or
arguments) even when the UI shape and action count match, opt in explicitly
with the same reviewed plan:

```sh
node src/browser-capture-summary-compare.mjs --before-capture old-private.jsonl --after-capture new-private.jsonl --action-plan vetted-browser-report.json --compare-actions --strict --out private-action-diff.json
```

The two Chromium child runs share a fresh, in-memory HMAC key for this one
comparison. Output includes `actionPayloadParity: match|drift`; on drift it also
includes `firstDifferentActionIndex`, the **zero-based position within the
reviewed Button action plan** (e.g. `1` means its second action changed). This
helps localize a regression when rendered structure and action counts agree.
Parity treats JSON object member order as irrelevant (including nested action context),
while preserving action sequence and array order; changing an actual action value
still reports drift. This avoids false regressions from equivalent JSON encodings.
Ephemeral per-action fingerprints are stripped before reports are validated
or published; no raw action payloads, reusable fingerprints or key are written
to the comparison report. Action order and structural metadata can still be
sensitive. This checks emitted action payloads of the approved plan, not
arbitrary user events or the entire private capture. It is
not anonymization: structural and binary parity metadata can still be sensitive.
The flag is refused without two private captures and an explicit saved plan.
Review the plan and the output before enabling interactions or sharing results. Alternatively use `--before vetted-browser-report.json
--after-capture new-private.jsonl` to compare directly against that baseline. Both modes stay
offline after dependencies are installed and preserve strict 0/1/2 exit codes,
no-overwrite protection and generic path-free diagnostics. Structural event
patterns may remain sensitive; review reports before sharing.

### Detect changes in private rendered Text without publishing its value

Two captures can have the same events, Button counts and action payloads yet
show **different Text to the user**. Structural comparison deliberately treats
those as MATCH. To opt into real Chromium rendered-text equality at each agent
event boundary, compare **two private local JSONL captures**:

```sh
node src/browser-capture-summary-compare.mjs --before-capture old-private.jsonl --after-capture new-private.jsonl --compare-rendered-text --strict --out rendered-text-diff.json
```

This uses the published React/core 0.14.0 renderer and captures only the
rendered text of the A2UI surface after each event, before any user actions.
A fresh per-comparison HMAC key protects transient equality fingerprints;
the parent deletes all fingerprints before writing JSON, Markdown or JUnit.
Output contains `renderedTextParity: match|drift` and, on drift,
`firstDifferentRenderedTextEventIndex` (zero-based). Changing private
`updateDataModel` text is detected even when every structural count matches.
It does **not** compare styles, geometry, offscreen content or semantic
intent, and an event index is not proof of the change's cause.

Text-only mode refuses saved reports and approved Button action plans:
no controls are activated. For developers who have **already reviewed and
explicitly authorized** a saved action plan, both signals can instead be
compared in one real Chromium replay:

```sh
node src/browser-capture-summary-compare.mjs --before-capture old-private.jsonl --after-capture new-private.jsonl --action-plan vetted-browser-report.json --compare-actions --compare-rendered-text --strict --out dual-parity-diff.json
```

This combination intentionally performs the vetted Button actions in both
capture sessions. It refuses an absent or invalid plan and cannot activate
unreviewed actions. It samples rendered text after each agent message before
planned interactions, while independently keyed, per-run HMACs compare
emitted action payloads; the keys and transient digests are discarded before
the fixed-schema report is written. The result exposes only both parity
match/drift decisions and first differing indices (when applicable).
Input limits, strict exit codes (0 match / 1 drift /
2 invalid), no-overwrite evidence and path-free refusals still apply.
The values and the ephemeral HMAC key are never saved, but the match/drift
bit and event chronology are still potentially sensitive; this is **not**
anonymization or a guarantee that no secrets can be inferred. Inspect output
before sharing it publicly.

### Detect Button enablement changes that text parity misses

A v0.9 Button's validation checks may disable it while the UI still displays
the same text and Button count. For example, a private form field can become
invalid, leaving a visible but non-activatable Submit Button. Structural and
rendered-text equality do not detect that interaction regression.

Use opt-in, real React/Chromium Button-state parity on two developer-owned
private JSONL captures:

```sh
node src/browser-capture-summary-compare.mjs --before-capture old-private.jsonl --after-capture new-private.jsonl --compare-button-state --strict --out button-state-diff.json
```

For every agent-event boundary, the comparison observes the ordered enabled/
disabled states of up to 32 accessible Buttons (native :disabled or
aria-disabled="true") in the mounted surface. A separate fresh per-run
HMAC key protects transient fingerprints; no labels, IDs, model values, private
paths or reusable digests appear in the fixed-schema JSON/Markdown/JUnit output.
Only `buttonStateParity: match|drift` and, on drift,
`firstDifferentButtonStateEventIndex` (zero-based) are added.
The index is an observation boundary, not proof of cause. The report remains
potentially sensitive and is **not anonymized**.

Without an explicit reviewed action plan, no Button is activated. This option
can be combined with `--compare-rendered-text`; to replay approved
actions and compare their payloads in the same sessions, additionally supply
`--action-plan SAVED-REPORT.json --compare-actions`. Saved-report-only
comparisons and unapproved action plans are refused. The state snapshot occurs
before any planned Button action at that event; it is **not** a comprehensive
accessibility audit, focus/keyboard test, CSS comparison, or input-field validator.
Only the existing compatible published React/core 0.14.0 pair is tested.

### Compare actual Chromium Button Tab-focus traversal

An enabled Button is not necessarily keyboard reachable. To compare the
**observed Tab traversal** at every v0.9 agent-event boundary in two
developer-owned private captures, opt in to a separate real-Chromium check:

```sh
node src/browser-capture-summary-compare.mjs --before-capture old-private.jsonl --after-capture new-private.jsonl --compare-button-focus --strict --out focus-diff.json
```

The browser creates a temporary focus anchor, presses real **Tab** keys (up to
64 per event), and records only the ordered DOM positions of the reachable
accessible Buttons (up to 32), not names, model values, IDs or element markup.
A fresh one-comparison HMAC key protects transient event fingerprints; the
parent discards all fingerprints and exports only
`buttonFocusParity: match|drift` and, on drift,
`firstDifferentButtonFocusEventIndex` (zero-based). A disabled Button that
drops out of Tab navigation can differ even when Text and Button counts match.
Strict exits: 0 match, 1 drift, 2 invalid input or browser failure.

Unlike an approved-action replay, this mode **refuses** any saved action plan:
it never clicks or presses Enter/Space on a Button. It may be combined with
`--compare-button-state`, `--compare-rendered-text` or
`--compare-button-a11y` with no action plan. Focus traversal is reset at each
event by a temporary DOM anchor; any observed action emission is a hard error.
The result measures only ordered positions of reachable rendered Buttons,
not identity when two Buttons exchange positions, all focusable elements,
screen-reader output, WCAG compliance or behavior of other SDK versions.
Even value-free event metadata may be sensitive; this is **not anonymization**.

### Detect real Chromium Button layout shifts without sharing private captures

Two private v0.9 captures can render the same number of Buttons and unchanged
action/event structure yet place a control somewhere else on screen. To compare
actual Chromium Button bounding rectangles at each agent event boundary:

```sh
node src/browser-capture-summary-compare.mjs --before-capture old-private.jsonl --after-capture new-private.jsonl --compare-button-geometry --strict --out button-geometry-diff.json
```

This opt-in mode replays both captures independently in the pinned published
React/core 0.14.0 renderer. It quantizes each visible accessible Button's
viewport `x`, `y`, width and height to whole CSS pixels before using a
new per-comparison HMAC key. Intermediate positions and digests are discarded;
only `buttonGeometryParity: match|drift` and the first differing zero-based
event index are emitted. The mode refuses saved reports and action plans; no
Button is activated. It can be combined with other passive comparison modes.

**Scope:** This is deterministic *within the pinned Chromium test viewport*
for stable fonts and CSS. It is not pixel/screenshot equality, responsive
coverage, styling/color parity, or accessibility certification. Reordering
equal-size controls at identical positions or changes under one rounded CSS
pixel can match. Font, viewport or browser version differences can shift
rectangles; pin the environment for CI. Event indices and parity results
remain sensitive metadata and are not anonymized. No private text, IDs,
coordinates, filenames, or reusable fingerprints are written to the report.

### Compare declared and observed Button accessibility separately

A v0.9 Button may declare `accessibility.label` without the currently pinned
React/core 0.14.0 renderer reflecting that label in Chromium's accessibility tree.
A capture can therefore change its *declared* assistive label while its rendered
Button accessibility snapshot stays the same. The following opt-in comparison
makes the distinction visible without exporting private names:

```sh
node src/browser-capture-summary-compare.mjs --before-capture old-private.jsonl --after-capture new-private.jsonl --compare-button-a11y --strict --out button-a11y-diff.json
```

At each agent event boundary, the tool independently compares the declared
`accessibility.label` values of v0.9 Button definitions and Playwright's
`ariaSnapshot()` for up to 32 actually rendered accessible Buttons. Each stream
is hashed with an ephemeral, per-comparison HMAC key; private strings, identifiers,
paths, keys and reusable digests are discarded before JSON, Markdown or JUnit
output. The fixed report distinguishes `declaredButtonA11yParity` from
`buttonA11yParity` (each `match|drift`) and provides their separate first
differing zero-based event indices, if any. Strict exits are 0 for match, 1
for drift, 2 for invalid input or failed replay.

In a regression observed with the pinned published renderer, changing only a
v0.9 Button's declared `accessibility.label` changed the declaration comparison
but **did not** change Chromium's observed accessibility snapshot. This is a
specific tested compatibility limitation, not proof about all A2UI renderers or
versions and not an accessibility certification. It does not measure focus
order, spoken screen-reader behavior, color contrast or arbitrary controls.

Two private capture inputs are required; saved-report-only comparisons are
refused. No Button is activated unless an explicit reviewed action plan is
also provided with `--compare-actions`. Event counts and parity bits may still
be sensitive; the result is privacy-reduced, **not anonymized**.

For a readable, value-free GitHub Actions step summary, opt into Markdown output
from the same validated structural comparison (the default remains JSON):

```sh
# In a GitHub Actions shell step, publish only if the structural metadata is safe to share.
# Preserve a strict regression exit code while still showing the summary on drift:
status=0
node src/browser-capture-summary-compare.mjs --before baseline-browser.json --after fresh-browser.json --strict --format markdown --out browser-summary.md || status=$?
if [ "$status" -le 1 ] && [ -f browser-summary.md ]; then
  cat browser-summary.md >> "$GITHUB_STEP_SUMMARY"
fi
exit "$status"
```

On drift, the Markdown shows validated before/after structural counts and fixed
operation names at each changed event (for example, `visibleButtonCount: 1 -> 3`),
so reviewers can distinguish growth from deletion without opening private captures.
It contains no captured values, IDs or private input paths. Workflow metadata is
**not anonymized**; do not publish private captures,
or share the summary without reviewing its sensitivity. The command refuses to
overwrite an existing summary and keeps strict exit codes (0 match, 1 drift, 2 invalid).

For CI platforms that consume **JUnit XML** (for example, a test-report
collector in GitLab or Jenkins), the same offline real-Chromium structural diff
can emit one summary test case and one failing test case per changed event:

```sh
node src/browser-capture-summary-compare.mjs --before baseline-browser.json --after fresh-browser.json --strict --format junit --out browser-regression.xml
```

This is a **JUnit-compatible report artifact**, not a claim that GitHub Actions
renders JUnit natively. Consumers must explicitly ingest or retain the XML.
`--after-capture private.jsonl` also works with this format after the pinned
local Chromium replay. Strict exit codes remain 0 match, 1 structural drift
and 2 invalid inputs or output failure; a drift report is still written before
exit 1, while existing report files are never overwritten. The XML includes
only fixed structural field names, bounded event indices, approved operation
labels and counts, not captured values, identifiers, input paths or screenshots.
**Event patterns remain sensitive and are not anonymized.** Review the report
before publishing or attaching it to a publicly visible build.

For a **single-command real-browser regression check** against a new private
v0.9 JSONL capture, use the saved structural baseline directly:

```sh
node src/browser-capture-summary-compare.mjs --before baseline-browser.json --after-capture private.jsonl --strict --out browser-diff.json
```

This starts the pinned React/core 0.14.0 Chromium renderer locally (install
the isolated `renderer-react/` dependencies and Chromium first). It reconstructs
the baseline's verified Button action positions, pointer/Tab-Enter modes, event
boundaries, and optional sampled loading-placeholder inspection, then checks the
fresh browser report without saving an intermediate report or private capture.
`--after` and `--after-capture` are mutually exclusive. The child is bounded,
shell-free, offline except ephemeral loopback Vite traffic, and reports generic
errors rather than replay diagnostics containing private text. Captures and
baseline reports remain on disk; structural event patterns are **not anonymized**.

Exit codes are 0 for a match, 1 for structural drift with `--strict`,
and 2 for invalid input or an output problem. The comparison is pinned to the
published React/core 0.14.0 replay report schema, and checks lifecycle order,
visible Button/surface counts, action counts, selected interaction plan and
optional sampled loading placeholders. It never outputs captured model values,
identifiers, input paths or action payloads, and refuses to overwrite artifacts.
Use a fresh report path for each run. Structural equality **does not** prove
value-level identity, renderer accessibility, anonymity or external adoption.
The existing `src/browser-trace-compare.mjs` remains the separate,
richer fixed-fixture comparison with screenshot/hash evidence.

## Non-goals and scope

The browser harness is a **narrow React v0.14 integration regression**, not proof of a novel upstream bug. It does not test incompatible React 0.15, other renderers, arbitrary agent output, complete failure recovery, commercial demand, or official A2UI conformance. See [Evidence](docs/EVIDENCE.md) and [Roadmap](docs/ROADMAP.md).

The next differentiating features are real-session replay, event/action trace checking, cross-renderer behavior comparisons and published-version smoke tests. The official A2UI project already has extensive protocol conformance tests; we aim to test *downstream integrated application behavior and released dependencies* rather than duplicate their suite.

## Safety and provenance

- No keys, private customer data or production endpoints are needed.
- Tested packages are independently published: [A2UI](https://github.com/a2ui-project/a2ui).
- All results are version-pinned. A version bump must include fresh evidence and baseline updates.
- Test vectors are original minimal schemas generated for this compatibility study; nothing is copied from confidential systems.
- MIT licensed; not affiliated with Google or the A2UI maintainers.

Maintainer: [AKzar1el](https://github.com/AKzar1el).

## First headless lifecycle replay
The project also exercises the actual published A2UI v0.9 MessageProcessor with a five-event lifecycle (create surface, add components, initialize data, update data, delete surface). JSONL boundary fuzzing at 1/7/57 characters produces identical snapshots; malformed/incomplete lines fail closed. Run `npm run replay:demo` for a JSON trace in `out/replay.json`. This is not a browser or screenshot test.

The bundled lifecycle, action and recovery report commands validate their original fixture JSON before converting it to JSONL or calculating evidence digests. Invalid UTF-8, BOMs, duplicate object members (including escaped equivalents), overflow, underflow to zero, negative zero and excessive nesting fail with exit 1 without writing a report or exposing fixture contents. This checks for known lossy parsing cases, not arbitrary-precision numeric attestation.

## Headless component action replay

Run `npm run replay:actions` to produce `out/action-replay.json`. Unlike the state-only lifecycle example, this fixture uses the actual published `MessageProcessor`, `ComponentContext`, and `GenericBinder` to invoke a catalog-defined Button action, capture the emitted agent event, apply an agent data-model response, and repeat the action against the new state. The report includes stable action context, per-step state snapshots, installed core SDK version, fixture digest, and equivalence checks over 1/7/57-character JSONL chunk boundaries **and** 1/2/3/7/57/full-length UTF-8 byte boundaries. Its `unicodeFixtureSha256`, `byteChunkTrials`, and `unicodeTrace` fields verify that real published-SDK Button events keep non-ASCII data-model context (`Čebelica 🌍`, `こんにちは 👋`) when transport chunks split multibyte characters. These are headless core actions, not browser clicks or mobile-runtime certification. Tests reject taps on missing, deleted, or non-Button components.

**Scope:** this verifies the actual SDK's headless action binding and event dispatch, **not** a real pointer/keyboard interaction, React render, DOM update, screenshot, or upstream-unknown defect. Browser-level interaction and recovery remain open in [issue #2](https://github.com/AKzar1el/a2ui-compat-lab/issues/2).

When comparing saved action reports, chunk trial evidence must contain distinct positive integer sizes and counts consistent with a single input length per trial series. Modern reports must include the UTF-8 byte trials, localized fixture digest and complete Unicode trace together. With two modern reports, the comparison refuses different localized fixture digests and detects Unicode-only state or action drift (including in strict mode). JSON results include a separate `unicodeComparison` with changed indices; text and Markdown include its status and counts. Older reports without all three Unicode fields remain comparable on the primary trace only, explicitly reported as Unicode not compared (`unicodeComparison: null`). This verifies internal consistency, not authenticity or execution of the recorded trials.

Saved capture and action comparison inputs reject duplicate JSON object members (including escape-equivalent keys), JSON nested beyond 256 levels, and numbers that overflow to infinity, consistent with saved scan comparison. Invalid evidence exits with status 2 before emitting a comparison or creating an output artifact; the diagnostic omits input contents.

### Trusted custom catalog interaction and recovery (local developer API)

Issue [#191](https://github.com/AKzar1el/a2ui-compat-lab/issues/191) covers real
consumer catalogs. Existing `replayV09WithTrustedCatalogs` handles lifecycle
state. Use the same explicit registration for a scripted Button/action trace
or failure-recovery trace without manually wiring a binder:

```js
import {replayV09Actions, replayV09Recoverable} from './src/replay.mjs';
// catalog is an explicitly constructed, trusted @a2ui/web_core/v0_9 Catalog.
const options = {trustedCatalogs: [catalog]};
const actionTrace = await replayV09Actions(steps, options);
const recoveryTrace = replayV09Recoverable(messages, options);
```

The basic catalog remains available. Unknown IDs are not resolved from
captures or fetched from the network; duplicate IDs, the reserved basic
alias and non-v0.9 Catalogs are rejected before replay. Opt-in traces include
`registeredCatalogIds` so reviewers can distinguish catalog configuration.
The default report shape and CLI behavior are unchanged. Catalogs may contain
executable functions: construct them only from trusted local developer code.
These raw headless traces can contain private values/IDs and do not establish
custom-component DOM rendering or browser compatibility. The synthetic
regression checks two real SDK Button actions and safe recovery, not
Handsontable's actual HotGrid renderer.

## Published React renderer browser regression

```bash
cd renderer-react
npm ci --ignore-scripts --no-audit --no-fund
npx playwright install chromium
npm test
npm run build
```

The test runs Vite on loopback with deterministic fixture data, drives real headless Chromium pointer and keyboard input, and closes both the browser and server afterward. Inspect `renderer-react/out/react-browser-trace.json` and `renderer-react/out/react-browser.png`. Browser artifacts are published only after all assertions pass, and a previous output directory is never overwritten. For another local run, use a fresh name from `renderer-react/`: `npm test -- --out-dir run-2` (one alphanumeric, dash or underscore directory name). GitHub CI uses the fresh default `out/` directory. No LLM, credentials, or external HTTP endpoint is involved after dependency and Chromium installation; GitHub CI installs the browser and uploads both artifacts.

## Replay a private capture in actual React/Chromium (experimental)

The fixed browser regression does not accept a developer's own JSONL. An opt-in
local tool now mounts a real published React A2UI surface and replays a private
v0.9 JSONL capture in offline Chromium. From renderer-react/ after installing
the documented pinned dependencies and Chromium:

```sh
node scripts/browser-capture-replay.mjs --input ./private-capture.jsonl
node scripts/browser-capture-replay.mjs --input ./private-capture.jsonl --click-single-button --out ../out/browser-summary.json
node scripts/browser-capture-replay.mjs --input ./private-capture.jsonl --press-single-button-enter --out ../out/keyboard-summary.json
node scripts/browser-capture-replay.mjs --input ./private-capture.jsonl --click-button-index 1 --out ../out/second-button.json
node scripts/browser-capture-replay.mjs --input ./private-capture.jsonl --press-button-index-enter 1 --out ../out/second-keyboard.json
```

Each line must contain one **raw v0.9 A2UI message** (not a message wrapper)
and the file must end with a newline. The default remains **strict v0.9**.
For an independently authored v0.9.1 producer, opt into the published
React/core 0.14 renderer's tested compatibility path without rewriting captures:

```sh
cd renderer-react
node scripts/browser-capture-replay.mjs --input ../fixtures/external-go-react-notes-v091.jsonl --accept-v091 --click-single-button
```

The public Apache-2.0-licensed three-message *Notes* example is adapted from
[nigma888/a2ui-go-react's deterministic Go producer few-shot](https://github.com/nigma888/a2ui-go-react/blob/f43bb79ecfa30cb8cf88ec57d3c574f461015a4b/backend/internal/agent/prompt.go),
not captured from a live third-party app. The original Apache-2.0 license
is retained at [fixtures/third-party/a2ui-go-react-LICENSE](fixtures/third-party/a2ui-go-react-LICENSE).
Its producer uses `v0.9.1`,
the same Basic Catalog URI, and a create/components/data lifecycle.
`--accept-v091` accepts v0.9 and v0.9.1 messages **only in JSONL mode**;
it refuses v1.0 and cannot be combined with CopilotKit envelope mode.
Without that flag the identical v0.9.1 input is rejected. The returned
`protocol: "v0.9"` identifies the pinned renderer's compatibility
lane, **not** the precise source-message version. This is bounded replay
compatibility evidence, not full integration or certification of the Go app.

Limits: 512 KiB total, 64 KiB per line,
100 events. The opt-in click checks exactly one rendered Button at the end
and verifies that a genuine browser pointer action emits exactly one agent
event. Alternatively, `--press-single-button-enter` presses **Tab** from the
initial page focus, checks that the single Button receives real keyboard focus,
then presses **Enter** and requires exactly one emitted action. The pointer and
keyboard modes are mutually exclusive. For multi-Button captures use
`--click-button-index N` or `--press-button-index-enter N` to select
a zero-based rendered-Button position in DOM order (N = 0 through 31).
To activate a Button **after an earlier JSONL event but before subsequent
updates or deletion**, add `--action-after-event-index N` (event positions are
zero-based, 0 through 99; requires exactly one Button action mode):

```sh
node scripts/browser-capture-replay.mjs --input ./private-capture.jsonl --click-button-index 0 --action-after-event-index 2 --out ../out/timed-action.json
```

Without this option, actions execute after the final capture event as before.
For an actual **two-step interaction** (Button, agent model response, then a
second Button before deletion), use repeatable scripted action steps:

```sh
node scripts/browser-capture-replay.mjs --input ./private-capture.jsonl --action-step 2:0:click --action-step 3:0:enter --out ../out/two-actions.json
```

Each `EVENT:BUTTON:click|enter|space` step fires **after** that zero-based JSONL event
(`EVENT` 0-99), on the current rendered Button index (`BUTTON` 0-31);
`click` uses a real pointer; `enter` and `space` require real keyboard Tab focus
and dispatch physical Enter or Space to the selected Button.
The steps must have non-decreasing event indices, with at most eight
actions per capture. Repeating an event index replays multiple Button actions
in their supplied order before the next agent message, without synthesizing
an agent response. For example, use `--action-step 2:0:click --action-step
2:1:enter` to exercise two controls after event 2. Use
`--action-step 2:1:space` to test the Space-key activation path in the same
real Chromium renderer; it is not an accessibility certification. Steps cannot be combined
with single-action modes or `--action-after-event-index`. Missing, removed,
or unreachable controls fail the replay; no synthetic agent actions are inserted. The structural report
includes event/button positions, interaction types, and verified action
counts, **not** model values, action contexts, labels or surface IDs.
Positions and event order may still expose workflow structure.

The Button must exist and be reachable at the selected step; invalid or
unreachable steps fail closed. Each scripted step is a real browser activation at
a message boundary, not a recorded user event or complete agent round-trip.
Indexed keyboard mode physically Tabs to the selected Button (at most 64
transitions), failing closed if it is not reachable. Invalid or out-of-range
indices and simultaneous action modes fail closed without fallback.
Failed focus/navigation is a failed replay, not a silent skip; this is
not comprehensive accessibility certification.
Browser HTTP and WebSocket traffic is limited to the ephemeral loopback
Vite origin; no external service or inference endpoint is contacted.

For a private capture that fails only after several agent events, isolate a
**renderer replay prefix** without editing or splitting the JSONL:

```sh
node scripts/browser-capture-replay.mjs --input ./private-capture.jsonl --stop-after-event-index 7 --out ../out/prefix-0-through-7.json
```

`--stop-after-event-index N` replays only events **0 through N (inclusive)**
in real Chromium, where N is zero-based (0–99 and within the input event count).
The entire capture still undergoes bounded JSONL validation before rendering.
The structural report's `events` and `steps` describe only the replayed
prefix; a passing prefix does **not** certify the full capture.
This diagnostic cannot be combined with pointer, keyboard or scripted Button
actions; it never activates captured controls. Use successive prefixes to
isolate the first event that fails, without publishing model values, labels,
surface IDs or private file paths. Like other structural reports, event
chronology may still be sensitive and is not anonymized.

For an immediate **first-observed failing event index** without manually trying
several prefixes, opt into the isolated diagnostic mode:

```sh
node scripts/browser-capture-replay.mjs --input ./private-capture.jsonl --report-first-error --out ../out/first-error.json
```

This replays the fully validated JSONL once in real Chromium without activating
Buttons. On an error **during a replayed event**, the value-free diagnostic
reports `firstObservedFailureEventIndex` (zero-based) and
`processedEventCount` and exits 1 after saving the report. A successful full
replay returns the normal structural report plus a null failure index and exits
0. Input rejection, startup or finalization errors still fail with generic,
path-free diagnostics and exit 2 rather than attributing them to an event.
The observed index is **not proof of root cause**; the failure may have begun
earlier. This mode is mutually exclusive with planned Button interactions,
prefix stopping, and loading-placeholder inspection. Its limited event-count
metadata is not anonymized; review it before publishing.

To regress the **observed failure boundary** between two *private* v0.9
captures without writing intermediate replay reports, compare them directly
in the same pinned published React/core 0.14 + Chromium harness:

```sh
node src/browser-capture-error-boundary-compare.mjs --before-capture old-private.jsonl --after-capture new-private.jsonl --strict --out out/error-boundary-diff.json
```

This comparison does not activate Buttons or accept an action plan. Each entire
input is validated, replayed independently with `--report-first-error`, and
reduced to fixed-schema before/after event counts and first observed failure
indices (`null` for healthy full replay). With `--strict`, unchanged boundaries
and counts exit 0, drift exits 1, malformed input/unsupported modes or browser
startup/finalization errors exit 2. A **MATCH can mean both captures fail at
the same event**, not that either is healthy or that failures share a cause.
For CI where **both replays must also have no observed Chromium errors**,
add `--require-no-observed-failures` together with `--strict`:

```sh
node src/browser-capture-error-boundary-compare.mjs --before-capture old-private.jsonl --after-capture new-private.jsonl --require-no-observed-failures --strict
```

This opt-in policy preserves the separate `errorBoundaryParity` result, but
sets `ok: false` and strict exit 1 if **either** replay reports an observed
failure, including when both fail at the same event. Its additional
`observedFailuresAbsent` field means only that no failures were observed by
this bounded replay, **not** that an app is generally healthy. Without the
flag, existing parity behavior and report shape are unchanged. Duplicate
policy flags fail closed with exit 2.

For CI systems that ingest JUnit, use `--format junit` to produce a fixed-schema
XML test suite. Event-count drift, observed failure-boundary drift and the
optional no-observed-failures policy each become distinct failing testcases.
A matched failure under the opt-in policy therefore has `failures="1"`, not
a falsely green report. Use `--format markdown` for a human-readable review;
the default `--format json` is unchanged.

```sh
node src/browser-capture-error-boundary-compare.mjs --before-capture old-private.jsonl --after-capture new-private.jsonl --require-no-observed-failures --strict --format junit --out out/error-boundary.xml
```

To produce **JSON, Markdown and JUnit together with only one pair of Chromium
replays**, use a fresh report directory instead of invoking the comparator
three times:

```sh
node src/browser-capture-error-boundary-compare.mjs --before-capture old-private.jsonl --after-capture new-private.jsonl --require-no-observed-failures --strict --report-dir out/new-error-boundary-run
```

To check actual **keyboard Tab reachability** in that same pair, add
`--compare-button-focus` with `--require-no-observed-failures`. This reuses
the published React/Chromium no-action replay and its bounded Tab probe,
rather than running the separate structural focus comparator for a second
pair. It reports `buttonFocusParity: match|drift|unavailable` and only the
first differing event index; JSON/Markdown/JUnit all fail strict CI on drift.
If either replay observes a failure, focus parity is `unavailable`, **never
a passing MATCH**. Tab focus is measured at each completed v0.9 event; this
is not a full accessibility audit or proof of safe action behavior.

```sh
node src/browser-capture-error-boundary-compare.mjs --before-capture old-private.jsonl --after-capture new-private.jsonl --require-no-observed-failures --compare-rendered-text --compare-button-geometry --compare-button-focus --strict --report-dir out/new-focus-ci
```

The focus probe does not click or activate Buttons; like the Text and geometry
probes, it uses a fresh per-comparison keyed digest that is never exported.
Tab sampling adds browser work, so no measured runtime saving or third-party
adoption is claimed.

This creates `comparison.json`, `comparison.md` and `comparison.xml` in a
**new** directory; a pre-existing directory (including a symlink), `--out`,
or `--format` used with `--report-dir` is refused with exit 2. Parent
directories are created if necessary. The comparator emits no report to
stdout in directory mode. A strict drift or observed failure still writes
all three reports and exits 1, so downstream CI can inspect the result.
An I/O failure may leave a partial new directory: do not treat exit 2 as
a complete artifact set. No raw JSONL captures or browser errors are saved
in these reports, but event counts and indices may reveal workflow structure;
review generated artifacts before sharing or uploading them.


JUnit and Markdown contain only fixed comparator labels and bounded event
counts or indices, never raw capture values or browser error details. Reports
remain sensitive metadata rather than anonymized artifacts, and output files
are never overwritten.

No source paths, model values, browser diagnostics or reusable digests are
exported. Event counts and boundary positions may still be sensitive and are
not anonymized; review output before sharing. Existing output is never overwritten.

To inspect a streaming-UX regression that only appears **between** v0.9
messages, opt into intermediate Chromium loading-placeholder diagnostics:

```sh
node scripts/browser-capture-replay.mjs --input ./private-capture.jsonl --inspect-loading-placeholders --out ../out/loading-visibility.json
node scripts/browser-capture-replay.mjs --input ./private-capture.jsonl --reject-loading-placeholders
```

`--inspect-loading-placeholders` adds per-event `loadingPlaceholderCount`
and aggregate `loadingPlaceholderEvents` to the structural report. The
counts are sampled after each **complete event** and two animation frames;
they can reveal the published React renderer's temporary `[Loading root...]`
placeholder before root components arrive. `--reject-loading-placeholders`
uses the same check but fails closed rather than accepting a capture that
displays a matching placeholder. This exercises the downstream consumer gap
described in [upstream issue #2013](https://github.com/a2ui-project/a2ui/issues/2013);
it is not a novel upstream defect. By default these optional fields are absent.

The detector intentionally counts matching *visible leaf divs*, not their text,
component IDs or model values. It is a bounded pattern heuristic: app content
that itself looks like `[Loading ...]` can trigger a false positive, and
placeholders that appear and disappear *between* the sampled frames can be
missed. This is not a continuously recorded visual trace, comprehensive
streaming validation, cross-renderer parity, anonymity or a production UI fix.
Do not share capture structure without reviewing it.

Reports show only fixed lifecycle operation labels, per-step mounted-surface,
visible-Button and emitted-action counts, and pinned React/core 0.14.0
provenance. They exclude captured values, action contexts, surface/component
identifiers, input paths and screenshots. The --out option never overwrites
existing files. **Workflow structure can still be sensitive**, so this is
not anonymization or proof of complete renderer correctness. React/core 0.15
remains blocked separately by published npm peer constraints. The CI acceptance
uses the synthetic fixture; external developer adoption remains unverified.

Captures must contain a `createSurface` event. An unsupported catalog or
failed surface creation is rejected, **not** reported as a passing empty
render. Both CLI and programmatic replay failures use fixed messages rather
than quoting private capture identifiers or SDK diagnostics. The basic
catalog is the tested target; arbitrary custom catalogs are not supported
by this harness.

## Fault/recovery replay (headless)

Run `npm run replay:recovery` to create `out/recovery.json` using the published `@a2ui/web_core@0.15.0` v0.9 MessageProcessor, without any network access after installation. The fixture exercises updates before surface creation, an invalid catalog, and a stale update after deletion while checking that a second live surface still works and a deleted surface can be recreated with fresh data.

The report records each applied or rejected SDK event, its error and exposed surface state. It checks that rejected events do not alter any *observed* surface or emit actions, and stops if a rejected event visibly mutates state. All four JSONL chunk sizes must produce the identical trace; the pinned three rejection positions are verified in CI and saved as an artifact. This demonstrates error containment in **headless published SDK APIs**, not React rendering, hidden SDK internals or a novel upstream defect. Browser recovery remains separate P1 work.

The project also exercises the actual published A2UI v0.9 MessageProcessor with a five-event lifecycle (create surface, add components, initialize data, update data, delete surface). JSONL boundary fuzzing at 1/7/57 characters produces identical snapshots. The separate `parseJsonLinesBytes` transport parser accepts `Uint8Array` / `Buffer` chunks, handles split multibyte UTF-8, and fails closed on invalid encoding, incomplete lines and resource limits. `npm run replay:demo` writes `out/replay.json` with both original string-chunk and localized byte-chunk SDK replay traces; CI uploads it alongside parity results. These are **headless SDK tests**, not browser or screenshot tests.

The string-based JSONL replay harness enforces a 256 KiB limit on **each untrimmed line** and a 10,000-message limit by default. The configurable `parseJsonLines(chunks, {maxLineBytes, maxMessages})` counts UTF-8 bytes correctly across split surrogate pairs. These are local test-harness safety boundaries, not assertions about upstream SDK transport handling.

## Replay your own A2UI v0.9 capture

Save a local UTF-8 JSONL transcript with **one A2UI message per line and a final newline**. The `createSurface` event can use the published catalog ID or `__BASIC_CATALOG__` placeholder as shown in the included sample.

```bash
node src/replay-file.mjs --input fixtures/lifecycle-v09.jsonl
node src/replay-file.mjs --input fixtures/lifecycle-v09.jsonl --out out/my-replay.json
node src/replay-file.mjs --input fixtures/lifecycle-v09.jsonl --verify-chunks
```

Use `--verify-chunks` to replay the same local capture through the real SDK at 1, 7, 57 and full-buffer **UTF-8 byte** chunk boundaries (including splits inside Unicode code points). It compares every observable lifecycle snapshot with the ordinary replay, exports `chunkTrials` and `allChunksMatch`, and exits nonzero instead of writing a report if the replay differs. To keep one-byte replay bounded, verification is opt-in and limited to captures of 512 KiB; ordinary capture replay still accepts up to 4 MiB. The test harness parses complete JSONL frames from chunks; it does not prove the published SDK itself accepts streaming network byte chunks.

The offline report includes a content SHA-256, event count and per-event component/data-model state from the **real pinned `@a2ui/web_core@0.15.0` MessageProcessor**. It does not perform browser rendering, trigger an agent or certify protocol conformance. Unsupported or malformed streams fail with a nonzero exit code; no report is written on replay failure. Existing output files are never overwritten, to avoid presenting stale evidence as a fresh run.

Capture size is capped at 4 MiB, raw lines at 256 KiB and frames (including blank lines) at 10,000; malformed UTF-8 and non-newline-terminated input are rejected. **Reports reproduce captured data-model values, potentially including private information.** Keep real customer traces local and review or redact them before sharing CI artifacts.

## Compare two private captures without intermediate reports

For a local structural regression check between two private A2UI v0.9 JSONL captures, run:

```bash
node src/summary-compare.mjs --before-capture old.jsonl --after-capture new.jsonl --strict --out out/structural-diff.json
```

Both inputs are replayed separately by the pinned published headless SDK in bounded child processes. Only fixed lifecycle-operation names and per-event state/action **counts** are compared. No intermediate replay or summary report is saved, and existing output files are never overwritten. Add `--verify-chunks` to verify both captures at bounded UTF-8 byte boundaries. A matching observed structure returns 0, drift returns 1 with `--strict`, and malformed inputs return 2. Model-value changes alone can MATCH: this is **not** value parity, evidence of browser behavior, or guaranteed anonymization. Keep private captures local and review structural metadata before publishing.

## Compare real Chromium replay evidence offline

After two successful real-browser runs using the **same fixture**, compare their JSON traces before and after a deliberate published SDK or application update:

```bash
node src/browser-trace-compare.mjs --before before/react-browser-trace.json --after after/react-browser-trace.json
node src/browser-trace-compare.mjs --before before/react-browser-trace.json --after after/react-browser-trace.json --strict --json --out out/browser-comparison.json
node src/browser-trace-compare.mjs --before before/react-browser-trace.json --after after/react-browser-trace.json --before-png before/react-browser.png --after-png after/react-browser.png --strict --json
node src/browser-trace-compare.mjs --before before/react-browser-trace.json --after after/react-browser-trace.json --markdown --strict --out out/browser-review.md
```

The comparator checks ordered **browser checkpoints, emitted agent actions, runtime errors, console errors, accessible-name findings, optional PNG screenshot SHA-256 and the replay pass flag**. New real-Chromium traces bind the screenshot PNG bytes to the trace digest, making screenshot-only byte changes report DRIFT even when logged Text and actions match. A mixed legacy/new pair without both digests is not a match; two old traces remain comparable with `visualEvidence: legacy-unavailable`. PNG-byte differences are not perceptual/pixel-level diffs, and the screenshot is captured at a mounted-surface checkpoint, not at every subsequent action. It records pinned versions separately: a version change alone is *not* a behavior regression. Input must be a schema-v1 Chromium trace with the same fixture SHA-256 **and the same rendering harness**. Missing or different harness provenance, malformed package versions, action/error/accessibility records, mismatched fixtures, and invalid JSON are rejected (exit 2), not silently reported as a match. Source trace files are never modified; --out refuses to overwrite an existing report. The JSON summary lists changed array indices and counts without embedding potentially private action contexts (the first 100 indices per category are shown). Each input is capped at 8 MiB. `--strict` exits 1 on drift or unhealthy candidate and 2 on invalid or incomparable evidence.

For pull-request reviews, opt into `--markdown` to produce a short human-readable report containing the MATCH/DRIFT outcome, candidate health, pinned SDK versions, before/after counts and changed indices per evidence category, and PNG verification status. It deliberately excludes raw action contexts, DOM text, console error contents and local paths. `--markdown` and `--json` are mutually exclusive; `--out` emits Markdown when selected (and still refuses overwrites). `--strict` retains exit 0 for match, 1 for drift and 2 for invalid evidence. A readable report is not a substitute for the original JSON trace or actual browser evidence.

The optional **paired `--before-png` and `--after-png` flags** verify the stored screenshot files against their traces' recorded SHA-256. Both digests must be present, both files must be regular files (not symlinks), and each PNG must pass the same bounded structural preflight as the browser-evidence publisher (signature, chunk CRCs, image-data framing and complete end marker, with a 32 MiB file limit). A modified, missing or structurally invalid screenshot fails closed with exit 2 without echoing its path or contents; JSON-only comparisons still work and report `pngArtifactsVerified: false`. The flag checks integrity of saved bytes against a trace, **not** that the PNG is perceptually equivalent, safely decoded, independently attested, or unmodified together with its JSON report.

This is a reproducible **local trace-diff tool**, not browser execution, an attestation that a trace is authentic, or official A2UI conformance. Generate both traces through the real Chromium harness separately, and keep any customer captures and artifacts private unless reviewed and redacted.

## Integration handoff and dependency security

Automated PR integration is defined in docs/INTEGRATION.md. At the exact final verified PR head, include one line in the PR BODY: MERGER_HANDOFF: AKzar1el/a2ui-compat-lab@<full head SHA>. The A2UI-only GitHub Actions merger accepts only source/test/docs changes with fully green exact-head and main CI. Packages, lockfiles, workflows and security policies require owner review; never bypass this restriction. The separate shared fleet merger remains untouched.

A2UI SDK 0.14/0.15 currently depends on Zod 3.25.76 with an unresolved HIGH advisory. See SECURITY.md. npm audit gate discloses it and permits the owner-authorized, trusted-local-testing-only exception until 2026-12-14 00:00 UTC (exclusive); any new vulnerability fails CI. No automatic renewal or public untrusted deployment is authorized.
