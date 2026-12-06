# Evidence register (2026-11-07)

This register is intentionally explicit about reproductions, assumptions and what remains unproven.

## A. Real SDK differential validation

- Node: v22.22.2 (Windows x64), `@a2ui/web_core@0.15.0`, `ajv@8.17.1`.
- Python: `a2ui-core==0.5.0`, Python 3.13 with `jsonschema` supporting Draft 2020-12.
- 25 fixture inputs; A2UI TS vs JSON Schema: **9 unconditional disagreements**.
- Official Python A2UI Core vs TypeScript A2UI Core: **9 identical disagreements**.
- Cases previously documented upstream: `maxProperties`, `minProperties`, a root-level `not` example.
- Additional covered keywords: `dependentRequired`, `propertyNames`, valid `patternProperties` case, `dependentSchemas`, `if/then`, `contains`.
- A2UI TS accepts inputs the reference rejects for 8 of 9 cases; one valid input is rejected.
- Two format cases (`email`, `uuid`) are **not counted** because JSON Schema format assertions are opt-in.
- Source: https://github.com/a2ui-project/a2ui/issues/3998 (upstream acknowledges its shared suite does not cover the originally reported cases).
- Automated reproduction: `npm test`, `npm run scan:check`, `scripts/python_parity.py`.
- This study tests catalog-defined function schemas, not the full network RPC or renderer surface lifecycle.

## B. Published package graph regression

A clean throwaway npm manifest with the following direct dependencies was tested with strict peer resolution:

| Version pair | Result | Observation |
| --- | --- | --- |
| `@a2ui/react@0.14.0` + `@a2ui/web_core@0.14.0` | exit 0 | strict graph resolves |
| `@a2ui/react@0.15.0` + `@a2ui/web_core@0.15.0` | exit 1 | `npm ERESOLVE` |

The 0.15.0 React package depends on `@a2ui/markdown-it@^0.2.2`, whose 0.2.2 peer constraint is `@a2ui/web_core@^0.14.0`. The known stable prior pair is an experimental control, not proof that every old combination is supported.

Similar historical packaging failures: https://github.com/a2ui-project/a2ui/issues/1930 and https://github.com/a2ui-project/a2ui/issues/1766

Automated reproduction: `npm run probe:releases`. That command accesses the npm registry and may become stale as packages change; review any unexpected improvement or regression before editing the baseline.

On 2026-11-07, the two-case strict resolution probe was repeated on Windows x64 with Node v22.22.2 and npm 10.9.7 (45-second timeout per case): the pinned 0.14 pair exited 0 (`resolves`); the 0.15 pair exited 1 with authoritative `npm error code ERESOLVE` and the `@a2ui/markdown-it@0.2.2` / web_core `^0.14.0` peer constraint. The probe classifier now separates confirmed `ERESOLVE` from registry/network errors, runner timeouts, interrupted processes and other npm failures. Four additional offline unit tests cover those branches. A future registry failure must not be counted as confirmation of a known broken release.

## C. Competition and current bounds

- Official A2UI maintains an extensive conformance suite, Theater, Composer and SDK-specific tests: https://github.com/a2ui-project/a2ui
- The project's own issue tracker documents missing/partial tests and render-error recovery gaps: https://github.com/a2ui-project/a2ui/issues/3842 and https://github.com/a2ui-project/a2ui/issues/3993
- A baseline fix upstream may eliminate a specific fixture finding; our durable purpose must be *continuous released-version regression and integrated UI replay*.
- **No paying users, commercial demand, pixel-diff regression baseline, or complete multi-renderer browser replay has been validated.** A narrow React browser screenshot now exists; do not overstate its coverage.
- A2UI specification version labels are changing; pin exact package versions and surface protocol version in every report.

## D. Honest acceptance gates for pilot

1. CI runs clean with a real SDK, stable baseline and reference validator.
2. Optional real Python comparison runs and aligns on all 25 inputs.
3. Release matrix reproduces 0.14 vs 0.15 strict install difference.
4. A deterministic React v0.14 browser surface/action replay now exists; an independent novel renderer failure absent from upstream tests is still unproven.
5. Next: find at least one external developer or integration team for usability feedback.

## First headless lifecycle replay
The project also exercises the actual published A2UI v0.9 MessageProcessor with a five-event lifecycle (create surface, add components, initialize data, update data, delete surface). JSONL boundary fuzzing at 1/7/57 characters produces identical snapshots; malformed/incomplete lines fail closed. Run `npm run replay:demo` for a JSON trace in `out/replay.json`. This is not a browser or screenshot test.

## E. Offline review of observed SDK upgrades (2026-11-07)

The scan now resolves the installed `@a2ui/web_core` package's own version (its `package.json` is not a public export); the strict pinned baseline fails if the installed version differs, even if the set of divergent fixture IDs has not changed. `src/compare.mjs` compares two saved report-v1 scan artifacts and fails closed on malformed reports, fixture-set drift, changed JSON Schema reference decisions, different validator configuration, new/resolved discrepancies and changed SDK decisions (including otherwise non-divergent controls). Inputs and original baseline are never mutated.

The comparison regression tests include **synthetic** before/after version and decision changes, including a discrepancy reversing direction. These demonstrate classification and drift detection only, **not** a new defect or a measured difference in any unreleased SDK. The baseline remains on actual `@a2ui/web_core@0.15.0`; the existing real 25-case scan still finds nine discrepancies. Real Python `a2ui-core==0.5.0` parity remains covered by the separate CI step. Browser rendering and customer validation remain open milestones.

## E. Published core SDK Button action and state replay (2026-11-07)

- Added an offline scripted sequence that creates an A2UI v0.9 surface, resolves a Basic Catalog Button through the actual `ComponentContext` and `GenericBinder`, dispatches its event, updates the data model as a simulated agent response, and dispatches again.
- The first emitted `confirm-choice` event resolves `selection: alpha`, and the second resolves `selection: beta`, both with the real `sourceComponentId` and `surfaceId`. The harness removes only nondeterministic SDK-generated timestamps from its **comparison trace**.
- The JSON report records the installed `@a2ui/web_core` version, fixture SHA-256, seven snapshots, two emitted events, and equivalent outputs for 1/7/57-character JSONL chunks. Regression tests require failure for missing, deleted, and non-Button targets as well as malformed step envelopes.
- Run `npm run replay:actions` and inspect `out/action-replay.json`; `npm test` runs the same assertions without network access.
- **Limitations:** no React package, browser DOM rendering, pointer or keyboard event, screenshot, and no evidence of a new upstream bug. This is a step toward the independent real-renderer acceptance gate in issue #2, not its completion.

## E. Published React + core 0.14.0 browser regression (2026-11-07)

- **Dependency isolation:** A standalone `renderer-react/package-lock.json` strictly installs `@a2ui/react@0.14.0`, `@a2ui/web_core@0.14.0`, React/ReactDOM 19.2.0, Vite 7.1.12 and Playwright 1.56.1. This uses the known-installable 0.14 pair, not the broken React + core 0.15 peer graph, and leaves the root 0.15 SDK parity baseline unchanged.
- **Real DOM interaction:** Vite mounts the published React `A2uiSurface` and Basic Catalog custom elements in Chromium. The local v0.9 fixture creates a surface with a Text data binding and Button. A Playwright pointer click emits `confirm-choice` with `selection=alpha`; an agent `updateDataModel` changes visible Text to `beta`; a real keyboard Enter emits a second event with `selection=beta`. Deleting the surface removes the Button and another Enter emits no stale event. No browser page errors or reported surface errors were observed.
- **Reproducible evidence:** `npm test --prefix renderer-react` runs the browser and local server and writes `renderer-react/out/react-browser-trace.json` and `renderer-react/out/react-browser.png`. The trace records four integration checkpoints, two exact action payloads, published installed versions and fixture SHA-256. `npm run build --prefix renderer-react` validates bundling. CI has an independent browser job and artifact upload.
- **Limits:** one Chromium/React/v0.9/Button sequence and late-delete guard; no established novel upstream defect, full invalid-action recovery, Lit/Angular comparison, complete accessibility testing or React 0.15 support. npm and Chromium installation need network; browser test execution afterward uses no LLM, paid infrastructure or third-party HTTP calls.

## E. Headless rejection/recovery trace (2026-11-07)

- Target: published `@a2ui/web_core@0.15.0` v0.9 `MessageProcessor`, not a browser or React.
- A 13-message, two-live-surface fixture includes three observed SDK rejections: an update for an uncreated surface, a create with an unknown catalog, and a stale update after a surface was deleted. All ten other messages apply.
- After each rejected message, the harness snapshots all previously seen surface IDs and emitted-action count. In these tested cases there was **no observed state/action mutation**. Later valid messages update the surviving surface, and recreation of the deleted ID starts with fresh components/data. This does not prove that all SDK internal state is unchanged.
- Per-event status, error origin and public surface state are exported via `npm run replay:recovery` to `out/recovery.json`; CI checks rejection positions and verifies identical snapshots at 1/7/57/full JSONL chunk sizes.
- This is application-level fault containment on a published SDK. It is not a claim of a new A2UI bug or an integrated browser-renderer recovery test. React failure injection and cross-renderer parity remain open.

## Transport-level UTF-8 byte chunk replay
The original `parseJsonLines` accepts JavaScript text chunks, not raw transport bytes (a `Buffer` was rejected with `TypeError: JSONL chunks must be strings`). The separate `parseJsonLinesBytes` now accepts published-SDK replay events split at arbitrary byte offsets, including inside UTF-8 code points. Decoding is strict/fatal, with enforced per-line byte and total message limits; invalid UTF-8, incomplete final lines, and oversized lines fail closed rather than silently changing data.

The localized fixture uses `Čebelica 🌍`, `こんにちは`, and `Здраво 👋`; six byte chunk sizes (1, 2, 3, 7, 57, full buffer) replay to identical actual `@a2ui/web_core@0.15.0` v0.9 MessageProcessor snapshots. `npm test` covers invalid inputs and resource boundaries; `npm run replay:demo` writes `out/replay.json` with byte-boundary trials for GitHub CI artifact inspection. This closes a limitation in **this project's test harness**; it does not establish a defect in the upstream SDK or prove browser renderer recovery.

## Text JSONL replay resource limits
Before hardening, `parseJsonLines` accepted a 2,060-byte newline-terminated JSONL frame under `maxLineBytes: 32` when 2,048 trailing spaces were trimmed before size validation. The affected parser is **our own harness**, not an upstream SDK vulnerability. The bounded parser now accounts for untrimmed UTF-8 line bytes as input arrives, including cross-chunk surrogate pairs and CRLF, and rejects more than `maxMessages` (default 10,000). Unit regressions confirm the original single-chunk and multi-chunk bypass is rejected, while published-SDK lifecycle snapshots remain identical. Tests run offline with `npm test`.

## Local captured-session replay
A standalone `src/replay-file.mjs --input capture.jsonl [--out report.json]` runner accepts user-supplied v0.9 JSONL offline, processes each message using the published pinned MessageProcessor, and emits a deterministic content-digest + lifecycle snapshot report without recording the original path. CI runs it on the included five-event JSONL sample and uploads the result as an artifact. The input boundary checks use raw bytes before JSON whitespace normalization and enforce 4 MiB per capture, 256 KiB per line and 10,000 total frames; strict UTF-8 and complete terminal newline are required. Unit tests reject padded-frame overflows, partial or malformed input, empty-frame floods and accidental evidence overwrite. This is local protocol replay, not browser-level fault recovery or independent evidence of an upstream defect; reports may contain sensitive state from the input.

## Integration handoff and dependency security

Automated PR integration is defined in docs/INTEGRATION.md. At the exact final verified PR head, include one line in the PR BODY: MERGER_HANDOFF: AKzar1el/a2ui-compat-lab@<full head SHA>. The A2UI-only GitHub Actions merger accepts only source/test/docs changes with fully green exact-head and main CI. Packages, lockfiles, workflows and security policies require owner review; never bypass this restriction. The separate shared fleet merger remains untouched.

A2UI SDK 0.14/0.15 currently depends on Zod 3.25.76 with an unresolved HIGH advisory. See SECURITY.md. npm audit gate discloses it and permits the owner-authorized, trusted-local-testing-only exception until 2026-12-14 00:00 UTC (exclusive); any new vulnerability fails CI. No automatic renewal or public untrusted deployment is authorized. The original 2026-12-07 cutoff in historical evidence below is retained as recorded at the time.

## Opt-in byte-boundary replay for user-provided captures (2026-11-07)

The local `src/replay-file.mjs --verify-chunks` path parses the same captured UTF-8 JSONL file at 1, 7, 57 and full-buffer byte chunk widths. It runs each decoded message sequence through the actual pinned `@a2ui/web_core@0.15.0` v0.9 MessageProcessor, compares observable component/data snapshots to the ordinary replay and fails closed on mismatch. The report records per-trial byte sizes and equivalence. Tests include split multibyte Unicode and a limit rejection without writing evidence; opt-in verification caps input at 512 KiB, while normal replay retains its 4 MiB cap. These are deterministic offline **harness-level byte-frame** tests, not an assertion that the SDK implements an incremental network transport parser or evidence of a new upstream defect.

## React Chromium invalid-catalog rejection and continuation (2026-11-07)

- The version-pinned published `@a2ui/react@0.14.0` / `@a2ui/web_core@0.14.0` browser harness now injects an unknown-catalog `createSurface` while a valid surface remains mounted. The test requires the published SDK to reject it, compares the before/after sorted surface IDs, components, data, surface errors and emitted actions, and confirms the visible Button remains mounted.
- After the rejected message, Chromium still performs the original real pointer click, agent data update, keyboard Enter and surface deletion. The machine-readable browser trace records five checkpoints, the rejected error name/message, and the unchanged-state assertion.
- GitHub Actions on source commit `848ef19b7e1a4f04b8acfcdcc500b115be0f7b0f`: [run 42376021157](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42376021157) passed `react-browser`, `sdk-parity`, and `dependency-audit` and published the `a2ui-react-browser-trace` artifact. This run was performed remotely, not in the older local checkout.
- Scope is one rejected catalog case in the actual React/Chromium integration, not a general renderer-fault guarantee or a new upstream defect. Zod3 security exposure remains documented separately in `SECURITY.md`.

## Interleaved multi-surface action isolation (2026-11-07)

- The offline Node regression `test/multi-surface-actions.test.mjs` replays a deterministic, real-published-SDK v0.9 Button fixture against **two simultaneously live surfaces with identical component IDs** through the existing `MessageProcessor` / `ComponentContext` / `GenericBinder` harness.
- It alternates action events and data updates, deletes one surface, recreates it under the same ID, and checks that five emitted actions retain the correct `surfaceId`, `sourceComponentId` and per-surface data-binding context. A stale Button action must reject while the second live surface remains actionable.
- The same observable action/state trace must hold when complete JSONL is decoded from 1-, 2-, 7-, 57-byte and full-buffer transport chunks. Run with the regular offline `npm test`; CI's `sdk-parity` job executes the regression on the published `@a2ui/web_core@0.15.0`.
- **Scope:** headless SDK action routing and lifetime isolation, not multi-surface React DOM rendering, visual accessibility, an upstream vulnerability, or evidence of a novel defect. Those integration and external-feedback milestones remain open.

## React Chromium simultaneous-surface action isolation (2026-11-07)

- The existing real Chromium/React v0.9 harness now mounts two independent published-SDK surfaces with identical `root`, `submit`, `label` component identifiers and the same `Confirm` Button label. The test first proves the original pointer and keyboard actions, then creates a second surface from the same pinned fixture.
- A real click on the second Button must emit `surfaceId=parallel-surface` with `selection=gamma`. Updating only the original surface to `selection=delta` must leave the parallel DOM text `gamma` intact. Clicking the original Button must emit `surfaceId=action-replay` and `selection=delta`, with the full action sequence checked exactly.
- Deleting only the parallel surface must detach its Button without deleting the original Button or emitting a stale action. A subsequent real pointer click on the surviving original surface must still emit the correct action. The pre-existing final surface deletion, keyboard, screenshot and page/runtime error checks remain active.
- First implementation revealed a **test-harness bug**: a Node-scoped `secondSurfaceId` was accidentally captured in a Playwright `page.evaluate` callback. The first [CI run](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42394936348) failed the browser job; the script now explicitly passes the ID into the page context. The corrected source-head [CI run](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42395020427) passed `sdk-parity`, `react-browser` and `dependency-audit`.
- This is integration coverage on the real pinned React/core 0.14.0 pair, not a demonstrated novel upstream SDK bug, Angular/Lit parity, or a guarantee of generalized asynchronous fault recovery. No local tests were run in the preserved historical checkout. The known Zod3 HIGH advisory remains unpatched under the existing temporary exception.

## E. Browser async stale-peer recovery (2026-11-07)

The published React/core 0.14 Chromium harness now tests deterministic queued-message failure after two simultaneous Button surfaces: delete `parallel-surface`, deliver a late `updateDataModel` for that deleted ID on a microtask, then deliver a valid `updateDataModel` to the still-mounted `action-replay` surface on the next microtask. The SDK rejects the stale message and accepts the valid update; the rejected attempt leaves the survivor's prior data intact. Playwright asserts that the surviving DOM shows the fresh value, the deleted peer does not reappear, no action fires from message delivery alone, and a real keyboard Enter emits the next action with the survivor's fresh data.

Source-head CI [42415106881](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42415106881) passed `sdk-parity`, `react-browser` and `dependency-audit` on source commit `66218ff25dd87a796097d5505588434312c34c3c`. This exercises ordered asynchronous message delivery through a browser-mounted renderer; it is **not** evidence of a concurrent-thread race, an undisclosed upstream defect, generalized async cancellation, customer demand, or a fixed Zod3 dependency.

## E. React Chromium same-ID surface recreation (2026-11-07)

The published React/core 0.14.0 Chromium regression now covers deletion and **recreation of the same surface ID** after asynchronous stale-peer rejection. The renderer receives a fresh `parallel-surface` using the same `root`/`submit` component IDs and `Confirm` Button label. Playwright asserts that the new peer renders `selection=reborn`, the earlier `gamma` data is absent, and the surviving original still shows `epsilon`. A real pointer click on the recreated Button must emit `surfaceId=parallel-surface` with `selection=reborn`; deleting it a second time must leave the surviving Button and action log intact. This directly guards against stale React bindings or unintended state reuse across surface recreation.

The exact source commit `4eb99c567bb20ec4060f735be2768a143d715f09` passed all required GitHub Actions jobs at [run 42419248665](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42419248665): real React Chromium, sdk-parity (including pinned Python parity), and dependency-audit with only the documented unresolved Zod3 HIGH exception. This is **a passing regression**, not a new observed upstream defect, a Lit/Angular cross-renderer claim, or evidence of customer demand. The historical local checkout was not modified or tested.

## React Chromium recreated peer keyboard Tab/Space (2026-11-08)

- The real pinned React/core 0.14.0 Chromium regression now focuses the surviving Button, navigates with **Tab** to the peer recreated under the same surface and component IDs, and activates it with **Space**. The emitted action must carry the recreated peer's `surfaceId=parallel-surface` and fresh `selection=reborn` rather than the survivor's state. A second deletion followed by Space must emit no stale action.
- Source commit `b4d81b1f10ea2d2177d47eca01f05c05077b8938` passed [GitHub Actions 42433028248](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42433028248): `sdk-parity`, `react-browser`, and `dependency-audit`. This is a real browser keyboard interaction on the published packages, not an isolated DOM mock or proof of novel upstream failure.
- The initial local checkout and untracked renderer files were preserved; **no local tests ran**. Only the documented unresolved Zod3 HIGH exception is permitted by the dependency gate. Keyboard navigation in this Button fixture does not establish full WCAG conformance, screen-reader support or Lit/Angular parity.

## F. Browser-visible UTF-8 JSONL delivery and action binding (2026-11-08)

- The existing real Chromium integration harness reconstructs three v0.9 `updateDataModel` messages from UTF-8 JSONL chunks of **1, 7 and 57 bytes**, including Unicode selection values (`café 🍵`, `música 🚀`, `über 🎯`). A fatal UTF-8 `TextDecoder` holds split characters across byte boundaries; only newline-complete JSON messages are passed into the published `@a2ui/web_core@0.14.0` `MessageProcessor`.
- Each case asserts no state mutation before a complete message, exactly one applied message, no unsolicited agent action, updated **visible React Text**, and a real Playwright pointer click on the surviving published React Button yielding exactly the updated selection and component/surface routing. The renderer still runs offline against the exact published React/core 0.14.0 pair.
- The byte framing is **test harness code**, not an A2UI SDK-provided transport parser. This provides a reproducible application-level streaming/DOM interaction contract, **not** evidence of an upstream decoder defect, tested network socket behavior, or multi-renderer compatibility.
- Verification: [source-head GitHub Actions CI](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42437134952) passed `sdk-parity`, `react-browser`, and `dependency-audit` on commit `24cfa120d446f50a51c2f19374a310d29d20e0cd` (the dependency gate retains its narrowly disclosed unresolved Zod3 exception). Local tests were not executed because the canonical checkout contains historical untracked renderer files.

## F. Browser recovery after a malformed JSONL frame (2026-11-08)

- Extended the same published React/core 0.14.0 Chromium integration on PR #23. The test-harness UTF-8 JSONL decoder receives one **complete but syntactically malformed** frame followed by a separate, valid Unicode `updateDataModel` frame, delivered in 3-byte chunks.
- Assertions require exactly one parsing rejection, no mutation of the published SDK model at rejection, exactly one subsequent SDK update, no unsolicited action, visible React Text with the recovered selection, and a real Chromium Button click with that fresh value and correct surface/component IDs. The error handler catches only JSON `SyntaxError`; other errors still fail the regression.
- The parser and framing code live in the **test harness**, not in the published A2UI SDK; this is an application-level transport recovery contract, **not** evidence of an SDK decoder fix or a newly discovered upstream defect.
- Source commit `8751863574de41e6fea599fe6337c1685062faad` passed [GitHub Actions CI 42441779497](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42441779497), including real Chromium `react-browser`, Node/Python `sdk-parity` and `dependency-audit` with the single documented unresolved Zod3 HIGH exception. This was **GitHub-only CI**; the historical Windows checkout and its untracked renderer files were not modified or tested locally.

## F. Real React streamed surface create/action/delete lifecycle (2026-11-08)

- Existing [PR #23](https://github.com/AKzar1el/a2ui-compat-lab/pull/23) extends the pinned published React/core 0.14.0 Chromium regression beyond streamed data updates: an independent v0.9 `createSurface`, `updateComponents`, and `updateDataModel` sequence is framed as newline-delimited UTF-8 and delivered in **5-byte chunks**. The test asserts exactly three SDK applications in their original order, complete framing, visible `lifecycle 🌱` React Text and two independently mounted Buttons. Message delivery itself must emit no action.
- A real Playwright pointer click on the newly streamed surface must emit exactly one `confirm-choice` action with the correct surface/component identifiers and fresh `lifecycle 🌱` value. A `deleteSurface` message framed in **2-byte chunks** must detach that surface without removing the original or dispatching an extra action.
- [Source-head CI 42445891290](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42445891290) passed all three required jobs: `sdk-parity` (Node/Python), actual `react-browser` Chromium and `dependency-audit` with the existing unresolved Zod3 HIGH exception. Source commit: `3d2c2d3795f5b099e1dd5bef5b86e2e0650ecac8`. This validation was **GitHub Actions only**, not local testing.
- UTF-8 decoding and JSONL framing are still **application test-harness code**, not published A2UI transport APIs; the result does not establish a new upstream bug, tested network transport, cross-renderer parity, or complete accessibility coverage.

## G. Private local capture failure diagnostics and bounded scan inputs (2026-11-08)

- The local `src/replay-file.mjs` runner processes potentially confidential JSONL capture content. JavaScript JSON parser exceptions and published SDK rejection exceptions may include literal fragments or user-controlled surface IDs. The CLI now emits fixed stage-specific errors for UTF-8 decoding, JSONL parsing, SDK replay and optional byte-chunk verification; it does not print the captured values on these failure paths. This changes **our CLI**, not the upstream SDK. Successful replay reports still intentionally contain captured state and must remain private.
- The offline `src/cli.mjs compare` scan comparison now limits each JSON input to a regular 1-byte-to-8-MiB file and refuses malformed JSON with a generic diagnostic rather than Node's parser excerpt. These limits do not affect `scan`, `doctor`, or the separate release matrix.
- Offline subprocess regressions supply deliberately malformed captures and a missing-surface SDK message with private markers, then assert failure without marker leakage or a written report. Scan comparison tests both `--before` and `--after` malformed inputs plus an over-8-MiB report. This checks user-facing failure handling, not a new published A2UI compatibility disagreement or an external security incident.
- All source, tests and evidence were changed **through GitHub only** to preserve the historical untracked Windows renderer directory. GitHub Actions remains the required validation channel; no local test execution is claimed. The separate unresolved Zod3 HIGH advisory and its December 7, 2026 exception are unchanged.


## 2026-11-08 — Report byte-integrity regression (remote-only candidate)

Local scan and A2UI capture/action comparison reports are evidence, not permissive text. Node's `readFileSync(path, 'utf8')` silently replaces malformed UTF-8 bytes with U+FFFD; a damaged report can therefore remain syntactically valid JSON and be incorrectly treated as valid comparison input. The scan comparator and the capture/action comparator now use fatal UTF-8 decoding before JSON parsing and fail closed with content-redacted diagnostics.

Deterministic regressions insert a malformed UTF-8 byte into an otherwise valid report's implementation string and verify refusal for before, after and self-comparison inputs. This tests transport/report integrity, **not** a newly discovered A2UI SDK vulnerability. Published-SDK fixture and real browser test coverage remains unchanged. GitHub CI is the sole source of validation for this GitHub-only change; no local Windows tests are claimed.

## React interleaved live-surface update burst (2026-11-08)

The published React 0.14 / core 0.14 Chromium harness now includes a bounded
six-message agent-update burst interleaved across two simultaneously mounted
surfaces, followed by an actual pointer Button click and keyboard Enter.
It asserts that neither the original nor peer React Text displays stale
intermediate data; mere agent updates emit no actions; and each real action
uses its own surface's final data despite reused component IDs. It then
deletes the keyboard-focused peer and asserts that no stale action is emitted.

This is an application-level integration regression, not an upstream SDK
defect claim. Microtasks run in deterministic delivery order, so this does
not establish behavior for truly concurrent network writers or additional
renderer frameworks. CI's `react-browser` job supplies the real Chromium
execution proof; local checkout tests are not claimed.

## Comparison report output preserves prior evidence (2026-11-08)

The local `compare --before ... --after ... --out ...` CLI previously used normal
`writeFileSync` semantics for its output, so selecting the same path as either
input silently replaced a source scan report with a comparison report. It could
also overwrite an earlier comparison artifact. Such replacement destroys the
original bytes needed to reproduce an SDK baseline comparison.

The comparison output now uses atomic exclusive-create (`wx`) on the resolved
destination, rejecting **any** existing file (including matching input paths,
symbolic links and existing report paths) without altering those bytes. The
subprocess regression checks both input collisions, an unrelated existing
output, successful new output, and an attempted second write to that output.
It does not change the historical overwrite contract of `scan` or `releases`,
the published SDK behavior, or the existing pinned dependency versions.

Validation requires final-head GitHub Actions `sdk-parity`, `react-browser`, and
`dependency-audit`. The Windows source checkout retains historical untracked
renderer files and is not used for local testing. The known Zod3 HIGH advisory
remains **unresolved** under its December 7, 2026 exception; this work does not
claim a new upstream A2UI compatibility defect or solve that advisory.

## Fail-closed offline CLI option parsing (2026-11-08)

The lab's local report CLI previously accepted repeated `--before`, `--after`
or `--out` flags and silently retained the last value. It also treated a
following flag token as a filename, e.g. `scan --out --strict` could create
a file literally named `--strict` and run without strict checking. This is
ambiguous evidence handling in **our CLI**, not an upstream A2UI SDK defect.

The parser now refuses duplicate switches and valued options, and rejects
missing or flag-looking values before performing scans or file I/O.
A filename beginning with `--` can still be supplied explicitly with a
relative prefix such as `./--report.json`. Offline subprocess regressions
cover duplicate input/output options, duplicate boolean switches and flag
tokens mistaken for paths, asserting nonzero exit, no JSON stdout and no
unintended artifact. No changes to A2UI packages, dependency policies,
security exceptions, CI workflows, or the historical normal `scan` output
overwrite contract. The historical Windows checkout remains untouched;
verification is exclusively through exact-head GitHub Actions.

## Fatal UTF-8 corruption and live React recovery (2026-11-08)

The existing published `@a2ui/react@0.14.0` / `@a2ui/web_core@0.14.0`
Chromium integration now includes a negative raw-byte transport frame:
a multibyte emoji continuation byte is corrupted in a complete JSONL
`updateDataModel` message. The browser-side `TextDecoder` with `fatal: true`
must reject that frame **before SDK delivery**, with the mounted A2UI model,
DOM and action history unchanged. After replacing the failed transport
decoder, a separately framed, valid Unicode update must render in the live
React surface and a real pointer click must emit the updated action context
exactly once. The trace records an `invalid-utf8-transport-recovery`
checkpoint and does not include user data.

This tests fail-closed framing and recovery in **our application transport
harness** coupled to a real browser and published A2UI renderer. It does not
claim that the A2UI SDK itself implements a byte parser, has an unreported
UTF-8 vulnerability, or supports arbitrary resynchronization within a
corrupted stream. The explicit reset boundary is required. Validation is
via the final-head GitHub Actions `react-browser` job; the historical Windows
checkout was not used to run local tests. SDK dependencies, CI and the
unresolved narrow Zod3 exception are unchanged.

## Live React component-graph replacement and event rebinding (2026-11-08)

The published `@a2ui/react@0.14.0` / `@a2ui/web_core@0.14.0` Chromium
replay now replaces the mounted original surface's component graph: its
`Confirm` Button is removed from the rendered DOM and a newly identified
`Confirm replacement` Button is introduced with a different A2UI action
name. The regression asserts no event on the component-only update, verifies
one real pointer event from the new Button, then updates the model and
verifies a keyboard Space event from that Button carries the latest bound
data. Neither stale source-component IDs nor old event names are allowed in
the resulting action trace.

This is actual browser/SDK application integration behavior beyond a
standalone schema-conformance check. It does not establish compatibility
with Lit/Angular, a security vulnerability or a discovered upstream SDK bug.
Verification comes only from exact-head GitHub Actions `react-browser`;
the original Windows checkout is not modified or locally tested. The known
Zod3 HIGH exception and installed SDK pins are unchanged.

## Stable-ID React Button event hot-swap (2026-11-08)

The isolated published React/core 0.14.0 Chromium regression now exercises an
`updateComponents` event replacement where a mounted Button **retains the same
component ID** (`new-submit`) while its action name and Text child change.
This differs from the earlier new-component-ID replacement regression: DOM
reconciliation can reuse a component and must not retain its former event
binding. The test requires the obsolete button label to disappear, exactly one
Button to remain, and no synthetic action from the update. A real pointer
click must emit `confirm-hot-swap` (not the former event); a subsequent
`updateDataModel` and keyboard Space must emit the same new event with the
latest model value and original surface/component IDs. The existing final
surface-deletion guard still checks no stale action can be emitted.

This is a deterministic application-level integration regression using pinned
published SDKs and real Chromium, not an upstream defect claim or coverage for
other renderers. The change is committed remotely through GitHub to preserve
historical untracked Windows files; final-head GitHub Actions `react-browser`,
`sdk-parity` and `dependency-audit` results are required before handoff.
No local test execution is claimed. The known Zod3 HIGH advisory and its
expiry-bound 2026-12-07 exception remain unresolved.

## Focused Button detachment and same-ID reinsertion (2026-11-08)

The published `@a2ui/react@0.14.0` / `@a2ui/web_core@0.14.0` real-Chromium integration now exercises a temporary component-only removal of a **keyboard-focused** Button while its surface and bound Text remain mounted. The test requires the Button to detach, the Text to remain visible, and a subsequent Space keypress to emit no stale action. A later `updateComponents` reuses the same Button/component ID but assigns a *new* event (`confirm-restored`), followed by a real pointer click and a keyboard Enter after a model update. Both interactions must carry only fresh event names and model values without duplicate controls or runtime errors.

Unlike the preceding component replacement and hot-swap checks, this covers the **zero-Button interval** and reattachment of a previously detached component ID within the same live surface. It is a deterministic application-level renderer regression, not a newly demonstrated upstream SDK defect or a guarantee for other browsers/renderers. Source is edited remotely to preserve the historical untracked Windows renderer directory; **GitHub Actions `sdk-parity`, `react-browser`, and `dependency-audit` at the final PR head** must confirm execution. No local tests are claimed. Pinned dependencies, workflow/security rules, and the unresolved Zod3 HIGH exception through 2026-12-07 are unchanged.

## 2026-11-08 — Agent-controlled Text markup containment (GitHub-only candidate)

- Added a deterministic real-Chromium React 0.14/core 0.14 replay assertion for agent-provided `updateDataModel` Text containing an HTML-looking image with an inline `onerror` assignment and an offline `data:` source. The browser regression requires no executable `onerror` DOM attributes, no execution of that handler and no synthetic agent actions from rendering. A genuine Playwright pointer click must still emit the existing Button event with the **exact original markup string** as data.
- This protects the application boundary between untrusted model data, browser DOM rendering and event context. It does **not** claim that published A2UI has an XSS vulnerability, that all HTML injection vectors are covered or that the A2UI SDK is patched. The upstream dependency advisory GHSA-mrhx-c7xc-m3w5 remains separate and unresolved.
- Changes were authored using GitHub-only APIs because the historical local checkout has untracked `renderer-react/` files; local tests were not run. At final PR head, require GitHub Actions `sdk-parity` (including Python), `react-browser` (real Chromium) and `dependency-audit` (documented narrow Zod3 exception) before exact-SHA merger handoff.

## 2026-11-09 — Replay fixture report output integrity (GitHub-only candidate)

The three committed offline published-SDK fixture report commands (`replay-report`,
`replay-action-report`, and `recovery-report`) previously used ordinary
file writes for `--out` (and two silently ignored unknown CLI arguments).
They now share strict `[--out FILE]` parsing and exclusive file creation:
an existing report or symlink destination cannot be overwritten, and invalid
or duplicate flags cannot publish artifacts. Standard JSON stdout remains
unchanged. Deterministic subprocess tests exercise each command's real
published-SDK output, exact stdout/file equivalence, invalid options and
repeat-run refusal. This protects local evidence provenance, not a claimed
upstream A2UI defect. GitHub Actions only; no Windows-local test claimed.
The pinned Zod3 advisory remains unresolved with its 2026-12-07 exception.

## React browser harness loopback isolation (2026-11-09)

- Real Chromium replay now uses an OS-assigned ephemeral Vite port on `127.0.0.1` instead of a fixed port 4181, avoiding avoidable port contention in parallel local runs.
- The Playwright browser context blocks service workers and denies HTTP(S) page requests outside the active local Vite origin. A deterministic fetch to a **different loopback port** must be intercepted, and subsequent real Button/data/surface interactions must make no unexpected off-origin HTTP(S) requests.
- The request guard is part of the pinned `@a2ui/react@0.14.0` / `@a2ui/web_core@0.14.0` Chromium regression. It does **not** prove general-purpose sandboxing or cover non-HTTP requests, external tools or all WebSocket traffic. No remote service is needed during test execution after installation.

## Core CLI report provenance: no silent overwrite (2026-11-09)

- The top-level `scan`, `doctor`, `compare` and opt-in network-dependent `releases` commands now use atomic exclusive creation for `--out` JSON evidence. Previously only `compare` refused to overwrite an existing report; the other three could silently erase prior evidence. This aligns the core CLI with the already-protected replay report CLIs.
- Deterministic offline subprocess regressions run the real published-SDK `scan` and offline `doctor` twice with the same target, assert the second invocation rejects with exit code 2 and produces no success output, and require byte-for-byte preservation of the first JSON artifact. The shared write path also covers `releases` without invoking the npm registry during tests.
- Scope: local JSON report provenance, not a new upstream A2UI defect. It does not attempt to protect arbitrary network/filesystem resources; no SDK, dependency, workflow, merger or security policy changes.

## React Chromium console-error observation (2026-11-09)

The real React browser harness previously listened for uncaught `pageerror` exceptions but not ordinary `console.error` diagnostics. Those are different browser signals: a React/component warning logged as an error can leave the page mounted and all existing DOM/action assertions green. The harness now subscribes to Chromium console errors before navigation, triggers one controlled `console.error` marker to prove collection works, and fails if any other startup error is present. It clears the known marker, separately verifies and clears the single `net::ERR_FAILED` diagnostic emitted by the intentionally aborted off-origin HTTP probe, and requires zero unrelated console errors throughout the actual A2UI UI/action lifecycle; the JSON trace records `consoleErrors` and probe-observed checkpoints. This tests downstream observability, not a newly discovered A2UI vulnerability or a claim of full browser error coverage. Network guard, SDK version pins and existing action assertions are unchanged.

## Browser replay evidence publication guard (2026-11-09)

- The published React/Chromium replay previously wrote `out/react-browser.png` before its final markup-containment, surface-deletion and console assertions, then unconditionally overwrote `out/react-browser-trace.json`. A failing subsequent assertion could leave a new screenshot without a successful trace, and a second execution could replace an earlier successful trace.
- The runner now captures the mounted-surface screenshot in memory and publishes both files only after the complete replay passes. It checks for an existing output directory before starting Chromium and creates a fresh output directory exclusively at publication time; no older screenshots, traces or user files are deleted or replaced. A second run must explicitly choose `--out-dir run-2` (or another fresh simple directory name) to preserve prior evidence.
- Offline Node unit tests exercise invalid directory arguments, failure-path no-publication, successful JSON/PNG emission and existing-output preservation. The real Chromium CI job remains the authoritative validation of the published pinned React SDK behavior. This is test-harness evidence integrity, not a newly found upstream A2UI defect.

## Real Chromium nested model leaf update and action binding (2026-11-09)

- Earlier browser assertions updated the entire `/` data model while Text and Button context bindings dereferenced `/selection`. A valid leaf-only update could therefore affect actual UI/action behavior without being caught by the original root-replacement cases.
- The new offline-after-install Chromium regression sends a v0.9 `updateDataModel` at `/selection` through the published pinned `@a2ui/web_core@0.14.0`, checks that React Text shows the new Unicode value, asserts that the unchanged `confirmed` sibling survives, and verifies that the model update itself emitted no action. A real keyboard Enter must then emit exactly one `confirm-restored` action containing the fresh leaf value rather than a stale binding.
- The test exercises an integrated published React renderer and event action, not just JSON Schema conformance. GitHub Actions `react-browser` remains the authoritative real-browser gate; `sdk-parity` and `dependency-audit` must also pass at the exact final PR head. It is not evidence of a newly identified upstream defect or additional customer demand.
## Real Chromium explicit empty selection leaf (2026-11-09)

- The existing published @a2ui/react@0.14.0 / @a2ui/web_core@0.14.0 real Chromium test now sends updateDataModel to /selection with an explicit empty string, after a prior non-empty Unicode leaf update. The regression verifies that the old rendered Text disappears, the sibling confirmed field stays intact, and no agent action fires merely from model delivery.
- A real focused Button keyboard Enter must emit confirm-restored with context.selection equal to "", not the prior value or a missing key. This checks that a valid falsy data value is not mistaken for absence and that event context is fresh; it is a browser interaction contract, not an upstream conformance suite duplication.
- Source-head [GitHub Actions 42578919823](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42578919823) passed sdk-parity (including pinned Python), real Chromium react-browser and dependency-audit with the existing narrow Zod3 HIGH exception. Final journal-inclusive PR-head CI still must be checked before merger handoff. No local tests were run because the historical Windows checkout retains untracked renderer-react/.
- This is a passing pinned-version regression, not a discovered upstream bug, full accessibility validation or evidence of commercial demand. The Zod3 GHSA-mrhx-c7xc-m3w5 is still unresolved; the existing exception expires on 2026-12-07.

## 2026-11-09 — Falsy scalar action context + actual final Button teardown

- On the pinned, published `@a2ui/react@0.14.0` + `@a2ui/web_core@0.14.0` Chromium surface, a live Button rebind now includes `/count` and `/enabled` along with `/selection`. A real pointer click must emit explicit `count: 0` and `enabled: false`, while preserving the selection; these are values, not missing context fields.
- Two leaf updates (`/count = 3`, `/enabled = true`) must preserve other model fields without generating an action. A real keyboard Space press must then emit the updated scalars. The final delete assertion now watches the **last currently mounted Button**, not the obsolete initial `Confirm` locator, so an orphaned live Button cannot falsely pass the teardown.
- Source commit `1f49fe81f56b2b0b43cc031c663ca64c5ba17982` passed all three jobs in [GitHub Actions run 42585000097](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42585000097): sdk-parity (including Python), real Chromium react-browser, and dependency-audit with the pre-existing narrow Zod3 HIGH exception. The tests are offline by default and add no dependencies. This establishes a covered integration case, **not** a previously unknown SDK defect, new customer demand, or a Zod remediation.

## 2026-11-09 — Real React nested-object JSON Pointer binding

- On the published, peer-compatible React/core `0.14.0` Chromium harness, Text and a Button action context resolve the nested path `/form/label` in a model with a separate `form.retained` sibling, unrelated root fields and an explicit empty-string selection.
- The first real pointer click sends the initial nested value (`before 🌿`); an SDK `updateDataModel` at `/form/label` refreshes visible Text to `after 🧭` without replacing sibling fields or synthesizing an action. A real keyboard Enter emits the updated nested value and preserved empty selection, rather than the original context.
- Source-head GitHub Actions [42593769316](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42593769316) passed Node/Python `sdk-parity`, the real `react-browser` job and `dependency-audit` with the previously documented unresolved Zod3 exception. Exact final PR-head CI must be verified separately.
- This is reproducible passing application-level regression coverage, **not** evidence of a new upstream A2UI bug, a complete accessibility suite or external customer demand. Historical Windows checkout and untracked `renderer-react/` remain untouched; no local tests were performed.

## 2026-11-09 — Real Chromium TextField two-way model/action replay

The pinned published `@a2ui/react@0.14.0` and `@a2ui/web_core@0.14.0`
now participate in an application-level **form** regression rather than only
agent-generated Button/Text replays. A real Playwright `fill` on a mounted
`TextField` bound to `/form/label` must update the published data model,
refresh a separately bound React `Text`, preserve `form.retained` and the
root siblings, and **not** synthesize a server action. A genuine pointer
click must emit exactly one Button event carrying the browser-edited value.
A subsequent agent `updateDataModel` to the same leaf must update both
the visible Text and live input; a keyboard Enter on the Button must carry
the new agent value, not the prior user input. This exercises the official
v0.9 [two-way data-binding contract](https://a2ui.org/concepts/data-binding/)
through real Chromium and the published SDKs.

**Observed accessibility limitation:** The initial
[PR #43 CI run 42600081128](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42600081128)
timed out on `getByRole('textbox', {name: 'Edit form label'})`. A targeted
[diagnostic run 42600261672](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42600261672)
confirmed that the actual rendered `<input>` has an empty `id` and no
`aria-label`, despite the A2UI `TextField.label` property. The form
regression now locates its single real textbox by role without an accessible
name and continues to enforce its actual two-way data/action behavior.
This is a **specific observed accessible-name gap** in the pinned release
pair, not a claim of comprehensive accessibility coverage or a newly proven
security issue. Follow up with an independently minimized upstream case
rather than silently treating the missing label as acceptable. The
[source-head GitHub Actions run 42600405193](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42600405193)
passed `sdk-parity` (including Python), `react-browser` and
`dependency-audit` under the existing narrow unresolved Zod3 HIGH
exception expiring 2026-12-07. All tests ran on GitHub; the original
Windows checkout was not changed or tested locally.

## Real Chromium TextField accessible-name telemetry (2026-11-09)

- Pinned published `@a2ui/react@0.14.0` and `@a2ui/web_core@0.14.0` stay unchanged. The real Chromium `TextField` fixture specifies `label: 'Edit form label'`; the browser regression now checks its actual named-textbox role using Playwright's accessible-name matching, retains the browser's `ariaSnapshot()`, and repeats the role check after an agent-driven `/form/label` update.
- A missing accessible name is published as a **non-blocking** `accessibilityFindings[]` warning with expected name and observed role snapshot. The separate `textfield-accessible-name-probe` checkpoint records name resolution before and after the model update. The test fails if the naming behavior unexpectedly changes across that live re-render or multiple named inputs appear; it does not suppress functional replay failures. A successful overall functional test is **not** an accessibility pass.
- Previous [PR #43](https://github.com/AKzar1el/a2ui-compat-lab/pull/43) exposed a real missing-name observation for this published React renderer. The new source-head [GitHub Actions run 42607567672](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42607567672) passed `sdk-parity` including Python, `react-browser` in real Chromium, and `dependency-audit` with only the time-bounded unresolved Zod3 exception. The browser artifact now carries the structured probe for downstream evidence consumers; no local tests are claimed.
- This observes an integrated renderer accessibility discrepancy; it does not modify the upstream SDK, establish a security vulnerability, or prove that every input/catalog variant is mislabeled. Follow up with a minimized upstream reproduction and check a compatible release before considering a fix or stricter gate.

## 2026-11-09 — Concurrent real Chromium TextFields with duplicate component IDs

- On pinned published `@a2ui/react@0.14.0` and `@a2ui/web_core@0.14.0`, the React browser harness mounts **two simultaneous forms on independent surfaces** with the same `root/status/editor/new-submit` component IDs and `/form/label` binding. A real Chromium text edit on either surface must preserve the other surface's visible field value and primary model state; merely editing must not dispatch a synthetic server action.
- Clicking each form's real Button must emit its own `surfaceId` and the newly entered value. Deleting the peer must detach both its TextField and Button while a genuine Enter key on the survivor still sends its latest model context. This complements existing duplicate-ID Button coverage with two-way user-input/model isolation, rather than repeating upstream conformance cases.
- [Diagnostic CI 42614898883](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42614898883) initially failed on Playwright strict-mode ambiguity: the old unscoped single-form `getByRole('textbox')` matched both valid mounted inputs. The primary locator was scoped to `.first()`; the behavioral assertions remain strict. [Source-head CI 42615036163](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42615036163) passed `sdk-parity` (including actual published Python 0.5.0), `react-browser` (real Chromium), and `dependency-audit` under the existing narrow unresolved Zod3 HIGH exception ending 2026-12-07.
- This is a passing deterministic application-level test, not proof of a previously unknown upstream defect, remediation of the documented TextField missing-accessible-name gap, or user/revenue traction. No Windows-local tests were executed; the historical local untracked `renderer-react/` directory was preserved.

## 2026-11-09 — Real Chromium TextField surface-ID recreation

- The pinned published React/core 0.14.0 browser harness now reuses a **deleted** A2UI v0.9 form's exact surface ID and component IDs, but with a fresh nested data model and a different Button event definition. Real Chromium must mount a new TextField with its new agent value, not the previous user's typed string, and must keep the surviving independent form unchanged.
- The harness's diagnostic `window.__a2uiLab.trace(surfaceId)` now supports a surface ID while retaining its default primary-surface behavior. This permits direct validation that the recreated peer model starts fresh, retains its unrelated nested sibling across a leaf update, and disappears on a second delete. Keyboard Enter and pointer click must emit exactly one action each under the **new** event name with current data, not stale pre-deletion context.
- Source-head [GitHub Actions 42625949247](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42625949247) passed all three required jobs: published SDK/Python parity, actual Chromium `react-browser`, and `dependency-audit` subject to the existing narrow unresolved Zod3 HIGH exception expiring 2026-12-07. PR [#46](https://github.com/AKzar1el/a2ui-compat-lab/pull/46) adds only source/tests and this evidence/journal; final docs-inclusive exact-head CI must still be verified before integration.
- This is a deterministic integrated application regression, **not** a newly proven upstream SDK defect, complete cross-renderer conformance, a fix for the existing TextField accessible-name discrepancy, or evidence of paying users. No local Windows/npm/Python/browser tests were run; the historical untracked checkout remains untouched.

## 2026-11-09 — Offline comparison of actual Chromium replay traces (PR #47)

- Previously the browser harness recorded real React/core v0.14 Chromium UI checkpoints, action context and accessibility findings, but SDK-upgrade reviewers had no direct way to detect observable differences between two saved reports. The new `src/browser-trace-compare.mjs` compares two schema-v1 trace JSON reports offline, with no browser, registry or paid service access.
- It **requires the same fixture SHA-256** before comparing ordered actions, checkpoints, runtime/console errors, accessibility findings and the replay pass flag. SDK versions are recorded as provenance rather than automatically treated as regressions. Candidate reports with an unsuccessful replay or runtime/console errors cannot report an OK comparison.
- The diff returns changed counts and bounded indices, not original user action-context strings. Both input traces are read-only and limited to 8 MiB each; malformed/incomparable input fails closed. The optional output report uses exclusive file creation. `--strict` exits 1 for drift and 2 for invalid evidence. This is a trace comparison, **not a new Chromium run, proof of source authenticity, official conformance certification or evidence of a new upstream defect**.
- Offline Node tests cover byte-stable semantic comparison despite object-key ordering, version-only changes, observable UI/action/accessibility/errors drift, mismatched fixture rejection, malformed private-input redaction, strict exit semantics and report no-overwrite. Source-head GitHub Actions [42643254447](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42643254447) and PR [42643310828](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42643310828) passed sdk-parity including published Python, real Chromium react-browser and dependency-audit under the pre-existing narrow unresolved Zod3 exception. Exact journal-final PR-head CI remains required before handoff.
- The historical Windows checkout retained untracked `renderer-react/` and was not edited or locally tested. No manifest/lockfile, workflow, merger configuration or security exception was changed; Zod3 HIGH expiry remains 2026-12-07.

## 2026-11-09 — Browser trace comparison rejects incompatible harnesses and malformed evidence (PR #48)

- The prior offline comparison required matching fixture SHA-256 but did not check the actual renderer/harness label. Two differently produced traces with identical serialized observations could incorrectly report `MATCH`; malformed `versions`, `actions`, error arrays, or accessibility findings also passed shape validation.
- The comparator now requires the same nonempty rendering harness and validates published package-version strings, action names, string browser errors, checkpoint steps and accessibility finding IDs. Missing/invalid fields fail closed with a redacted schema error; a changed harness is `incomparable`, not behaviorally equivalent. No action payloads or candidate secrets are printed in errors.
- The first [CI 42652617164](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42652617164) correctly failed the existing comparator tests because their synthetic finding omitted the real published browser artifact's `id` field. The fixture was corrected to match the actual Chromium recorder. The corrected source [CI 42652862412](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42652862412) passed `sdk-parity` including actual pinned Python, real Chromium `react-browser`, and `dependency-audit` under the existing narrow unresolved Zod3 exception.
- This is a reproducible validation gap in the lab's own offline trace-comparison tool, **not** an upstream A2UI flaw, a new real-browser fixture test, authenticated provenance or external user traction. All implementation/test verification was GitHub-only; the historical Windows checkout and untracked `renderer-react/` were untouched. Source documentation and receipt-inclusive final-head CI must be verified separately.

## 2026-11-09 — Real Chromium PNG-only visual evidence drift (PR #49)

- The offline browser comparator previously missed a UI change when Text checkpoints, actions, runtime/console errors and accessibility findings were identical, even though the real Chromium harness already captured a screenshot. Pinned React/core `0.14.0` now records the SHA-256 of the in-memory mounted-surface PNG and confirms the emitted PNG matches that report digest.
- `src/browser-trace-compare.mjs` compares that optional digest as one additional source of observable drift. Different PNG digests fail strict comparison even if all existing evidence fields match; a modern/legacy pair with only one digest also fails closed. Two legacy reports lacking digests remain comparable but explicitly identify `visualEvidence: legacy-unavailable`. Malformed digests are rejected without echoing potentially sensitive report content.
- Offline Node regressions prove screenshot-only drift detection, equal-digest matches including uppercase hex, partial legacy/new incompatibility, backward compatibility and malformed-input rejection. The real GitHub Actions Chromium job checks that the published PNG matches its trace digest. Source commit `77f31db3eefc206019776cc20a8e364938e8fa29` passed [push CI 42662243593](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42662243593) and [PR CI 42662284117](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42662284117), including SDK/Python parity, real Chromium and the existing dependency-audit exception.
- This is **raw PNG byte comparison**, not a pixel diff, visual similarity score, authenticated trace provenance, comprehensive browser regression or new upstream A2UI vulnerability. PNG encoding differences may create false-positive drift. The screenshot is captured at one mounted-surface point, not after all later steps. Existing Zod3 HIGH GHSA-mrhx-c7xc-m3w5 remains unresolved under the narrow exception ending 2026-12-07. No dependencies, lockfiles, workflows or merger/security policy changed.

## 2026-11-09 — Bound stored Chromium PNGs to their trace hashes (PR #50)

- Previously, comparing two trace JSON reports could return `MATCH` even if a separately saved screenshot PNG was modified afterward, because the recorded SHA-256 string did not verify the saved image. New paired `--before-png` and `--after-png` flags validate both actual image files against the trace digests before the CLI can report a match.
- A bounded offline verifier accepts only regular files (not symlinks) of 8 bytes to 32 MiB, checks the PNG signature, hashes the exact bytes, and requires matching SHA-256. Missing legacy digests, incomplete paired flags, altered bytes, and invalid signatures fail with exit 2 and sanitized diagnostics. JSON-only comparisons remain supported with `pngArtifactsVerified: false`; successful explicit verification sets it to true.
- Deterministic Node subprocess regressions cover valid PNG pairs, changed screenshots with unchanged JSON, fake non-PNG files, incomplete flag pairs, and legacy traces missing image digests. Source-head [PR CI 42672969039](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42672969039) passed `sdk-parity` including published Python, real `react-browser` Chromium, and `dependency-audit` with only the existing Zod3 exception. Documentation/journal-inclusive final-head CI still requires verification.
- This is not independently authenticated PNG+JSON provenance, a complete PNG decoder, pixel-level visual similarity, or a new browser run. The historical Windows checkout and untracked `renderer-react/` were untouched; no local npm, Python or Chromium tests were performed. No dependency, lockfile, CI workflow, merger/security configuration, sibling repository or scheduled task changed. The unresolved narrow Zod3 HIGH exception expires 2026-12-07.

## 2026-11-09 — Redacted Markdown summary for browser replay comparisons (PR #51 candidate)

- The existing offline actual-browser comparator produced console status and structured JSON, but no directly reviewable PR-summary artifact. A new opt-in `--markdown` mode renders fixed-schema, bounded Markdown tables of published SDK version pairs and changed indices/counts for actions, browser checkpoints, errors and accessibility findings. It includes pass/health and PNG evidence integrity states while excluding raw action contexts, rendered DOM text, error contents and local paths.
- Output is generated only after the existing strict trace schema and fixture/harness checks and optional paired screenshot integrity verification. `--markdown` and `--json` are mutually exclusive. `--out` writes the chosen format without overwriting prior evidence, and `--strict` retains exit codes 0 for match, 1 for regression/health drift and 2 for invalid evidence. Deterministic Node subprocess tests exercise redaction, matching runs despite a published version bump, an action regression, output fidelity, and overwrite/flag rejection.
- This adds an inspectable reporting format, not a new A2UI defect, new browser fixture, official conformance claim or real customer demand. The original JSON traces remain necessary for deeper audit. Source-head and final-head GitHub Actions must verify SDK/Python parity, actual Chromium and dependency audit before guarded merge; the historical Windows checkout is not used for local tests. Existing Zod3 HIGH advisory exception remains unresolved until 2026-12-07.

## 2026-11-09 — Browser comparison report path-redaction failures

- Source review found that a malformed `--out` target could expose the absolute local path through Node's native `mkdirSync` or `writeFileSync` error text. Successful Markdown exports also echoed that local path on stderr, despite the content-redaction promise.
- The comparator now distinguishes a blocked output directory from a write failure using fixed, path-free messages while retaining the existing non-overwrite `EEXIST` error. Successful export emits a path-free acknowledgement. No screenshots, action contexts or input contents are logged.
- Offline subprocess regressions exercise a directory as the output target (safe existing-path refusal), a greater-than-255-byte output basename (native write error redaction on Linux), an existing file as the output parent (directory setup error redaction), preservation of existing bytes, and redaction on successful Markdown export. The exact final-head GitHub `sdk-parity`, real Chromium `react-browser`, and `dependency-audit` jobs remain authoritative; the original Windows checkout is not used for tests.
- This fixes a local CLI report confidentiality gap, not an A2UI SDK defect or a vulnerability in the published renderer.

## 2026-11-09 — Browser comparison refuses unchanged severe accessibility failures

- A real Chromium replay can contain an accessibility finding even when the baseline and candidate traces are identical. Previously the comparison considered such a candidate healthy whenever `passed` was true and runtime/console error arrays were empty; an unchanged serious issue could therefore yield `MATCH` with `--strict` exit 0.
- The offline comparator now treats `serious`, `error`, `critical`, and `fatal` accessibility severities as blocking candidate health, while informational `info`, `minor`, `moderate`, and `warning` findings remain nonblocking unless other evidence changes. Unsupported or missing severity values fail schema validation without echoing private finding contents. JSON and redacted Markdown expose only the **count** of blocking findings; `--strict` returns exit 1 even if identical traces retain the same severe issue.
- Deterministic Node unit/CLI tests cover the four blocking severities, four nonblocking severities, malformed evidence, an unchanged severe baseline/candidate pair, Markdown/JSON redaction, and strict exit semantics. Published SDK/Python parity and actual React/Chromium runtime remain verified by GitHub Actions, not by this change alone. This identifies a *lab report classification gap*, not a newly established upstream renderer defect or customer impact; the existing TextField missing-accessible-name `warning` is not reclassified as a severe issue.
- No dependencies, lockfiles, workflows, merger/security policy, sibling repositories or local Windows checkout files changed. The unresolved pinned Zod3 HIGH advisory remains under its narrowly scoped exception expiring 2026-12-07.

## E. Browser screenshot/trace publication preflight (2026-11-09)

- The real Chromium replay captures a PNG and records its SHA-256 in the JSON trace. Previously the evidence publisher required a nonempty buffer and a passed report, but it accepted an arbitrary buffer or stale/missing screenshot digest and created the output directory before trying to serialize the report. That could leave misleading or incomplete artifacts, even though the replay was marked passing.
- The publisher now validates the PNG signature, bounded PNG byte length (32 MiB), exact screenshot SHA-256 and `passed: true`, and pre-serializes JSON **before creating the target directory**. A mismatched digest, invalid PNG, missing hash, failed replay or unserializable report cannot create an output directory. Pre-existing output paths are still never overwritten; filesystem write failures after directory creation are outside this preflight guarantee.
- Deterministic offline Node tests exercise rejection without creating artifacts, uppercase hash acceptance and successful publication of actual fixture PNG bytes. This strengthens saved browser evidence integrity, not official conformance, perceptual pixel comparison, authenticated provenance or a new published SDK defect. Actual React/Chromium and Python parity must be proven by target GitHub Actions rather than local Windows tests.
## E. Focused TextField removal and fresh Chromium remount (2026-11-10)

- In the real published React/Core 0.14 Chromium replay, a user first edits and focuses a TextField bound to `/form/label`. A v0.9 `updateComponents` removes only this editor while the surface, Button and shared model remain alive. The harness asserts the prior DOM node detaches, the focus target remains connected, and no synthetic action fires.
- An agent then changes `/form/label` while no input is mounted. Restoring the **same component ID** must mount exactly one fresh TextField showing that new agent value, not the discarded focused draft. Pointer submission after fresh browser editing and keyboard submission after another agent leaf update must emit exact `submit-edited-form` context and preserve sibling model fields.
- Source commit `f63b78ff3c8ac3cc95177688dd01602ad67ec4d0` passed the target GitHub Actions [run 42719135399](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42719135399): real Chromium/React replay, pinned SDK/Python parity and dependency-audit with the documented Zod3 exception. No Windows-local tests or new upstream bug claims. This exercises another integrated browser lifecycle boundary not covered by a schema-only conformance test; Lit/Angular and external developer feedback remain unverified.

## Live Chromium array-indexed TextField/action replay (2026-11-10)

- The existing published React/core **0.14.0** v0.9 Chromium harness now mounts Text, TextField and Button bound to JSON Pointer paths `/items/0/title` and `/items/1/title` in a two-element array.
- One real browser input edit changes item zero while preserving item one and an unrelated falsy root sibling. A pointer action emits both indexed item values. A subsequent agent leaf update at `/items/0/title` updates the mounted input and Text, then a real Enter action emits the fresh item zero value alongside the unchanged item one. The harness checks exact model and action payloads, and requires no unsolicited actions on typing or model updates.
- Source-only GitHub Actions [run 42726408663](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42726408663) passed all three required jobs: `sdk-parity` including pinned published Python, real Chromium `react-browser`, and `dependency-audit` with the existing narrow unresolved Zod3 exception. **The historical Windows checkout was not tested or altered.**
- Scope and limits: one indexed, two-element array and one real React/Chromium renderer using known-installable published packages, not full JSON Pointer compliance, a novel upstream defect, multi-renderer parity, or commercial evidence.

## Real Chromium HTTP/WebSocket origin isolation (2026-11-10)

- The published React/core 0.14.0 Chromium harness already rejected HTTP(S) requests outside its OS-assigned Vite loopback origin. It now registers Playwright 1.56.1 `browserContext.routeWebSocket` before page creation: only `ws:` connections to the **exact** ephemeral Vite origin may call `connectToServer()`; off-origin attempts are closed by the harness without contacting a server.
- A real Chromium `WebSocket` to a different loopback port is a controlled rejection probe. The browser must observe closure and the route must record the exact probe. The final replay verifies that **no additional** off-origin HTTP or WebSocket request was attempted during subsequent render, streaming, TextField, action, accessibility and deletion checks; otherwise it fails before publishing a successful trace.
- The source-head [GitHub Actions run 42734036101](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42734036101) passed `sdk-parity` (including published Python), actual `react-browser` Chromium, and `dependency-audit` on commit `a7133c653104d9f13840408d886ff3ec4ef4d763`. No local tests ran because the original Windows checkout still has historical untracked `renderer-react/` files; source/test changes were remote-only.
- This closes a **test-harness network-isolation gap**, not an upstream A2UI vulnerability, full sandbox for arbitrary executable scripts, all browser networking protocols, or cross-renderer parity. The narrowly allowed pinned Zod3 HIGH advisory remains unresolved until its 2026-12-07 exception deadline.

## Real Chromium stable-ID Button reorder and action isolation (2026-11-10)

- The published A2UI React/core **0.14.0** real Chromium replay now mounts two sibling Buttons under one Column with distinct sourceComponentId and /left versus /right action-context data paths. It first confirms physical DOM vertical order, exact left pointer action and no action from component/model initialization.
- An incremental v0.9 updateComponents changes **only** the parent child order, keeping both Button component IDs and action declarations unchanged. The harness checks that Chromium's measured Button positions swap, neither Button is duplicated or lost, and reordering emits no agent action.
- An agent changes only the /right leaf; the left value and unrelated root sibling remain intact. A real Enter on the reordered right Button must dispatch the updated right value and its own component ID; a later pointer click on the left Button must still dispatch the original left value and its own ID. The complete accumulated action trace must match exactly.
- Source commit [991dd454ee8e8ff6c4ba1021ff1ac558c33306e0](https://github.com/AKzar1el/a2ui-compat-lab/commit/991dd454ee8e8ff6c4ba1021ff1ac558c33306e0) passed [GitHub Actions #42741307389](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42741307389) with sdk-parity (including the published Python SDK), real react-browser Chromium, and dependency-audit with only the preexisting disclosed Zod3 exception. This was GitHub-only: no Windows-local tests or changes to the historical untracked renderer directory.
- Scope: one pair of Basic Catalog Buttons and one published renderer/version. This closes an integration coverage gap, **not** proof of an upstream A2UI defect, full reconciliation correctness, Lit/Angular parity, or external user demand. Pinned Zod3 GHSA-mrhx-c7xc-m3w5 remains unresolved under its temporary exemption expiring 2026-12-07.

## Real Chromium deletion of reordered sibling Buttons (2026-11-10)

- The existing final `deleteSurface` check in the published React/core **0.14.0** browser replay had a vacuous assertion: it waited for `scalarButton` to detach even though an earlier `updateComponents` already replaced that Button with two live reordered sibling Buttons. That assertion could pass without proving that the **currently mounted** buttons were removed.
- [PR #59](https://github.com/AKzar1el/a2ui-compat-lab/pull/59) source commit [58ea6d756f80cdc8f5e650d19bfbc424032adc52](https://github.com/AKzar1el/a2ui-compat-lab/commit/58ea6d756f80cdc8f5e650d19bfbc424032adc52) retains handles for both visible sibling DOM nodes before deletion, requires each to detach, checks there are **zero** remaining browser Buttons and verifies both captured elements have `isConnected === false`. The existing Enter-key/no-late-agent-action assertion remains, and the deletion checkpoint now reports the count of actually mounted Buttons rather than the old locator.
- Source-head [PR GitHub Actions #42754504965](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42754504965) passed `sdk-parity` (including pinned published Python), actual `react-browser` Chromium regression, and `dependency-audit` under the existing narrow Zod3 advisory exception. **No Windows-local tests were executed**; the historical checkout and untracked `renderer-react/` remained untouched.
- This fixes **coverage of actual renderer deletion behavior** rather than claiming a new upstream SDK defect, broader cross-renderer parity, or customer/revenue evidence. The pinned Zod3 HIGH GHSA-mrhx-c7xc-m3w5 is still unresolved and its narrow exception ends **2026-12-07**.

## Real Chromium structural array reorder and live action rebinding (2026-11-10)

- The existing published React/core **0.14.0** v0.9 browser replay already exercised an editable TextField bound to `/items/0/title`, with Button contexts referencing indices zero and one. It did **not** check how those existing mounted bindings behaved when an agent replaced the entire `/items` array, potentially moving values between indices.
- [PR #60](https://github.com/AKzar1el/a2ui-compat-lab/pull/60) adds a deterministic actual Chromium step that replaces `/items` with reversed values **while keeping the same TextField mounted**. The harness requires the visible Text and input to show the new item at index zero, the original input DOM node to remain connected, both model items and unrelated root fields to be preserved, and no synthetic action on model replacement.
- The same existing Button must then dispatch a real pointer event and Enter-key event whose exact contexts reflect the new ordering of **both** indices, never stale pre-reorder values. Source-head [PR CI #42761195723](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42761195723) passed `sdk-parity` with published pinned Python, real `react-browser` Chromium, and `dependency-audit` with the previously documented Zod3 exception.
- Scope: one published React/core v0.9 integration and one two-item array; this closes a specific browser/replay coverage gap, **not** proof of an upstream defect, complete JSON Pointer array semantics, Lit/Angular parity or commercial demand. Historical Windows checkout and untracked `renderer-react/` were not modified or locally tested. Pinned Zod3 GHSA-mrhx-c7xc-m3w5 remains unresolved under its narrow exception ending **2026-12-07**.

## Real-browser evidence publisher path-redaction regression (2026-11-10)

- The standalone browser-trace comparator already redacted path-bearing native output errors, but the *real Chromium evidence publisher* still included the absolute output directory in its existing-path failure. An unexpected lstatSync, parent mkdirSync, exclusive directory creation or PNG/JSON write failure could also propagate native errors containing private filesystem paths.
- The publisher now issues fixed, path-free failure diagnostics for each filesystem operation while retaining exclusive directory and wx artifact creation. It still refuses to overwrite pre-existing evidence and preflights a passing report, PNG signature/digest and JSON serialization before any artifact directory is created. Filesystem failures *after* creation may leave partial artifacts for inspection, but never report publication success.
- The offline Node regression exercises the existing-directory collision and an actual native ENOTDIR lookup through a parent regular file; it asserts no private path segment appears in diagnostics and original user bytes remain intact. The existing test suite continues to cover successful PNG/JSON publication, no-overwrite, invalid evidence and serialization.
- [PR #61](https://github.com/AKzar1el/a2ui-compat-lab/pull/61) uses remote GitHub-only edits because the historical Windows checkout has untracked renderer artifacts; local Node/Python/Chromium tests were not run. Its final-head sdk-parity, react-browser, and dependency-audit GitHub CI must pass before any exact-SHA merger handoff. This addresses a **lab artifact diagnostic confidentiality gap**, not a newly established defect in upstream A2UI SDKs or evidence of user demand. Zod3 GHSA-mrhx-c7xc-m3w5 remains unresolved under the existing narrow exception through 2026-12-07.

## Browser replay action-route evidence integrity (2026-11-10)

- Source-level review showed that the **lab's own** real-browser trace comparator accepted an apparently passing trace with no replay checkpoints, or actions containing only a name and no originating surface/component or event context. Identical malformed evidence could be reported as a healthy match, despite missing proof of an exercised replay. This is an evidence-schema validation gap, **not** an observed upstream A2UI SDK defect.
- [PR #62](https://github.com/AKzar1el/a2ui-compat-lab/pull/62) requires at least one replay checkpoint and nonempty `surfaceId`, `sourceComponentId`, and object-valued `context` for every observed action. A legitimate rendering-only trace may still contain zero actions. New deterministic offline test cases reject missing/empty route fields, invalid context shapes, and zero-checkpoint reports with path-free, content-free schema errors.
- Source-and-test-head [GitHub Actions #42774534080](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42774534080) passed `sdk-parity` with actual published Python, `react-browser` using actual Chromium and the pinned published React/core packages, and `dependency-audit` with the existing narrowly disclosed unresolved Zod3 HIGH exception. The final documentation/journal-inclusive PR head requires independent CI verification before handoff.
- Scope: stricter local comparison of *reported* browser evidence, not cryptographic attestation, complete A2UI renderer conformance, proof of an upstream bug, or customer demand. No Windows-local Node/Python/Chromium tests or checkout writes were performed because historical untracked `renderer-react/` artifacts must remain untouched. The temporary Zod3 GHSA-mrhx-c7xc-m3w5 exception expires **2026-12-07**.

## Real Chromium live Button event-property rebind (2026-11-10)

- Source-head [CI #42781539793](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42781539793) exercised the published React/core 0.14 pair in actual Chromium. All three required jobs passed, including real Python SDK parity and the existing narrowly disclosed Zod3 dependency-audit exception.
- With two mounted sibling Buttons, a v0.9 `updateComponents` message replaces one Button's event name and action-context model paths **without changing its component ID**. Playwright pointer input emitted the new event with the newly mapped values; subsequent agent model change plus real keyboard Enter emitted the new event with fresh values. The untouched sibling still dispatched its original action against updated data.
- The trace checks that neither agent update emits a synthetic action and that both Buttons remain mounted. This confirms a specific integrated renderer lifecycle contract on the pinned published pair; it is **not** evidence of an upstream bug, a cross-renderer guarantee or paid customer demand. Historical Windows checkout was not modified or used for tests.

## Real Chromium focus-preserving live Button action update (2026-11-10)

- [PR #64](https://github.com/AKzar1el/a2ui-compat-lab/pull/64) extends the real published React/core **0.14.0** Chromium replay beyond the earlier same-ID action hot-swap: it focuses the live right sibling Button and retains its real DOM handle before an agent replaces **only** that Button's action name/context. The updated component must keep the same connected DOM node and active browser focus; the agent update must not emit an action.
- Actual Chromium **Space without an explicit refocus** must route to the new `choose-right-focused` event with current `/right` and `/left` model values and the original `pick-right` source component ID. The existing sibling-action and final surface-delete assertions remain intact; action traces must match exactly.
- Source commit `16e02c086c86fad5b80fa78fab609c0fd83a3174` passed [GitHub Actions #42789620328](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42789620328): `sdk-parity` including published Python, real `react-browser` Chromium (**41 checkpoints / 49 agent events / zero runtime errors**) and `dependency-audit` with the existing narrow unresolved Zod3 HIGH exception. No Windows-local npm/Python/browser tests were run; the old checkout and untracked `renderer-react/dist/` remain untouched.
- This is one integrated renderer keyboard/focus regression on a pinned published release pair, **not** proof of an upstream A2UI defect, other renderers, complete accessibility conformance, external users or paid demand. The Zod3 GHSA-mrhx-c7xc-m3w5 exception expires **2026-12-07**.

## Native held-Space release across a live Button action update (2026-11-10)

- The published React/core 0.14 real-Chromium suite already tested an A2UI Button action replacement **before** the next Space press. It did not exercise an in-flight native keyboard activation when the agent changes that focused Button's event between Space **keydown** and **keyup**.
- [PR #65](https://github.com/AKzar1el/a2ui-compat-lab/pull/65) keeps the physical `pick-right` Button mounted and focused; Playwright holds Space down, applies a same-ID `updateComponents` event rebind, and then releases Space. The test requires no early keydown action or synthetic agent-update click; exactly one release action must use the replacement event `choose-right-on-release` with the current independent `/right` and `/left` values.
- Source SHA `31cff9384b3d0c6d9679c7115733ec70e81d88d0` passed [CI #42797531292](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42797531292): `sdk-parity` including published Python, actual `react-browser` Playwright Chromium, and `dependency-audit` with only the previously disclosed narrow Zod3 HIGH exception. No local Windows npm, scan, Python or Chromium tests were run; the original untracked renderer artifacts remain untouched.
- This is deterministic coverage of an integrated native keyboard/action lifecycle boundary on the pinned published package pair, **not** proof of an upstream bug, general IME or accessibility conformance, Lit/Angular behavior, or commercial interest. The Zod3 GHSA-mrhx-c7xc-m3w5 remains unresolved under a narrow exception expiring 2026-12-07.

## Real Chromium pointer release after deleting a pressed Button (2026-11-10)

- The published React/core **0.14.0** Chromium replay already proved that Buttons detach when an agent deletes their surface, and that a later Enter key cannot emit an old action. It did not exercise an **in-flight physical pointer press** crossing the deletion boundary.
- On the live reordered right sibling Button, Playwright locates its visible physical bounds, moves the actual Chromium mouse, sends `mousedown`, and requires no completed action yet. The agent then sends a v0.9 `deleteSurface` before `mouseup`. Both sibling Buttons must detach, there must be zero remaining Buttons, and releasing the mouse must not emit a stale event or resurrect the deleted surface.
- Source SHA `7cd5e665055c6d8a0d911cddeec6c89bde0b4ac0` passed [GitHub Actions #42805853060](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42805853060): `sdk-parity` (including published Python `a2ui-core==0.5.0`), actual `react-browser` Playwright Chromium and `dependency-audit` under the existing narrowly documented unresolved Zod3 HIGH exception. The original Windows checkout and untracked renderer artifacts were not modified or locally tested.
- This closes an integrated browser replay **test coverage** gap, not proof of an upstream A2UI defect, all pointer/touch event sequences, other renderers or external commercial demand. The Zod3 GHSA-mrhx-c7xc-m3w5 temporary exception expires **2026-12-07**.

## Real Chromium same-ID surface re-creation after teardown (2026-11-10)

- Earlier Playwright tests verified a deleted A2UI surface detaches its mounted Buttons and cannot dispatch a late action. They did **not** verify a second agent session reusing the **same** surface ID and component ID after the first deletion. Old subscriptions, stale context closures, or duplicate rendering were not excluded by that coverage.
- [PR #67](https://github.com/AKzar1el/a2ui-compat-lab/pull/67) adds one bounded actual Chromium replay on the published React/core **0.14.0** pair: delete `action-replay`, then recreate that exact surface ID and a new-generation `pick-right` component ID; require exactly one live Button, an isolated new model, and zero synthetic actions during creation. The new Button must emit the new `choose-right-recreated` event and only `second generation` context through both real pointer and keyboard input. A second deletion must clear the surface, DOM and model without leaked actions or runtime/network errors.
- Source SHA `4ccb620f32a1695c8db7a48ba5409a9a946dc806` passed [CI #42813725425](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42813725425): pinned published Python `sdk-parity`, actual Playwright `react-browser` (**44 checkpoints / 52 agent events / no runtime errors**) and `dependency-audit` with only the existing narrowly documented, still-unresolved Zod3 HIGH exception. No Windows-local npm/Python/browser tests were run, and historical untracked `renderer-react/` files remain untouched.
- This closes a specific real-renderer lifecycle **coverage gap**; no upstream A2UI defect, general cross-renderer parity, or commercial demand is claimed. The Zod3 GHSA-mrhx-c7xc-m3w5 exception expires **2026-12-07**.

## Real Chromium pointer-held action replacement (2026-11-10)

- Earlier pinned published React/core **0.14.0** Playwright tests checked a Button action rebind while native Space was held and a mouse release after deleting a pressed Button. Neither exercised a **same-mounted-Button event replacement between physical mousedown and mouseup**.
- [PR #68](https://github.com/AKzar1el/a2ui-compat-lab/pull/68) holds the real Chromium pointer over the visible right Button, changes only that component's A2UI event while pressed, and asserts the identical DOM node stays connected with no early/synthetic action. Native mouse release must dispatch exactly once using the **replacement** event `choose-right-on-pointer-release` and fresh independent `/right` and `/left` values; all prior browser regressions remain mandatory.
- Source commit `4209cf846322874f0311cd94620df48ee3011f31` passed [PR CI #42822364857](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42822364857): `sdk-parity` including published pinned Python, real `react-browser` Chromium (**45 checkpoints, 53 events, no runtime errors**) and `dependency-audit` with only the existing explicitly unresolved Zod3 HIGH exception through 2026-12-07. No Windows-local tests were run. Historical checkout and untracked `renderer-react/` were preserved.
- This is measured **real-renderer lifecycle coverage**, not evidence of an upstream SDK defect, a generalized touch/IME guarantee, new vulnerability or external commercial demand. The Zod3 GHSA-mrhx-c7xc-m3w5 advisory remains unresolved.

## P0: Fail-closed replay snapshot-data completeness (2026-11-10)

- Previously, the lab's `compareCaptureReports` and `compareActionReports` could report `MATCH` for two otherwise well-formed **identically incomplete** reports after a `data` key was removed from the same snapshot in both. Comparing missing properties produced equality even though neither report recorded the SDK's observable data model at that step. This was a false-positive **in our own evidence comparators**, not an A2UI SDK defect.
- The actual pinned published-SDK v0.9 replay producer now writes explicit `null` for uninitialized data and never omits `data` in capture/action snapshots. Both comparators refuse a missing or `undefined` `data` value, even when both inputs omit the same property. The regression tests start with real published SDK capture/action reports and then deliberately remove a field in **both** inputs, so a false match cannot pass unnoticed.
- Source commit `0ab00640fc612bb206a010e47a9fc86254155669`: [GitHub Actions PR CI #42831981217](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42831981217) completed successfully on all three jobs. SDK parity ran **104 Node tests, 0 failed**, including the new actual-SDK report tests, and the pinned published Python parity; the independent real React/Chromium browser job passed, as did dependency-audit subject only to the existing **unresolved** Zod3 HIGH exception.
- No Windows-local npm, Python or Chromium tests were performed because the canonical checkout remains on a historical branch with untracked `renderer-react/`; edits were GitHub-only. These mutations prove a lab report-integrity safeguard, not a new published SDK disagreement, browser-visible failure or customer demand.

## P0: Fail closed on incomplete and misrouted action evidence (2026-11-10)

- The pinned v0.9 action report comparator previously accepted action objects with no required name, originating surface, source component or context, and did not verify that each emitted action matched the originating tap snapshot. Two identically corrupted reports could therefore compare as `MATCH`. This is a **lab evidence integrity** issue, not a claim of an upstream A2UI SDK defect.
- [PR #70](https://github.com/AKzar1el/a2ui-compat-lab/pull/70) now requires a nonempty action name, surface ID, source component ID, object context, and consistency between each recorded tap and its emitted action's surface/component. Deterministic regressions start with real published-SDK action replay output, corrupt identical copies of action fields/routes, and demand refusal rather than a false match. Context values remain redacted in comparison output.
- Source commit `204cae0ca5c050fe3cbb45d8d48ea244cbb539da`: [GitHub Actions CI #42841949721](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42841949721) passed all three required jobs: `sdk-parity` (Node tests plus pinned published Python), actual `react-browser` Chromium, and `dependency-audit` subject to only the documented **unresolved** Zod3 HIGH exception until **2026-12-07**. Final journal-inclusive PR SHA requires independent final-head CI before any merger handoff.
- No Windows-local tests were run because the historical checkout retains untracked `renderer-react/`. No dependency manifest, lockfile, workflow, security policy, merger configuration or unrelated repository/scheduler was modified.

## P0: Path-free filesystem diagnostics for local capture replay (2026-11-10)

- The local v0.9 JSONL capture CLI previously printed the resolved absolute `--out` file path after a successful write; native `statSync`, `readFileSync`, `mkdirSync` and `writeFileSync` failures also propagated error messages containing private capture paths. This was a **local CLI disclosure risk in logs**, not an A2UI SDK defect.
- [PR #71](https://github.com/AKzar1el/a2ui-compat-lab/pull/71) now reports path-free input inspection/read, output directory preparation and report write errors, with a path-free success receipt. It preserves the input size bounds and exclusive `wx` write semantics so existing evidence is never overwritten. Deterministic subprocess regressions check missing input, successful report output, existing output, blocked parent directory and a directory used as the output path; a private path sentinel must never occur in CLI diagnostics.
- Source commit `86638d4ae0018dc3e0ac5541ecf0925f6d8a65d2` passed [GitHub Actions CI #42851842885](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42851842885): `sdk-parity` (including published Python), actual `react-browser` Chromium and `dependency-audit` with only the pre-existing **unresolved** Zod3 HIGH exception expiring **2026-12-07**. The historical Windows checkout has untracked `renderer-react/`; no Windows-local npm/Python/browser tests or source edits were performed.
- This is a bounded improvement to confidentiality of capture-processing diagnostics, not a guarantee against secrets deliberately included in generated report contents or a claim about all other CLIs, published upstream defects, or external demand.

## P0: Reject ghost Button taps and duplicate live component evidence (2026-11-10)

- Before [PR #72](https://github.com/AKzar1el/a2ui-compat-lab/pull/72), two *identical* action replay reports could claim `MATCH` when both routed a Button tap and the recorded action to the same invented component ID absent from the live component snapshot. Duplicate component IDs in an SDK Map-derived snapshot were accepted as well. This is a **lab evidence-integrity false positive**, not an upstream A2UI bug.
- A regression generated from the **actual pinned published-SDK action replay** mutated both reports identically; test-only commit `a0e17bc9b8b41ac686beec0175a29b885eb5109b` intentionally failed [GitHub Actions CI #42862520933](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42862520933) at `Missing expected exception`, proving the false match. The existing browser and dependency jobs were green.
- Source fix `864691b4d47e775d23af1365c63f9938c5125bf7` validates unique component IDs in every action snapshot and requires a tap to target a component present in that snapshot. [GitHub Actions CI #42862734568](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42862734568) passed `sdk-parity` (including published Python), real React/Chromium `react-browser`, and `dependency-audit` with only the existing **unresolved** Zod3 HIGH exception expiring **2026-12-07**.
- Windows-local tests were not run: the historical source checkout still has untracked `renderer-react/` and was left untouched. This proves a deterministic fail-closed comparator invariant, not a new SDK disagreement or customer interest.

## P0: Refuse duplicate capture component IDs (2026-11-10)

- A v0.9 capture replay snapshot records mounted components from the actual published `@a2ui/web_core` SDK's component `Map`, which cannot contain duplicate IDs. Before this change, `compareCaptureReports` validated only that IDs were nonempty strings: two **identically impossible** reports containing the same duplicated component ID compared as `MATCH`. This was a **local evidence-integrity false positive**, not an upstream SDK defect.
- The deterministic regression replays committed `lifecycle-v09.jsonl` through the published SDK, duplicates one captured mounted component ID in **both** report copies, and requires refusal. Test-only commit `9743b62b4b4a7edcf8788e05147ecd1a987c6dcf` failed [GitHub Actions #42872336503](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42872336503) precisely at `Missing expected exception` in the new comparator test. That red run's dependency-audit passed; no unrelated failure was used as proof.
- The one-line validator fix at source SHA `1eb0dac97e20a5dfe7a67238e95212ca2cc09b41` requires each snapshot's component IDs to be unique. [Source CI #42872515059](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42872515059) completed successfully in all required jobs: `sdk-parity` (including pinned published Python), actual `react-browser` Chromium and `dependency-audit`. Final documentation/journal-inclusive head still requires its own exact-head CI before merger handoff.
- The historical Windows source checkout has untracked `renderer-react/` and was preserved; no Windows-local tests, dependency/workflow/security/merger changes, other repositories, secrets or paid services were involved. Zod3 HIGH GHSA-mrhx-c7xc-m3w5 remains **unresolved** under the dated exception through **2026-12-07**.

## Real Chromium held-Space keyup after recreated surface deletion (2026-11-10)

- [PR #74](https://github.com/AKzar1el/a2ui-compat-lab/pull/74) extends the existing published React/core **0.14.0** Chromium same-ID recreation scenario. Prior tests proved held Space across an action rebind and held pointer release across surface deletion; they had not crossed a deletion boundary between native **Space keydown and keyup** on a focused Button recreated with reused IDs.
- After the new-generation Button handles independent real pointer and Enter activations, Playwright physically focuses it, presses and holds Space, asserts no premature action, sends the A2UI `deleteSurface` message, observes the Button detach, then releases Space. The entire action trace must remain unchanged, with no ghost/stale action; the existing final model/DOM, runtime/console, and HTTP/WebSocket isolation checks remain enforced. A named checkpoint identifies this exact native event boundary.
- Source SHA `1f36b0facffe33ccd6d93d9078b2d589c72f0281` passed [GitHub Actions #42882774084](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42882774084) on **sdk-parity** (including published Python), actual **react-browser** Playwright Chromium, and **dependency-audit** with only the documented **unresolved** Zod3 HIGH exception through **2026-12-07**. The docs/journal-inclusive final SHA needs its own exact-head verification before merger handoff.
- This provides one real-browser regression guard for an integrated lifecycle transition. It does **not** establish an upstream A2UI defect, generalized keyboard or accessibility compliance, other-renderer parity, or commercial interest. Only target GitHub branch APIs were used; historic Windows checkout and untracked `renderer-react/` were not modified or locally tested.

## Root CLI report-output path privacy (2026-11-10; PR #75)

- The root `scan` and `doctor` CLI's `--out` success diagnostic previously echoed the caller's full private output path. Failed parent-directory creation also surfaced filesystem paths through Node errors; an `EEXIST` from a regular-file parent was inaccurately described as an existing report.
- Deterministic subprocess regression on both real offline CLI verbs reproduced the successful-write exposure in [test-only CI #42893052970](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42893052970). [Intermediate CI #42893309994](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42893309994) reproduced the separate blocked-parent classification error before its repair.
- The CLI now emits a path-free success receipt, wraps parent-creation failures separately from exclusive `wx` file creation, retains explicit no-overwrite rejection of existing output files, and suppresses unneeded error stacks. [Source CI #42893494618](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42893494618) passed `sdk-parity` (published Python SDK), the actual Chromium `react-browser` harness and `dependency-audit` with only the preexisting **unresolved** Zod3 HIGH exception through 2026-12-07.
- Target-only GitHub API source/test changes; no Windows-local npm, Python or browser execution, no unpublished SDK or upstream defect claim. PR #75 needs independent final docs/journal-inclusive CI and exact-head merger handoff before integration.

## E. Shared headless replay report output-path privacy (2026-11-10)

The shared `src/report-output.mjs` helper for the three offline published-SDK headless report commands (`replay-report`, `replay-action-report`, `recovery-report`) previously printed the absolute `--out` path on success. Parent-directory creation errors could also expose the private report destination in native filesystem diagnostics. This gap is distinct from the capture-specific and root `scan`/`doctor` CLI privacy fixes.

- New deterministic subprocess assertions check each command's successful report write, existing-output refusal and blocked-parent error. They reject the private temporary directory in diagnostics without including that directory in a public test-failure message.
- [Test-only CI #42902712506](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42902712506) **failed as expected** at the success-path privacy assertion for all three commands on SHA `4c5b2a7940c3a5017bb3b6534350601961354a88`.
- Minimal helper fix at SHA `b88edd76084931cb04ea493fd6973ee750925f81`: path-free success notification, separate redacted parent-directory and non-`EEXIST` write diagnostics; existing-output refusal and exclusive `wx` no-overwrite remain unchanged.
- [Source green CI #42902958968](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42902958968) **passed** all required `sdk-parity` (published Python), real Chromium `react-browser`, and `dependency-audit` (only the previously documented **unresolved** Zod3 HIGH exception through 2026-12-07). No Windows-local tests were run. This is a CLI privacy regression, not a novel A2UI SDK defect or customer-demand signal.

## Real Chromium held-pointer action uses latest streamed model (2026-11-10; PR #77)

- The pinned published React/core 0.14.0 Chromium harness already covered action *definition* replacement while Space or the mouse button was held. It did not yet cover a new agent `updateDataModel` delivery **between native mouse down and up** on the same live Button. A stale context snapshot at pointerdown could silently produce an action with superseded agent model data; this is a **regression risk**, not a reproduced SDK defect.
- [PR #77](https://github.com/AKzar1el/a2ui-compat-lab/pull/77) extends the existing real Playwright replay to hold a physical pointer press, apply `updateDataModel` for the referenced value through the published SDK, confirm that the pressed DOM element remains connected and no action was fired early, and then release the mouse. The sole resulting `choose-right-on-pointer-release` action must carry `east during press` (current) instead of `east updated` (pre-press). The model is restored before the preexisting surface-deletion/recreation cases.
- Source SHA `9e9d0bc09624acc47d5dbb5ef3e907b441640580` passed [GitHub Actions push CI #42912432335](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42912432335): published JS/Python `sdk-parity`, real React/Chromium `react-browser` with **47 checkpoints, 54 captured actions, no runtime errors**, and `dependency-audit` under only the unchanged **unresolved** Zod3 HIGH exception expiring **2026-12-07**.
- This provides a deterministic offline integration guard for event timing and model freshness; it does not establish another-renderer result, previously broken SDK behavior, broader accessibility compliance, or external market interest. Remote-only A2UI GitHub changes; original Windows checkout and untracked `renderer-react/` were not edited or locally tested. Documentation/journal-inclusive final CI and exact-SHA PR-body merger handoff are separate integration gates.

## Fail-closed published release matrix validity (2026-11-11; PR #78)

- Before this change, a schema-v1 release manifest with zero cases was accepted, so `probeAllReleases().ok` could return `true` without any npm or published-A2UI package check. A case listing only React runtime packages, but omitting the pinned A2UI SDK pair, could also be accepted as a purported compatibility probe. Duplicate case IDs could obscure which baseline result changed. This is a **lab evidence integrity** defect, not an upstream SDK bug.
- [Test-only SHA `33a14f6`](https://github.com/AKzar1el/a2ui-compat-lab/commit/33a14f6de139593aa056b58eb218e6ad5af7a3c9) produced two expected failures in [GitHub Actions #42921125362](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42921125362), proving empty/incomplete-case and duplicate-ID validation were missing. All other 110 Node tests passed in that run.
- The minimal `src/releases.mjs` fix rejects empty or oversized case arrays, missing/duplicate/malformed case IDs, absent published `@a2ui/react` or `@a2ui/web_core`, invalid package objects and unpinned versions **before launching npm**. It leaves the two checked-in 0.14/0.15 cases, their expected observations and opt-in network probe unchanged.
- [Source SHA `785e25f`](https://github.com/AKzar1el/a2ui-compat-lab/commit/785e25f2bc2465a4e2bed6e60b592a1d975863f0) passed [GitHub Actions #42921202317](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42921202317): `sdk-parity` (Node, pinned published Python and offline scans), actual `react-browser` Chromium, and `dependency-audit` under the unchanged **unresolved** Zod3 HIGH exception through **2026-12-07**. No live npm registry probe was performed, so this does not re-confirm external package availability.
- Remote GitHub-only source/test edits; the historic Windows checkout and untracked `renderer-react/` remain untouched, and no Windows-local tests were run. No dependency manifests, lockfiles, workflows, merger policies, other repositories, task schedules, paid services or user data changed.

## 2026-11-11 — Native Space release after fragmented UTF-8 model delivery (real Chromium)

- Gap: the existing real React replay checked live Button action rebinding under held Space and model freshness under held pointer, but did not test an agent model message delivered as byte-fragmented JSONL while Space was held down. A stale keydown snapshot or premature partial-frame mutation would be observable only at the native keyup boundary.
- [PR #79](https://github.com/AKzar1el/a2ui-compat-lab/pull/79) extends `renderer-react/scripts/browser-regression.mjs` with a physical Chromium Space keydown, 2-byte UTF-8 chunk delivery of a published-SDK `updateDataModel` message containing a multibyte Unicode value, frame-completion checks, same-connected-Button/focus preservation, zero premature actions, and **exactly one native keyup action** carrying the newly committed model value. It restores the previous model value before subsequent tests.
- Source commit `3163a1244e9fbbd47601636b7ba6a396a1b06965` passed [A2UI push CI #42929620461](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42929620461): 112/112 Node tests; published Python `a2ui-core==0.5.0` parity; **48 real Chromium checkpoints / 55 agent events / no runtime errors**; and dependency-audit with only the unchanged, **unresolved** Zod3 GHSA-mrhx-c7xc-m3w5 exception expiring 2026-12-07.
- This is prospective end-to-end replay coverage, **not** evidence of a previously broken published SDK or an unreported upstream vulnerability. No Windows-local tests, npm release probes, paid services, unrelated repositories, workflow or dependency changes.

## 2026-11-11 — Mouse release after same-ID surface recreation (real Chromium, PR #80)

- The existing published React/core 0.14.0 replay covered held-pointer model/action updates and releases after deleting a pressed surface, but not a full **surface-ID and Button-ID reuse before the old press is released**. A stale event route could otherwise dispatch an obsolete or accidental new-generation action. This is an integration **regression risk**, not a confirmed upstream SDK defect.
- [PR #80](https://github.com/AKzar1el/a2ui-compat-lab/pull/80) adds a physical Chromium pointerdown on a generation-A Button, a published SDK surface delete/create with the same surface and component identifiers but distinct event name/model, then native mouseup. Assertions require old DOM detachment, exactly one new Button, no premature event, **zero ghost actions on release**, and exactly one subsequent explicit click carrying the new generation's Unicode model (`fresh 🌱`) and `new-generation` event. The final published JSON trace is checked against the complete action history, with no runtime, React console, SDK or off-origin network errors.
- Source commit `7b489990860a7de35ecf18beddb0ced28e99f397` passed [GitHub Actions CI #42936770436](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42936770436): `sdk-parity` including published Python parity, actual Chromium `react-browser` (**49 checkpoints / 56 agent events / no runtime errors**), and `dependency-audit` with only the previously documented **unresolved** Zod3 HIGH exception expiring 2026-12-07. No Windows-local tests or external npm release probe were run.
- Entire change was performed via target-repository GitHub APIs on a feature branch. Historic local checkout/untracked `renderer-react/` were not modified; no dependency manifest, workflow, security/merger policy, other repository, paid service or scheduler changes. This test does not demonstrate a previously observed SDK defect, other renderer behavior or commercial traction.


## 2026-11-11 — Redacted review artifact export (PR #81)

- Product gap: the offline published-SDK capture and action comparators already emitted value-redacting JSON or terminal text, but offered no exclusive saved, human-readable Markdown artifact for an integration review. Sharing raw replay reports risks exposing captured data-model values or action contexts. This adds a bounded review workflow; **no external adoption, customer demand or revenue has been demonstrated**.
- [PR #81](https://github.com/AKzar1el/a2ui-compat-lab/pull/81) extends `src/capture-compare-cli.mjs` with `--markdown` plus `--out FILE` in capture and published-SDK action modes. Markdown includes only pass/drift, step counts, changed step-field labels and up to 100 changed action indices; it excludes captured values, action contexts and untrusted implementation strings. Exclusive creation forbids overwrites/symlink clobbering; filesystem diagnostics omit input/output paths, and strict 0/1/2 status semantics remain intact.
- Deterministic acceptance tests replay the actual pinned published-SDK lifecycle capture and Button action report, then use **synthetic** private-value mutations. They assert Markdown drift visibility and sensitive-value redaction, preserved existing evidence and input files, mutually exclusive output flags, and path-free failures for missing inputs and blocked output directories. Neither an upstream SDK bug nor browser behavior is newly claimed.
- Source commit `316777c0a5d922f538f003f202019094e8a85809` passed [GitHub Actions #42945353168](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42945353168) across `sdk-parity` (including published Python), real `react-browser` and `dependency-audit` (the existing **unresolved** Zod3 HIGH exception expires 2026-12-07). Additional path-redaction acceptance test commit `185f85e095122fd94a72669e1d84c62c54c5c79e` requires final exact-head CI before merger handoff.
- Changes use target-repository GitHub APIs; **no Windows-local tests**, npm release probes, cloud services, external deployment, dependency/security workflow changes, or other-repository modifications. Existing local untracked `renderer-react/` preserved.

## 2026-11-11 — Producer-controlled implementation metadata redaction

- **Observed harness privacy defect:** The existing offline capture/action comparator's default text and JSON outputs copied the `implementation` string from caller-supplied report JSON verbatim. Two otherwise identical reports could be reported as MATCH while printing an embedded private marker and forged newline. This affects generated review evidence, not an A2UI upstream package vulnerability.
- **Failing regression:** Test-only commit `ff1d3c38445b36c718bb231b05ee789210a4fad3`, [GitHub Actions #42950810813](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42950810813), failed the new leakage assertion with the synthetic marker and injected line; the other 115 Node tests passed and the actual Chromium and dependency gates succeeded.
- **Fix:** Source commit `7c6b8cafba770c1b4b98fb5b468ee5fa23431665` preserves only bounded, canonical published `@a2ui/web_core@x.y.z` implementation labels (optionally `MessageProcessor`) in text/JSON comparison summaries and replaces every untrusted free-form label with `unverified implementation`. Markdown was already label-free. The test covers both the actual published-SDK lifecycle capture and actual published-SDK Button action report across text, JSON and Markdown, with synthetic poisoned metadata; no customer data was used.
- **Source CI:** [GitHub Actions #42950956634](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42950956634) passed `sdk-parity` (Node plus pinned Python), real Chromium `react-browser`, and `dependency-audit` with only the existing **unresolved** Zod3 HIGH exception expiring 2026-12-07. No Windows-local npm/Python/browser tests or live npm release probe were run. This guards against output disclosure; it is not cryptographic provenance authentication or an external adoption signal.

## 2026-11-11 — Single-capture value-free replay summary capability (PR #83)

- **Developer workflow gap:** Existing `replay-file.mjs` provides a complete headless published-SDK capture trace, including data-model values and IDs; sharing it can expose captured content. The existing capture comparator only produces a narrow redacted artifact from **two** full reports. A single-run structural summary is a distinct offline triage capability, not a published A2UI bug or demand validation.
- **Test-first proof:** [test-only GitHub CI #42957697184](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42957697184) failed exactly the new `--summary` acceptance test because the CLI rejected the flag; its other required CI jobs succeeded. The test replays a real pinned published-SDK lifecycle fixture with a synthetic private data value, checks all five ordered steps, no value/ID/digest/provenance in output, deterministic optional chunk verification, exclusive output and no overwrite.
- **Fix:** Source commit `f4e3ca8c645612fed596b87b3b23ed4c75381e66` adds opt-in `--summary` with ordered per-step surface-presence and component/action **counts**, explicitly excluding full model/action state, component/surface IDs and capture digest. [Source GitHub Actions #42957826457](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42957826457) succeeded in `sdk-parity` (Node and published Python), real `react-browser` and `dependency-audit` (existing **unresolved** Zod3 HIGH exception expires 2026-12-07).
- **Limits:** Structural metadata can remain sensitive. No browser UI is run by this flag; existing Chromium CI is independent. No third-party users, revenue or external adoption measured. This remote-only PR preserves the older Windows checkout and untracked renderer files; there are no Windows-local test claims, network-dependent release probes, dependency/workflow changes or paid services.

## 2026-11-11 — Event-kind timeline in value-free capture summaries (PR #84)

- **Developer problem:** The opt-in `replay-file --summary` report previously showed structural counts without identifying which A2UI lifecycle message produced each observation. Debugging event order required opening potentially private raw JSONL. The new `operation` field is chosen only from four hard-coded v0.9 message keys, with `unclassified` for missing/ambiguous keys; `actionsEmitted` shows the current minus previous published-SDK cumulative action count. No producer-supplied operation names, values, IDs, capture digests or arbitrary action payloads are forwarded.
- **Failing acceptance proof:** Test-only SHA `3af93f96443bdf7631e5ca108d9d9951e71ec99a`, [CI #42964301743](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42964301743), failed precisely the new five-step timeline assertion while actual Chromium and dependency gates succeeded. Source/docs CI [#42964407116](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42964407116) initially failed because an existing privacy regex forbade the now-intentional literal protocol name `updateDataModel`, not because a captured private value leaked. The test was narrowed to continue forbidding all raw data, identifiers, implementation metadata and sentinel content.
- **Fix / verification:** Source `1068ec3d931b7956d10f800e1986f3f8036c5a1a`, corrected privacy-test commit `171e47f15c0aa9f692dd057da8af4015a8a70d79`, [CI #42964579351](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42964579351) succeeded in `sdk-parity` (including pinned Python), real `react-browser` and `dependency-audit` under the existing **unresolved** Zod3 HIGH exception to 2026-12-07. Published-SDK lifecycle fixture asserts `createSurface, updateComponents, updateDataModel, updateDataModel, deleteSurface` with zero outbound actions and preserved privacy boundaries; full raw replay behavior is unchanged.
- **Limits:** Captured event order is structurally sensitive despite omitting values, so inspect before sharing. The CLI is headless; separate Chromium CI does not make this an actual browser trace of that input. This is a tested usability capability, not a novel upstream SDK defect, proof of user demand or revenue. All edits used authorized target-only GitHub APIs; no Windows-local npm/Python/browser tests or release registry probe were performed.

## Privacy-reduced workflow structure comparison (2026-11-11)

The new optional `src/summary-compare.mjs` compares two value-free
`replay-file --summary` artifacts for bounded structural drift. An offline
acceptance test first generates a summary using the actual pinned published
`@a2ui/web_core@0.15.0` MessageProcessor, then uses synthetic
structural mutations to verify step insertion/removal, changed operation labels,
component counts, coverage drift, strict exit codes, private-field refusal and
exclusive no-overwrite evidence writes.

Source/test commit `a9b97b04afe17445953bf5f389b20d7a7f239ef0`
passed [GitHub Actions #42978534811](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42978534811)
with `sdk-parity` (including pinned Python), real `react-browser`
and `dependency-audit` (documented unresolved Zod3 exception). The
test-only push run was cancelled by subsequent source push and is **not**
evidence of an observed failing test. No Windows-local tests were run.

This is a local developer capability and acceptance proof, **not** a new
published SDK defect, equivalence of confidential captures, cross-renderer
certification, verified customer use or revenue.

## Direct structural baseline check from a private JSONL capture (2026-11-11)

The opt-in `src/summary-compare.mjs --before baseline-summary.json --after-capture private-new.jsonl --strict` path replays the new local JSONL using the existing **pinned published** `@a2ui/web_core@0.15.0` headless CLI and compares the safe structural summary in memory. It creates no intermediate report, preserving the private capture locally and emitting only allowlisted operation labels, step indices, counts and coverage flags. `--verify-chunks` opt-in remains bounded by the existing 512 KiB replay limit. A deterministic test changes private model values (MATCH by design), inserts an additional legal model update (DRIFT), exercises chunk-verified equality, refuses malformed private capture data, mutually exclusive flags and evidence overwrite. This is **structural workflow** regression detection, not value-level same-capture SDK parity or browser evidence. GitHub Actions receipts and exact head SHA must be recorded only after independent verification; no Windows-local test pass is asserted.

## 2026-11-11 — Two private JSONL captures compared without intermediary reports

- User-visible capability: the offline `summary-compare.mjs` CLI accepts `--before-capture` and `--after-capture` together. Both are processed independently with the pinned published `@a2ui/web_core@0.15.0` v0.9 MessageProcessor, and the emitted comparison contains only allowlisted structural fields. Existing saved-summary modes remain intact.
- Test-first proof: test-only commit `24e4bc34abf18eabdc4716942ac48a7d3e916c72`, [CI #42994354347](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42994354347), failed two new regression tests with the CLI usage rejection (exit 2 instead of the required MATCH/DRIFT outcomes). This is a missing **product CLI capability**, not a demonstrated upstream defect.
- Source implementation commit `874f08b9f5225c16aae6fab5aa2d59f631a4b41a` passed all three checks in [CI #42994565049](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/42994565049): SDK/real Python parity, actual React/Chromium tests and dependency audit with only the documented unresolved Zod3 HIGH exception to 2026-12-07. These are GitHub CI claims only; the historical Windows checkout was preserved and no local tests were run.
- Acceptance: value-only edits MATCH, an inserted valid lifecycle update DRIFTS with strict exit 1, optional byte-chunk verification runs on both private sides, contradictory flags and invalid private JSONL fail without leaking paths or values, and no intermediate report is materialized. Outputs still expose workflow pattern and event counts, so they are not anonymized. No external adoption/revenue or new SDK defect claimed.
- PR [#87](https://github.com/AKzar1el/a2ui-compat-lab/pull/87) is a guarded-merger candidate only after its complete docs/log-inclusive head passes all three CI jobs and a single exact-SHA body handoff is verified. No dependency, workflow, security-policy or merger configuration change.

## Private-capture React/Chromium replay (2026-11-11)

- Developer workflow gap: the 49-checkpoint Playwright regression was tied to
  a fixed fixture. A separate bounded local JSONL runner now applies actual
  v0.9 capture messages to the published React/core 0.14.0 renderer, observes
  live DOM surface/Button counts, and can opt into one real pointer action.
  Values, IDs, action contexts and paths are excluded from the report.
- The capture query mode starts from an empty surface so the synthetic fixture
  does not contaminate a developer-provided session. Normal browser regression
  startup and its 49 checkpoints are unchanged.
- CI #43011185289 reproduced a malformed test fixture newline; #43011325725
  then showed an initially empty React section is attached but hidden before
  the first createSurface event. Both were harness implementation mistakes,
  not new A2UI published-SDK defects. Fix head
  b00069ccebb484f458795c306f50a8c25ea621c1 passed CI #43011497182:
  sdk-parity including pinned Python, real React/Chromium browser replay and
  dependency-audit with the known unresolved Zod3 exception ending 2026-12-07.
- The verified synthetic browser acceptance replays three messages, mounts
  one Button, and sends one genuine Chromium pointer event. It does NOT prove
  arbitrary external capture compatibility, pixel visual equivalence, all
  renderer versions, customer adoption, revenue or anonymization.

## Fail-closed private React capture replay (2026-11-11; PR #89)

- PR #88 merged via the unchanged A2UI-only guarded merger [#43019171469](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/43019171469) as main `34fc5e147db969cb48896eecf1969effd27e4792`. The independent main [CI #43019202598](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/43019202598) passed published Node/Python SDK parity, actual Chromium and the narrow existing dependency audit.
- A new deterministic Node-exported `runBrowserCapture` test uncovered a consumer-visible failure-mode weakness: a capture with only an update for an absent surface produced an `A2uiIntegrityError` whose message exposed the caller-supplied surface ID to **programmatic callers**. The command-line entrypoint already caught errors generically; do not claim it printed the ID. The deliberately failing test-only SHA `145a943db5df0c8e1a547f5fdd0644dbc956a2ab` and [CI #43019456963](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/43019456963) provide the observed exception evidence.
- The fix rejects captures without a createSurface event before opening a browser, verifies that a createSurface actually mounted, and converts SDK page-evaluation errors into fixed text. New real-Chromium assertions also check unsupported custom-catalog creation and a missing-surface update after a valid create, with anchored messages that cannot contain producer IDs. Source-fix SHA `b2341c228e068f01fdae01cf44b780a58fbb4f90` passed all three required jobs in [CI #43019675795](https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/43019675795). Later test and docs commits require final-head CI before merger handoff.
- This improves fail-closed diagnostics for the local tool, **not** upstream A2UI semantics, support for custom renderer catalogs, strict end-to-end transcript verification or anonymization. No paying user, direct external product feedback or revenue observed. Zod3 HIGH remains unresolved under the exact temporary exception until 2026-12-07.

## 2026-11-11 - Developer-owned capture keyboard activation (PR pending)

The opt-in private JSONL React/Chromium runner now has a mutually exclusive
`--press-single-button-enter` path. The acceptance check feeds the existing
published-SDK v0.9 fixture through real Chromium, uses a physical Tab key to
reach the sole rendered Button, asserts keyboard focus, then presses Enter and
requires one emitted action. It compares against the established pointer-click
control, keeps event/model values out of the structural report, and rejects
conflicting activation modes. This tests a specific developer capture and
browser keyboard interaction, **not** all keyboard patterns, WCAG compliance,
custom catalogs or other SDK versions. Exact CI result/PR receipt should be
recorded only after CI and guarded integration have actually finished.

## CI-readable real-browser structural comparison (2026-11-12; awaiting final-head CI)

The optional `--format markdown` mode for `src/browser-capture-summary-compare.mjs` renders only the comparator's fixed structural report keys, event indices/counts and match/drift status. It is suited to human review in GitHub Actions step summaries without exposing private capture bytes, paths, surface IDs or action values. The default JSON output and strict/no-overwrite semantics are retained. Deterministic CLI tests cover match/drift, Markdown field labels, private path omission, invalid formats, duplicate formats and exclusive artifact creation. This is not anonymization, cross-renderer validation, direct third-party feedback or measured adoption; Source commit `a39a04b6e122e69273c9ee5899982562e99970c8` passed PR-triggered GitHub Actions #43216791420 in all three jobs (published SDK/Python parity, real Chromium React, dependency audit with the pre-existing unresolved expiry-bound Zod3 HIGH exception). This demonstrates deterministic tests of an opt-in format, not external adoption; the worker receipt inclusive final head still requires separate passing CI, and source push run #43216719882 was pending at this checkpoint.

## Private ephemeral surface routing parity (2026-11-14; draft PR #133)

- The pinned published v0.9 MessageProcessor accepts both valid three-message
  captures create(alpha), create(beta), delete(beta) and
  create(alpha), create(beta), delete(alpha). Structural per-target summaries
  report MATCH even though the last event targets a different surface.
  Opt-in --compare-surface-targets reports DRIFT at event 2 without emitting IDs.
  This identifies a local comparator coverage gap, NOT an upstream SDK defect.
- A fresh 32-byte random HMAC key per paired run is passed via environment to
  bounded local SDK child processes. Raw target digests are compared in memory
  and removed before public summary validation; no private intermediate output.
  Default summary v1 remains unchanged. Saved summaries cannot use routing parity;
  direct JSONL and CopilotKit v0.9 envelopes are supported.
- An initial active-surface population proposal was rejected when published
  SDK returned 'Surface alpha already exists' on duplicate createSurface.
  That negative experiment was removed from final source diff. Final regression
  tests cover two valid transcripts, privacy, strict drift and malformed flags.
- PR https://github.com/AKzar1el/a2ui-compat-lab/pull/133 is draft until
  append-only receipt, final-head CI and guarded handoff are verified.
  Source PR CI: https://github.com/AKzar1el/a2ui-compat-lab/actions/runs/43555446665 .
  The original Windows checkout was not modified; tests use remote GitHub CI.
- This does NOT prove actual third-party usage, browser routing, identity
  authentication, anonymization, adoption or revenue. Existing unresolved
  Zod3 HIGH exception expires 2026-12-07.


## 2026-11-14 — Optional CopilotKit envelope in real Chromium replay (candidate)

The public CopilotKit Python A2UI helper returns a JSON object with `a2ui_operations` v0.9 messages. Our headless adapter supports the format, but real React/Chromium replay previously required a second raw JSONL file. This opt-in browser `--input-format copilotkit-operations` reader validates and normalizes the wrapper in memory, sharing the strict existing browser JSONL limits. The browser regression compares structural output and a real Button action against the same synthetic fixture. This is **not execution of an actual CopilotKit application**. Final-head CI must be independently verified before claiming this shipped.

## E. External Go producer v0.9.1 browser-capture lane (2026-11-14 candidate)

- Independent producer: [nigma888/a2ui-go-react](https://github.com/nigma888/a2ui-go-react), pinned public commit `f43bb79ecfa30cb8cf88ec57d3c574f461015a4b`. Its Go `backend/internal/agent/prompt.go` contains a deterministic three-message Notes sample: `createSurface`, `updateComponents`, `updateDataModel`, all tagged `v0.9.1`. The repo's own WebSocket test feeds that example via a scripted LLM; this lab did **not** execute the complete Go application or its WebSocket test.
- Independent local **read-only** Windows probe: the installed real published `@a2ui/web_core@0.14.0` `MessageProcessor` accepted all three sample messages in sequence, with a live surface after processing. This does not prove compatibility of the independent app's custom frontend or validate a production integration.
- Before this candidate, the lab's real Chromium JSONL replay explicitly refused `v0.9.1` on input, even though the published core SDK accepted the public example. The scoped `--accept-v091` option proposes direct JSONL `v0.9` / `v0.9.1` replay with the original wire version preserved and a default strict `v0.9` refusal. CopilotKit envelope support remains separately strict `v0.9`; `v1.0` remains refused. The report's `protocol: "v0.9"` is a renderer-lane label, not proof the producer emitted exactly `v0.9`.
- Public fixture `fixtures/external-go-react-notes-v091.jsonl` is adapted from the original Apache-2.0 example. Provenance and retained Apache license are documented beside the fixture. Regression tests must assert the default failure, opt-in **real** React/Chromium Button action, strict envelope/unsupported-version rejection and no private component fields in report output.
- **Validation pending** until both GitHub Actions final-head push and PR jobs pass `sdk-parity`, `react-browser` and `dependency-audit`. Do not claim real Chromium success, an upstream SDK defect, external application execution, customer demand, or revenue before the appropriate evidence exists.

## PNG screenshot-evidence unknown-critical-chunk preflight (2026-11-22)

- Follow-up #170 exact-head review caught a high-bit character alias: Node's `Buffer.toString('ascii')` strips bit 7, so byte `0xe1` could masquerade as lowercase `a` in an otherwise CRC-valid ancillary chunk type. Decode chunk type as `latin1` before enforcing the ASCII-letter grammar; the regression includes an invalid high-bit type with recomputed CRC and matching report SHA. This is a Lab-owned preflight hardening, not an upstream SDK vulnerability. Final new-head hosted CI must be independently reverified.

- At protected main `cee6d165d9aef3a2075397d960c8fa990b254a52`, the Lab's browser-evidence checker accepted a crafted PNG containing an unrecognized **critical** `ABCD` chunk placed after IHDR, despite valid CRCs, valid IDAT scanline content, and a matching screenshot SHA-256. A read-only test of the actual GitHub main source returned `true` for this forged input. This is a **Lab-owned evidence integrity gap**, not a vulnerability claim against the upstream A2UI SDK.
- The fix rejects unrecognized critical chunk types and nonalphabetic PNG chunk names, while preserving valid unknown **ancillary** chunks (lowercase first letter). Deterministic offline tests exercise unknown critical chunks before and after IDAT, malformed names, and a permitted ancillary control. W3C PNG 3 section 13.1 requires unknown critical chunks to be fatal for image extraction, while unknown ancillary chunks may be ignored: https://www.w3.org/TR/png-3/ .
- Verification: remote GitHub PR exact-final-head `sdk-parity`, real Chromium `react-browser`, and `dependency-audit` jobs are required; they were **not yet run** at the time of this branch receipt. No local checkout, protected main, security draft, deployment or scheduled workflow was modified.


## P1 action replay — UTF-8 transport splits (PR #171; verification pending)

- The existing `src/replay-action-report.mjs` checked JavaScript *string* JSONL chunk boundaries for the pinned published `@a2ui/web_core` v0.9 action sequence, whereas `replay-report.mjs` separately exercised UTF-8 byte chunks for non-action lifecycle state. This left a distinct gap in **reported** action/context replay evidence, not a confirmed upstream SDK bug.
- [PR #171](https://github.com/AKzar1el/a2ui-compat-lab/pull/171), branch `revshot/a2ui-action-utf8-byte-replay-20261122`, adds non-ASCII data-model selections (`Čebelica 🌍`, `こんにちは 👋`) and byte chunk sizes 1, 2, 3, 7, 57 and full-length, testing real `MessageProcessor`/`GenericBinder` action/context output, not merely JSON parse success. Report fields `unicodeFixtureSha256`, `byteChunkTrials`, and `unicodeTrace` make the evidence inspectable; `allMatch` now includes both trial families.
- Added offline published-SDK regression and report CLI assertions in `test/replay-actions.test.mjs`. **Do not claim tests passed yet**: exact-final-head GitHub sdk-parity, real React/Chromium and dependency-audit are required. The Windows historical checkout lacks the current byte-parser export; no complete local npm/Python/browser suite ran.
- This is a developer-facing compatibility/replay workflow capability, not real React Native, physical browser interaction, customer adoption or revenue. Keep `main` and protected security drafts untouched; issue one exact-final-SHA merger handoff only if all three hosted gates pass.

## Root-reachable Button replay integrity (2026-11-22, pending PR CI)

The published `@a2ui/web_core@0.15.0` v0.9 processor retains a Button model even when the root Column omits that Button from its child tree. A direct `GenericBinder` call on the detached component emits an action, but a renderer could not expose it as a root-reachable Button. The Lab's headless `replayV09Actions` had checked only existence/type; the scoped fix also traverses the actual published SDK `surface.rootId` and component `properties.child/children` references, with visited-node cycle protection, before simulating a tap. Offline cases reject unreferenced and detached-subtree Buttons and preserve a rooted Button action. This is a Lab headless-replay evidence guard, not a claim of an upstream SDK defect, DOM/CSS visibility semantics, a physical click or external adoption. Exact-PR-head hosted sdk-parity, real React/Chromium and dependency-audit remain pending at this entry.

Independent follow-up published-SDK control: after initially rooting `submit`, a later v0.9 `updateComponents` changing only the root Column to `children:['status']` leaves the old `submit` ComponentModel registered. Direct `GenericBinder` invocation still emits `stale-event`. The guard therefore also rejects a simulated tap **after reparent/detach**, not just a Button orphaned at initial creation; added one deterministic regression. This is a headless harness safety condition, not a real DOM click test.

Basic Catalog slot coverage independently checked against published `@a2ui/web_core@0.15.0` ComponentModels: Card `child`, Tabs `tabs[].child`, and Modal `trigger`/`content` preserve structural reachability in addition to Row/Column/List `children[]`. These are structural references, not proof that a tab is selected, modal is open or CSS makes an element clickable. Dynamic `children:{componentId,path}` templates require data-dependent rendering and are intentionally not advertised as simulated headless taps by this guard.

## v0.9 Button validation-check replay guard (2026-11-22; PR #172 follow-up, CI pending)

Read-only Node 22 execution against published `@a2ui/web_core@0.15.0` confirmed the v0.9 Basic Catalog Button accepts `checks` and `GenericBinder.snapshot.isValid` becomes `false` when a `required` check for `/terms` receives an absent or empty value. Nevertheless, directly invoking `snapshot.action()` produced one outbound event in both cases; when the condition passed, `isValid` was `true` and the binder also produced one event. This is the Lab's **headless replay** gap, not a flaw in the SDK's browser Button renderer: simulated taps should not bypass the renderer's disabled control. The same #172 branch now rejects only an explicit `isValid === false` before action invocation, with offline tests for disabled, enabled and subsequently invalidated Buttons. The pinned package was checked read-only in the historical checkout, but **the complete updated remote branch has not been run locally**; hosted final-head sdk-parity, actual React/Chromium and dependency-audit must be verified before restoring the SHA-bound merger handoff. No CSS visibility or actual click assertion, new security issue, adoption or revenue claim.

Final-head CI correction: the initial strict `isValid !== true` guard rejected ordinary Buttons that omitted `checks`, because the published binder leaves `isValid` undefined when checks are absent (and returns true for an explicit empty list). GitHub Actions `sdk-parity` failed on 21 existing action tests at provisional head `ba3c02ffe80f17452565e2197fc06252b50236e3` (PR run #45021236676). The correction blocks only explicit `isValid === false`, adds regression positives for missing and empty checks, and requires fresh final-head all-green CI before a merger handoff. This is a bounded test-driven fix, not a claim that the earlier failed CI was successful.

## Closed Modal action-replay integrity (2026-11-22; PR #172, CI pending)

Installed published `@a2ui/web_core@0.15.0` initializes Modal `isOpen=false` and renders `props.content` only when open. Read-only Node 22 execution with an actual v0.9 `MessageProcessor` rooted at Modal confirmed a content Button still emitted one `closed-modal-event` when `GenericBinder.snapshot.action()` was invoked directly. The Lab's purely structural root traversal had thus treated unrendered modal content as tappable. Since headless replay has no modal-open interaction, the scoped guard stops at Modal.trigger rather than descending into Modal.content; regression covers root and nested closed Modals while retaining a positive trigger test. This is a model-level conservative restriction, NOT a physical Chromium click, complete visibility proof, published SDK bug, adoption, or revenue. Fresh exact-head sdk-parity, React/Chromium, and dependency-audit are PENDING; no merger handoff before all pass.


## Inactive Tabs action-replay integrity (2026-11-22; PR #172, CI pending)

Published `@a2ui/web_core@0.15.0` v0.9 Tabs initializes activeIndex=0 and renders only `tabs[0].child` until a tab-header click. An independent Node 22 `MessageProcessor` + `GenericBinder` probe with a root Tabs whose second tab contained a Button emitted one `hidden-action` event from that inactive Button. Lab headless `isRootReachable` traversed all Tabs children and falsely presented it as a user tap. This continuation limits headless Tabs traversal to the first tab; offline regressions cover inactive root/nested Tabs, initially visible Button, and a later update hiding that Button. It is intentionally conservative: no simulated tab-header click, no physical browser visibility proof, no upstream security claim, and no user/revenue evidence. Existing #172 head `2e6a2e9132d62307b858ba8b80fa2ff659e248ff` was green before this change; **new final-head hosted CI remains required**, with merger handoff withdrawn pending verification.

## P1 headless template-instance Button replay (2026-11-22)

The pinned published v0.9 MessageProcessor and GenericBinder resolve a templated
Column/Row/List child reference into current `{id,basePath}` row instances.
`replayV09Actions` now accepts an explicit `tap.basePath` for one of those
currently materialized instances; it refuses ID-only template taps, missing or
deleted rows, malformed paths and detached child lists. Relative event context
resolves against the chosen current row; a reorder changes which record occupies
a numeric index. This is **headless published-SDK evidence**, not a physical DOM
click or a stable record identity. Existing closed Modal, inactive Tabs and
disabled Button guards still apply. A real browser template click and third-party
adoption are separate unverified milestones.

## Real Chromium templated Button row replay — proposed regression (2026-11-22)

The browser harness on the published React/core 0.14.0 pair now includes a separate capture-mode 0/1/2-row test for templated Column children. Its Playwright pointer clicks target actual rendered Button instances, asserting distinct relative action contexts, removal after deletion, and current-index semantics after a reorder. This is independent of PR #173's published core 0.15 headless replay. The added regression is **unverified until exact-head hosted React/Chromium CI passes**; do not infer upstream renderer defects, native renderer parity, durable record IDs, customer adoption or revenue from this proposed test alone.

## Real Chromium two-level template membership regression (2026-11-22; CI pending)

The published React/core 0.14 browser harness now includes a separate, deterministic
two-level `Column -> grouped Column -> Button` template test. The outer
`/groups` expansion and inner relative `items` expansion reuse the same Button
component ID but should select distinct current nested data-model contexts.
The test starts with zero groups, clicks individual instances across one and two
groups, deletes the original group, reindexes, and verifies event selections after
repopulation. It asserts detached buttons cannot remain visible and checks browser,
console and SDK-surface error channels.

This test is scoped to the existing offline/loopback Playwright harness and is
**not yet browser-verified**: no local source-checkout write or full Windows
test occurred. Exact-head GitHub Actions `react-browser`, `sdk-parity`, and
`dependency-audit` must pass before any merger handoff. It does not establish
native renderer parity, durable row IDs, security remediation, adoption or revenue.

## Fail-closed headless Button tap envelope validation (2026-11-23; hosted CI pending)

The Lab's v0.9 `replayV09Actions` input allows `tap` with exactly `surfaceId`, `componentId`, and optional `basePath`. Prior to this proposed regression, unknown keys such as a misspelled `basePth` were silently discarded. For a live static Button, that silently converted a developer's intended instance selector to an ID-only tap and could emit an action rather than signal invalid input. The new strict envelope check rejects unknown properties and non-object shapes before invoking the SDK binder; deterministic tests preserve a valid static tap and reject a typo, surplus property, and array. This is a **Lab-owned replay input integrity guard**, not an upstream A2UI SDK bug, a physical browser interaction, a production security finding, or evidence of customer adoption.

Validation is **PENDING** until exact-final-head GitHub Actions `sdk-parity`, `react-browser` and `dependency-audit` all pass. The source checkout on historical Windows branch and pre-existing untracked `renderer-react/` remain untouched; no local full-suite execution is claimed.

## Published-SDK replay surface cleanup (2026-11-23, pending hosted verification)

Read-only Node v22 probe of installed published `@a2ui/web_core@0.15.0` showed `MessageProcessor.dispose()` leaves an active surface, its data signal and a direct subscription retained in the processor model (1/1/1 before and after); explicit `processor.model.dispose()` reduced all to 0. This does not establish an application-level heap leak, and upstream [#963](https://github.com/a2ui-project/a2ui/issues/963) already tracks related v0.9 lifecycle issues. The Lab's three headless replay entrypoints previously called only `processor.dispose()` in `finally` and would leave still-active surfaces intact at that point if the input omitted `deleteSurface` or failed midstream. A source/test change proposes surface teardown before RPC disposal, with a deterministic published-SDK spy checking all three entrypoints and an error path. **Hosted CI is pending; no local Windows full suite or real browser test is claimed for this change.**
