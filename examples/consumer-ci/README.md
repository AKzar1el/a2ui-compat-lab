# Real Chromium CI starter for an A2UI consumer

This is a **copyable integration recipe**, not a hosted service or official
A2UI conformance certificate. It uses the pinned published React/core 0.14
renderer to replay developer-owned v0.9 JSONL captures. It is designed to fail CI on changed observed error boundaries, on *either*
replay showing an observed failure, **or on changed visible Text, Button geometry or keyboard Tab reachability** even when
both captures replay without errors. The replay-health, rendered-Text, Button-geometry and Tab-focus checks share **one pair of Chromium replays**, using transient keyed comparisons. No check activates Buttons.

## Check your consumer SDK lane before copying this workflow

The browser starter validates the **published React/core 0.14.0 pair and
v0.9 captures only**. An external A2UI v1.0 consumer, for example the public
[Kaltura A2UI catalog](https://github.com/kaltura/kaltura-a2ui-components/blob/main/package.json)
which declares `@a2ui/react@^0.15.0` and `@a2ui/web_core@^0.15.0`,
is **outside this tested lane**. A green test here does not validate
Kaltura or any other 0.15 renderer.

Use the offline, no-install manifest preflight from a fresh lab checkout
before adapting the copied workflow:

```sh
node src/consumer-version-preflight.mjs --manifest /path/to/your/package.json --protocol v0.9
```

For npm applications with a root `package-lock.json` (v2/v3), opt into the
stronger **offline lockfile metadata cross-check**:

```sh
node src/consumer-version-preflight.mjs --manifest /path/to/your/package.json --lockfile /path/to/your/package-lock.json --protocol v0.9
```

With `--lockfile`, exit 0 additionally requires the root lockfile's A2UI
declarations to match the manifest and its direct
`node_modules/@a2ui/react` and `node_modules/@a2ui/web_core` records to
both say version `0.14.0` (not symlinked, and any recorded package name must
match the expected SDK). A stale lockfile, missing direct
package record, unsupported npm lockfile v1, or workspace-only lockfile
fails closed with exit 1. Malformed/oversized lockfile input fails with
exit 2. Package names, paths, resolution URLs and private manifest values
never appear in the fixed-label report; the input lockfile is not uploaded.
For a verified root/workspace whose SDK records do not match, the JSON
`lockfileCheck.sdkRecords` field identifies **both** packages (`react` and
`webCore`) using fixed labels: `missing_record`, `invalid_record`,
`unexpected_version`, `linked_or_invalid_link`, `package_name_mismatch` or
`exact_version_record`. This helps locate the dependency to inspect without
disclosing a private package identity, version string or workspace path.
Inspect the nearest lockfile record, not a healthy hoisted fallback; the
diagnostic does not fetch packages or authenticate installed files.

Without a workspace selector, this check applies to the **root npm application**.
For an explicit npm v2/v3 workspace, pass the workspace manifest, the **root**
lockfile and an exact lockfile package path, such as `packages/app`:

```sh
node src/consumer-version-preflight.mjs --manifest packages/app/package.json --lockfile package-lock.json --protocol v0.9 --workspace packages/app
```

Both modes check metadata, not actual installed files, npm peer
resolution, browser-loaded code or capture contents. It makes no new
claims about 0.15/v1.0 compatibility.

Give the *real target application's* manifest and the **actual** capture
protocol, not a guessed v0.9 value to make CI pass. Without `--lockfile`, this tool checks
manifest declarations only: 0 means both SDKs are explicitly pinned to
0.14.0 and the declared protocol is v0.9; 1 means unsupported or
unverifiable and requires review; 2 means invalid input. It emits a
fixed-label JSON diagnostic without manifest values or paths. A caret
range, transitive-only dependency, conflicting peer declaration, 0.15
SDK, or v1.0 protocol cannot receive a false passing verdict.

**Passing is only permission to attempt a real browser comparison**, not
proof of the installed package graph, generated capture or third-party
compatibility. The immutable-pinned [workflow](workflow.yml) now requires
this metadata check with a real npm v2/v3 lockfile before any installation.
Run the standalone command for an offline diagnosis first. In particular,
do not force Zod4 or npm peer-dependency overrides to make an unsupported
pair appear compatible. No registry calls or paid services are involved in
the metadata preflight.

## Run a verified consumer-lane gate in the same Chromium command (opt-in)

Instead of trusting a separate preflight invocation, the private Chromium
comparator also accepts the existing offline manifest/protocol check directly:

```sh
node src/browser-capture-error-boundary-compare.mjs \
  --before-capture old-private.jsonl --after-capture new-private.jsonl \
  --consumer-manifest /path/to/app/package.json --consumer-protocol v0.9 \
  --consumer-lockfile /path/to/app/package-lock.json \
  --require-no-observed-failures --compare-rendered-text --strict \
  --report-dir out/consumer-lane-reviewed
```

For a named npm workspace, add `--consumer-workspace packages/app` to the
same Chromium comparison command, supply its manifest as `--consumer-manifest`,
and retain the monorepo root lockfile as `--consumer-lockfile`. The gate then
checks the workspace link and nearest-first SDK lockfile records **before**
launching either Chromium replay. Wrong workspace links or shadowed SDK versions
fail closed with fixed reason labels.

Supply your own **actual** application manifest, capture protocol and private
capture paths. `--consumer-manifest` and `--consumer-protocol` must be used
together. `--consumer-lockfile` is optional and requires both; it accepts only
an npm v2/v3 root lockfile. `--consumer-workspace` additionally requires
`--consumer-lockfile` and cannot be used alone. An unsupported declared SDK/protocol lane returns
exit **1** with a fixed reason and **does not launch Chromium or write a report**.
Unreadable or malformed private metadata, incomplete flags and invalid
capture inputs return exit **2** without revealing input data or paths.
Passing the declaration gate does **not** authenticate installed dependencies,
prove the capture's true protocol or validate a 0.15/v1.0 third-party renderer.

The manually copied `workflow.yml` invokes the same gate with the application
manifest, root lockfile, optional workspace selector and explicitly supplied
capture protocol. This repeats the lightweight check immediately before
replay, so a changed manifest or lockfile cannot silently bypass the gate.
Review and adapt those paths to your actual application; a green declaration
gate is still not installed-byte or capture-protocol attestation.

## Verify the local demo first

From the repository root, install the isolated renderer dependencies and
Chromium once (no API keys or inference services):

```sh
cd renderer-react
npm ci --ignore-scripts --no-audit --no-fund
npx playwright install chromium
cd ..
```

The committed before capture is `fixtures/lifecycle-v09.jsonl`. The public,
synthetic candidate at `examples/consumer-ci/after.jsonl` changes a Text
value at event index 2, without changing the structure. The **rendered-text**
comparison should detect this real React/Chromium UI drift:

```sh
node src/browser-capture-summary-compare.mjs --before-capture fixtures/lifecycle-v09.jsonl --after-capture examples/consumer-ci/after.jsonl --compare-rendered-text --strict --out out/consumer-text-demo.json
```

Expected result: exit **1** with `renderedTextParity: "drift"` and
`firstDifferentRenderedTextEventIndex: 2`. This nonzero exit is an
intentional regression demonstration, not proof of a renderer defect.
Use a fresh output path for subsequent runs: the tool refuses overwrite.

For a **combined one-pair replay-health and rendered-Text CI gate**, generate
JSON, Markdown and JUnit in one new directory:

```sh
node src/browser-capture-error-boundary-compare.mjs --before-capture fixtures/lifecycle-v09.jsonl --after-capture examples/consumer-ci/after.jsonl --require-no-observed-failures --compare-rendered-text --compare-button-geometry --compare-button-focus --strict --report-dir out/consumer-one-pair-demo
```

Expected result: exit **1** because Text drift is observed at event 2, although
both replays have **no observed failures**. The combined `comparison.json`
includes `observedFailuresAbsent: true`, `renderedTextParity: "drift"`, and
`firstDifferentRenderedTextEventIndex: 2`. The combined JUnit file
`comparison.xml` fails its rendered-Text assertion without a second Chromium
pair. Geometry and Tab-focus reachability are also measured, but the Text-only
fixture contains no Button, so these assertions here are baseline controls. If either replay fails,
Text, Button geometry and Tab-focus parity are reported as **unavailable**, not
misleadingly marked matching; strict failure policy remains enforced.
A malformed capture or output collision exits **2**. An existing report
directory is never overwritten. Transient HMACs stay inside the comparator
and its child processes and are not saved with reports.

For a real layout-only regression, compare the public Column-versus-Row pair.
The Button moves in the published React/Chromium renderer even though event
counts and observed replay health match. No Button action is activated:

```sh
node src/browser-capture-error-boundary-compare.mjs --before-capture examples/consumer-ci/geometry-before.jsonl --after-capture examples/consumer-ci/geometry-after.jsonl --require-no-observed-failures --compare-button-geometry --compare-button-focus --strict --report-dir out/consumer-geometry-demo
```

Expected exit **1** with `observedFailuresAbsent: true`,
`buttonGeometryParity: "drift"` and
`firstDifferentButtonGeometryEventIndex: 1`. Reports never include raw
coordinates, private labels or reusable digests. Geometry is quantized
to CSS pixels at a fixed Chromium viewport; the same pass also samples real
keyboard Tab reachability without activating Buttons. This is **not** screenshot
or cross-browser pixel parity, and its measurement overhead is unbenchmarked.

### Compare saved WebSocket server frames

A capture saved by a WebSocket producer may wrap each A2UI message in a
server frame rather than bare JSONL. The public synthetic
[`websocket-v091.jsonl`](websocket-v091.jsonl) fixture wraps the same five
lifecycle events as the existing v0.9 fixture and includes two status frames.
Compare the two without a separate conversion step:

```sh
node src/browser-capture-error-boundary-compare.mjs \
  --before-capture fixtures/lifecycle-v09.jsonl \
  --after-capture examples/consumer-ci/websocket-v091.jsonl \
  --after-input-format websocket-frames --after-accept-v091 \
  --require-no-observed-failures --compare-rendered-text --strict
```

Expected exit **0**, five A2UI events on each side, no observed failures and
`renderedTextParity: "match"`. Set `--before-input-format websocket-frames`
when the baseline is also a server-frame capture. Version acceptance is
independent for each side (`--before-accept-v091` / `--after-accept-v091`),
including bare JSONL; without the appropriate opt-in a v0.9.1 capture is
rejected with exit **2**, not a renderer regression. The existing pinned
v0.9 renderer normalizes explicitly accepted v0.9.1 messages, and the report
continues to identify its actual v0.9 lane. This is not a native v0.9.1 SDK
or WebSocket transport test. Status frames do not count as A2UI events;
bidirectional action transcripts and arbitrary frame formats are unsupported
in first-error mode. The optional consumer SDK/protocol declaration gate is
unchanged. No network connection or application backend is opened.

All public demonstration scenarios run in the existing `react-browser` CI job using the published
renderer, not a mocked DOM or unverified example command.

## Adapt the GitHub Actions recipe

The template is [`workflow.yml`](workflow.yml). Copy it into **your**
repository under `.github/workflows/a2ui-compare.yml` and review its
contents. It is deliberately **manual** (`workflow_dispatch`) until you
supply trusted capture generation. Replace `ci/a2ui-before.jsonl` and
`ci/a2ui-after.jsonl` with paths produced by your application's own
capture step. The example does not invent capture tooling and will fail
closed when those files are missing.

The workflow checks out the lab at an **immutable, CI-verified main revision**.
Set the job's `CONSUMER_MANIFEST` and `CONSUMER_LOCKFILE` to your real npm
application files. For a named workspace, set `CONSUMER_WORKSPACE` (for
example `packages/app`) and use its manifest plus the root lockfile. On manual
dispatch, supply the actual `consumer_protocol` of the saved captures; there is
no default. Unsupported metadata/protocol exits 1; invalid or missing files
exit 2. Either stops before dependencies or Chromium are installed.

The next step runs the Lab's native strict two-lockfile dependency audit.
This needs npm registry access and fails closed on new findings, unavailable
audit evidence, or expiry of the trusted-local Zod 3 exception at 2026-12-14
00:00 UTC (exclusive) while the advisory remains reported. See the
[security policy](../../SECURITY.md). A passing audit under the exception is
not a clean audit or permission to expose the harness to untrusted input.
Do not remove the audit or use peer overrides to force the example to run.
Only after those checks pass does the workflow install the isolated published
React/core dependencies and use a single
`--require-no-observed-failures --compare-rendered-text --compare-button-geometry --compare-button-focus --strict --report-dir`
comparison. Observed replay failures, rendered-Text drift, Button relocation or changed
Tab reachability fail CI. A disabled Button may become unreachable while
Text and structural counts stay identical; the real Chromium regression test
uses that exact case. Event indices and fixed parity labels are reported,
never private focus targets or reusable fingerprints.
It creates three combined reports with **one** Chromium pair; there is no
second rendered-Text JUnit file. Other UI properties (such as emitted action payload parity and complete accessibility behavior) are not covered by this starter.

By default, the workflow **does not** upload artifacts or add a GitHub step
summary. The generated JSON, Markdown and combined JUnit reports live only in the
runner's temporary directory. After you inspect your capture metadata and
decide publication is acceptable, explicitly set the repository Actions
variable `A2UI_SHARE_COMPARISON_METADATA=true` to enable a one-day
artifact and step summary. The optional artifact also includes the Text
parity assertion inside the combined JUnit report; the step summary shows
the combined health, Text, geometry and Tab-focus Markdown.
Never upload the raw JSONL captures.

Privacy-reduced is **not anonymous**: event counts, failure indices and
parity decisions can disclose workflow structure. Keep capture generation
private, review consumer permissions, and never expose raw model values,
identifiers, paths or secret-bearing action payloads. The example never
activates Buttons. The GitHub-hosted runner uses normal Actions minute
allowances, which can be metered for private repositories; check the
repository's free quota before enabling runs. No paid API or SaaS is needed.

The demo proves a runnable developer workflow, not third-party usage,
security clearance, user adoption or commercial revenue.
