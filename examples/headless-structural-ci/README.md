# Headless structural compatibility CI starter

Use a saved v0.9 JSONL baseline and a candidate saved WebSocket server-frame
capture to gate observed workflow shape without starting Chromium. The root
pinned published core SDK compares both captures in one invocation and writes
JSON, Markdown and JUnit together. This is a local-first developer tool, not
native v0.9.1 support, full SDK equivalence, rendered UI or action-value parity.

## Try both outcomes locally

From the Lab root with Node.js 22, review [SECURITY.md](../../SECURITY.md)
and your own security controls. Run the native strict dependency audit before
installing the pinned root dependencies. The audit needs npm registry access;
stop if it fails. The actual replay is offline after pinned installation:

```sh
node scripts/security-audit.mjs --strict
npm ci --ignore-scripts --no-audit --no-fund
node src/summary-compare.mjs --before-capture fixtures/lifecycle-v09.jsonl --after-capture examples/consumer-ci/websocket-v091.jsonl --after-format websocket-frames --after-accept-v091 --verify-chunks --compare-surface-targets --strict --report-dir out/headless-match
node src/summary-compare.mjs --before-capture fixtures/lifecycle-v09.jsonl --after-capture examples/headless-structural-ci/drift-v091.jsonl --after-format websocket-frames --after-accept-v091 --verify-chunks --compare-surface-targets --strict --report-dir out/headless-drift
```

The public matching capture has five A2UI events; the public drift fixture
adds one valid data-model update before deletion. Status frames are excluded.

| Result | Exit | Evidence |
| --- | --- | --- |
| Match (5 versus 5 events) | 0 | All three files; JUnit zero failures |
| Structural drift (5 versus 6 events) | 1 | All three files; JUnit one failure |
| Invalid/missing capture, conflicting options or failed output | 2 | No qualified report bundle |

Inspect `comparison.md` for changed event indices and fixed field labels,
`comparison.json` for machine-readable metadata and `comparison.xml` for
a single structural assertion. The drift is intentionally constructed, not
an observed upstream defect. Use fresh output directories every run. Failed
IO may leave partial files for local diagnosis; do not treat them as evidence.

## Adapt the manual CI recipe

Copy [workflow.yml](workflow.yml) into your own repository under
`.github/workflows/a2ui-headless-structure.yml`. It is not an enabled Lab
workflow. Replace the two paths with captures produced by your trusted
application process; the example fails closed when they are missing.
For a bare JSONL candidate remove the WebSocket format flag and, if its version
is v0.9, the explicit v0.9.1 opt-in. For a wrapped baseline use
`--before-format websocket-frames` and, only when applicable,
`--before-accept-v091`. Do not guess the format or protocol.
The explicit v0.9.1 opt-in normalizes messages to the pinned v0.9 replay lane;
chunk checks cover normalized JSONL rather than WebSocket wire bytes.

The template pins an immutable Lab main revision with verified CI. It runs
the Lab's native strict audit of both lockfiles before installing only the
root SDK. Registry unavailability, an unexpected advisory or expiry of the
trusted-local Zod 3 exception at 2026-12-14 00:00 UTC (exclusive) while the
advisory remains reported stops the job before SDK installation or replay.
Do not remove the audit or override dependencies to make the gate pass.
After qualification it uses one strict command for all three artifacts. It does not activate Buttons, launch Chromium or open a
WebSocket connection. Exit 1 fails the job while preserving the complete
bundle; exit 2 does not qualify an artifact. Default behavior is no upload.
Enable the repository Actions variable `A2UI_SHARE_HEADLESS_METADATA=true`
only after reviewing what metadata may be shared. The opt-in uploads only
the three comparison files for one day, never input captures or partial
bundles. JUnit ingestion is a separate CI-platform configuration.

**Privacy and security:** event counts, ordering and routing-comparison
results can reveal workflow structure even without model values, identifiers
or raw digests. Use trusted captures and private runner/evidence storage as
appropriate. The pinned SDK still uses Zod 3.25.76 under the Lab's temporary
trusted-local exception; a green comparison is not a clean dependency audit.
Review the current security policy and your own gates before running this
recipe; do not use it to bypass the Lab exception's expiry or deploy against
arbitrary untrusted input. Review the pinned Lab and Actions revisions before
adopting or updating the template. Normal GitHub Actions minute allowances
apply; no paid API or inference service is required.

See [capture report comparison](../../docs/CAPTURE_REPORT_COMPARISON.md) for
limits and the [browser starter](../consumer-ci/README.md) when visible
rendering, focus or interaction evidence is required.
