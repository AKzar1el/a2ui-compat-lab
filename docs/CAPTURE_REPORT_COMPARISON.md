# Compare two observations of the same A2UI JSONL capture

This is an offline, value-redacting *state comparison* for the existing published-SDK v0.9 capture replay reports. It is not a second JSON Schema conformance checker and does not claim to test a browser, multiple SDKs automatically, or a novel upstream defect.

Generate reports from the **same capture bytes** using each candidate pinned SDK / harness installation:

```sh
node src/replay-file.mjs --input capture.jsonl --out before.json
# Repeat in the separately pinned candidate environment for after.json.
node src/capture-compare-cli.mjs --before before.json --after after.json --strict --json
```

The comparison requires matching SHA-256, byte length, protocol and event count. It rejects mismatched captures rather than mislabeling input differences as SDK regressions. For each event it checks the observable surface ID, existence, component ID list/order, data model and emitted-action count. It reports **only step indices and changed field names**, never data values or action payloads. Differences exit with status 1 when `--strict` is set; malformed or unrelated reports exit 2; matches exit 0.

Malformed JSON is refused with a generic error rather than the JavaScript parser's original message, which can contain fragments of input. This also applies to `--actions` mode.

The raw input capture and per-SDK replay reports **can contain confidential data**. Keep them local, private, and out of public CI artifacts. The comparison output is intentionally much narrower, but still includes the input SHA-256, implementation names and event count. It does not prove two SDKs accept the same set of *different* inputs or that their browser DOM output matches.

The regression tests run the committed five-event fixture through the actual installed published A2UI SDK and then use **synthetic mutations** to prove field-level drift detection, input integrity checks and privacy of the comparison output. They do not represent a newly observed published-SDK disagreement.

## Compare actual headless Button event traces

Message-only JSONL replay does **not** click any UI controls, so its action
counts normally remain zero. For actual published-SDK Button action fidelity,
compare the existing `replay-action-report.mjs` output from two pinned SDK
installations:

```sh
node src/replay-action-report.mjs > before-actions.json
# Repeat using the separately pinned candidate SDK installation.
node src/replay-action-report.mjs > after-actions.json
node src/capture-compare-cli.mjs --actions --before before-actions.json --after after-actions.json --strict --json
```

The `--actions` mode verifies identical fixture SHA-256 and replay step count,
valid complete deterministic traces, every observable snapshot, and **complete
outbound actions** including routing and context (not just action counts).
It reports only changed step fields and action indices; the output never
includes captured action payloads or data values. Input action reports are
**not redacted** and must remain private. The action fixture runner uses the
actual published MessageProcessor/GenericBinder; it is headless and does not
establish browser-DOM parity or a new upstream defect. The test mutates
reports synthetically after an actual pinned-SDK replay.


## Save a redacted Markdown review artifact

The CLI can emit a human-readable, value-redacted review note for use in an
issue or pull-request review without uploading the private input captures:

```sh
node src/capture-compare-cli.mjs --before before.json --after after.json --markdown --strict --out out/capture-review.md
node src/capture-compare-cli.mjs --actions --before before-actions.json --after after-actions.json --markdown --strict --out out/action-review.md
```

Markdown contains the match/drift decision, step counts, changed step indices,
field names and changed action indices (bounded to 100 per category). It omits
captured values, full action contexts and untrusted implementation descriptions.
Use `--json` instead for complete machine-readable indices; `--markdown` and `--json` are mutually exclusive.

`--out` creates a fresh file exclusively, including parent directories,
and refuses to overwrite existing files, symlinks or input reports. It writes a
drifting comparison before returning exit **1** with `--strict`; invalid inputs
or failed writes return **2** without emitting a new report. A matching report
returns **0**. Missing-file and output errors omit absolute paths.

Only publish the redacted review artifact after checking its contents. It still
reveals a capture digest (JSON mode only), comparison shape, step counts and
which fields changed; the raw captures and full replay reports must remain
private. This is an application workflow aid, not evidence of new published-SDK
defects, browser behavior or external adoption.

## Implementation identifier safety

A replay report's `implementation` is producer-controlled text, not trusted
package provenance. Comparison **text and JSON** outputs retain only a bounded,
well-formed published `@a2ui/web_core@x.y.z` label (optionally followed by the
literal `MessageProcessor` role). Any other identifier is displayed as
`unverified implementation`, preventing arbitrary report metadata, terminal
escapes or embedded newlines from leaking into CI output and shared review
summaries. Markdown continues to omit the identifier entirely. Normalization
does **not** authenticate the installed SDK or prove any report was generated
by that version; inspect your pinned environment separately.

## Share a value-free single-capture summary (2026-11-11)

The complete `replay-file.mjs` JSON trace includes **raw data-model values** and
component/surface IDs. For a developer triage note that does not copy those values:

```sh
node src/replay-file.mjs --input capture.jsonl --summary --out out/summary.json
node src/replay-file.mjs --input capture.jsonl --summary --verify-chunks --out out/verified-summary.json
```

`--summary` returns JSON with `schemaVersion`, `kind`, `protocol`, total
`events`, a `chunksVerified` boolean and ordered `steps`. Each step has only
an index, a fixed allowlisted `operation` (or `unclassified` for unknown/ambiguous
messages), `surfacePresent`, `componentCount`, cumulative `actionCount`,
and per-step `actionsEmitted`. This makes message ordering and action changes
inspectable without publishing user-controlled event keys or values.
The summary omits raw action/model values, surface and component IDs, producer
implementation strings, capture bytes and SHA-256. `chunksVerified: false`
means verification was **not run**, not that a mismatch was observed.

This is an **opt-in, local-only structural summary**, not an anonymization
certificate: event counts and patterns may disclose private workflow details.
Inspect before sharing, keep the input capture/private full report local, and
use the separate two-report comparator to detect actual cross-SDK drift.
Without `--summary`, full-report behavior is unchanged. Existing input-size
and chunk-verification limits, path-free diagnostics and exclusive `--out`
creation remain in force.

## Compare privacy-reduced workflow structures (2026-11-11)

Use `src/summary-compare.mjs` to compare the **structure** of two
`replay-file --summary` outputs without retaining private full replay reports:

```sh
node src/summary-compare.mjs --before before-summary.json --after after-summary.json --strict --out structural-diff.json
```

Alternatively, compare a saved safe baseline against a fresh private JSONL
capture without saving a second summary:

```sh
node src/summary-compare.mjs --before before-summary.json --after-capture private-new.jsonl --strict --out structural-diff.json
```

### Compare two private JSONL captures directly

When neither side has a saved structural baseline, the same CLI accepts two private
A2UI v0.9 captures, eliminating both intermediate summary files:

```sh
node src/summary-compare.mjs --before-capture previous.jsonl --after-capture candidate.jsonl --strict --out out/structural-diff.json
node src/summary-compare.mjs --before-capture previous.jsonl --after-capture candidate.jsonl --verify-chunks --strict
```

Each input is independently replayed by the actual pinned published headless SDK
in a bounded shell-free child. Only its exact allowlisted safe summary reaches
the comparator; the source files and raw-value reports are not written or
included in errors. A saved `--before` summary may still be compared against
a new `--after-capture` capture, and vice versa. Exactly one input type is
required for **each** side (`--before` versus `--before-capture`, and
`--after` versus `--after-capture`). The optional `--verify-chunks`
verifies every supplied raw-capture side; without it, neither side is falsely
labeled verified.

Tests exercise actual published A2UI v0.9 replay: changing private model
values without changing structure MATCHES by design, an additional valid
lifecycle update DRIFTS, malformed private captures fail without showing the
path/contents, and no intermediate artifacts are created. This is not
same-input SDK equivalence, value-level validation, browser execution or
anonymization; event ordering and counts can still be sensitive.

The `--after-capture` path is replayed by the existing pinned published
v0.9 SDK capture CLI in a bounded shell-free child process, emitting only its
allowlisted safe summary in memory. Use `--verify-chunks` with this mode if
you want the same bounded UTF-8 transport verification as the baseline.
`--after` and `--after-capture` are mutually exclusive. Input and processing
errors do not disclose file paths or capture contents; a failed comparison does
not write a report. This command is headless, not Chromium/UI replay.

The offline CLI accepts only the exact allowlisted `a2ui-capture-safe-summary`
schema (v0.9), bounded to 10,000 steps and a 4 MiB input file. It validates
consecutive indices, cumulative action-count monotonicity and exact action deltas,
then reports changing protocol operation labels, surface presence, component counts,
cumulative and per-step action counts, inserted/removed steps and whether byte-chunk
verification coverage changed. Up to 100 changed step indices are included; the
remaining count is reported without copying their inputs. Unknown keys, malformed
input, invalid UTF-8 and inconsistent counters are refused with path-free errors.

`--strict` exits 1 for structural drift; invalid inputs or output errors exit 2;
otherwise it exits 0. An optional `--out` writes only to a fresh file and
never overwrites evidence. The output has no raw model values, surface/component
IDs, capture digests or implementation descriptions.

**Interpretation:** this is not same-capture SDK parity testing. Two entirely
different captures can produce identical structural summaries, and a changed
model value with unchanged structure will not count as drift. Treat a MATCH as
equivalent **observed shape only**. Counts, operation sequences and timing order
can still be sensitive workflow metadata; review before sharing.

### Compare saved WebSocket server frames without Chromium

A developer with saved server-to-client frames can run the same structural
gate using only the root pinned published core SDK. For a public synthetic
example (five lifecycle messages and two status frames), run from the lab root:

```sh
npm ci --ignore-scripts --no-audit --no-fund
node src/summary-compare.mjs --before-capture fixtures/lifecycle-v09.jsonl --after-capture examples/consumer-ci/websocket-v091.jsonl --after-format websocket-frames --after-accept-v091 --verify-chunks --compare-surface-targets --strict
```

Expected exit 0: MATCH, five events on each side, verified chunks and keyed
surface routing compared. Status frames are excluded. Replace the public
paths with your private captures; use '--before-format websocket-frames'
when the baseline is also wrapped, and explicitly opt in to v0.9.1 on each
wrapped side independently. An unaccepted version, malformed frame or
unsupported format returns exit 2 from the comparator with a redacted
diagnostic; a structural drift returns exit 1 under '--strict'.

The server-frame import shares the browser validator's bounded, strict
JSONL decoder (512 KiB, 64 KiB per frame, at most 100 messages and 202 total
frames). Only explicit A2UI and thinking/idle status frames are accepted;
bidirectional action transcripts and arbitrary wrappers are not supported.
The import is in memory and accepts v0.9.1 only by normalizing its version
to the existing v0.9 replay lane. Chunk verification covers the normalized
A2UI JSONL, not original WebSocket wire bytes. This is a structural gate,
not native v0.9.1 support, value-level parity, a network test or a renderer
result. Raw values, IDs, capture paths and keyed digests are never emitted
by the structural comparator. Review metadata before sharing; use the
Chromium comparator for observed rendering and interaction evidence.

### Produce a CI-ready structural report bundle

For a reviewable headless gate, add `--report-dir` to the same comparison:

```sh
node src/summary-compare.mjs --before-capture fixtures/lifecycle-v09.jsonl --after-capture examples/consumer-ci/websocket-v091.jsonl --after-format websocket-frames --after-accept-v091 --verify-chunks --compare-surface-targets --strict --report-dir out/headless-review
```

A single replay pair writes `comparison.json` (unchanged JSON contract),
`comparison.md` (event indices, fixed changed-field labels, verification
coverage and surface-routing comparison status) and `comparison.xml` (one
JUnit structural assertion). The public sample matches and exits 0. Drift
writes all three reports before exit 1 under `--strict`; the JUnit assertion
records drift even without that flag. Invalid input exits 2 without creating
a report directory. Output errors also exit 2; partial files from an IO
failure are retained for inspection. Use a new directory each time;
`--report-dir` and `--out` cannot be combined. Default stdout JSON is unchanged.

Publish only reviewed reports, preferably opt-in, because event counts and
ordering can reveal workflow structure. Never publish raw captures. These
artifacts do not establish rendered UI, action-value or native v0.9.1 parity.

For a copyable, manual consumer CI recipe with matching and drifting public
WebSocket fixtures, see the [headless structural CI starter](../examples/headless-structural-ci/README.md).
