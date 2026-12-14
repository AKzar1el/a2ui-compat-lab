# Opt-in trusted custom v0.9 catalog replay

For developer-authored local Catalog instances, `src/replay-catalogs.mjs` provides
`createTrustedV09Processor` and `replayV09WithTrustedCatalogs`. Both use
the installed published `@a2ui/web_core@0.15.0` library and default to the
built-in basic catalog. They do **not** load a catalog, schema, or executable
code from untrusted JSONL captures.

```js
import {replayV09WithTrustedCatalogs} from './src/replay-catalogs.mjs';
// 'customCatalog' must be created by your trusted application code.
const result = replayV09WithTrustedCatalogs(myMessages, {
  trustedCatalogs: [customCatalog],
});
console.log(result.snapshots);
```

Caller-supplied catalogs must be actual published v0.9 `Catalog` instances.
Registration rejects empty IDs, protocol mismatches, duplicate custom IDs,
and collisions with the built-in basic ID, irrespective of order or object
identity. An unknown catalog ID referenced in a capture fails closed.
The `__BASIC_CATALOG__` replay alias remains accepted for the built-in ID.

This is a **headless state and SDK-action building block**, not an arbitrary
component renderer. The helper `createTrustedV09Processor` supplies a real
MessageProcessor to callers who need binder-driven actions; callers own
`processor.model.dispose()` and `processor.dispose()` in their cleanup.
The minimal `replayV09WithTrustedCatalogs` wrapper records component and
data snapshots for 1-1000 in-memory messages and releases both processor
and model. It does not simulate clicks. Neither component visualization nor
HotGrid rendering in Chromium is asserted. The React harness remains pinned
to the strict-compatible 0.14 pair and needs separate version-specific
custom-component registration.

See issue #191 for the real-world public custom-catalog pattern, upstream
version boundary, and synthetic published-SDK test evidence. This does not
establish adoption, customer demand, sales, or an upstream SDK security bug.

## Separate pinned React example

The browser harness also has an opt-in, bundled synthetic `LabConfirm`
component using the published React/core 0.14.0 pair. Open capture mode
with `?capture=1&trusted-custom-catalog=1` to register the fixed example
catalog ID `https://example.invalid/a2ui/lab-react/v0_9`. Ordinary capture
mode remains basic-only. The flag selects trusted compiled code; capture
messages never import code, fetch catalogs, or register executable objects.

The Chromium regression checks rejection when registration is absent,
real custom React DOM, two pointer clicks with changed data-bound action
context, surface deletion and an independent basic-catalog control.
The regression also exercises a required check on the custom component:
empty/nonempty/empty model updates, native disabled pointer and keyboard
suppression, and focused Enter/Space with exact current action context.
This is a bundled example, not arbitrary custom-renderer loading or a
claim of Handsontable compatibility. Verification requires the exact-head
hosted browser job; no local browser execution is claimed.

### Concurrent surface isolation regression

The opt-in Chromium suite also exercises two simultaneous custom surfaces
with the same catalog, component IDs and binding paths, alongside a basic
surface. It checks surface-specific action context, validation isolation,
physical pointer suppression on only the invalid surface, deletion and
recreation of the same surface ID, surviving button DOM identity, and an
independent basic-surface update. The new regression is not evidence until
its exact-head hosted Chromium job passes. It does not exercise multiple
different custom renderer catalog IDs or establish security isolation.

Seed model data before mounting a checked component: the published 0.14
resolver emits an expression error when `required` receives an unresolved
path, whereas an explicitly empty string is an ordinary invalid value.
The test retains zero-error assertions and verifies a newly created surface
starts with no model data or components before populating it.

### Distinct trusted function catalogs

The same opt-in registers two fixed synthetic function catalogs:
`https://example.invalid/a2ui/lab-function-a/v0_9` and
`https://example.invalid/a2ui/lab-function-b/v0_9`. Both define
`labScopedLabel`, but return different prefixes for the same bound input.
The hosted Chromium regression checks simultaneous actual Text rendering,
surface-local reactive updates, deletion and recreation, preserved surviving
DOM identity, and a basic-catalog negative control with recovery. Expected
negative-control SDK errors are distinct from the zero-error positive path.
No arbitrary functions are loaded from captures. This is a regression
example, not security isolation certification. Exact-head CI is required.

### Action contexts: validate the emitted payload

The pinned React/core 0.14.0 Chromium regression in [PR #197](https://github.com/AKzar1el/a2ui-compat-lab/pull/197)
also exercises a Button whose action context calls the catalog's own
`labScopedLabel` function. Two trusted catalogs resolve that same function
name independently. Updating the model before a later click changes only
the affected surface's emitted context; resolution uses dispatch-time data.

The basic-catalog negative control uses a function that is not registered.
It reports a surface error **but still dispatches an action**: the unresolved
`value` property is omitted from the serialized context, while the literal
`control: "safe"` remains. Replacing the expression with a valid model
binding restores the complete payload. Do not equate an expression error
with action suppression. Validate required action-context fields in your
host before performing application side effects.

### Validation messages across the pinned SDKs

[PR #198](https://github.com/AKzar1el/a2ui-compat-lab/pull/198) tests a
trusted structured validator returning an invalid result with
`message: "function message"`, `severity: "error"` and `code: "LAB"`,
while the component's check declares `message: "rule message"`.

| Tested lane | Invalid message | Observed behavior |
| --- | --- | --- |
| React/core 0.14.0, Chromium | function message | Invalid/valid/invalid updates preserve Button DOM identity; three pointer attempts emit only the valid action. |
| Core 0.15.0, headless Node | rule message | Invalid/valid/invalid updates preserve resolver identity; structured error severity and code are retained. |

These observations apply to the pinned versions and fixtures, not a
protocol-wide precedence rule or a React 0.15.0 rendering claim.
For consistent user-facing validation text across those lanes, avoid
conflicting function and check messages. Test your own trusted catalog
against each SDK version before upgrading.

After installing the repository's pinned dependencies as described in the
README, reproduce the headless assertion with
`node --test test/custom-validation-precedence.test.mjs`. The separate
browser assertion is part of `npm test --prefix renderer-react` (requires
the pinned Playwright Chromium runtime). The source is in
[custom-catalog-regression.mjs](../renderer-react/scripts/custom-catalog-regression.mjs)
and [custom-validation-precedence.test.mjs](../test/custom-validation-precedence.test.mjs).
Follow [SECURITY.md](../SECURITY.md): the pinned Zod advisory remains
unresolved; these examples are for trusted local development only and do
not override the dependency-audit gate.


## Saved custom-catalog JSONL recovery summary

For developer-owned v0.9 message captures, the opt-in helper
`src/trusted-catalog-capture.mjs` bridges raw UTF-8 JSONL and explicit trusted
catalog registration to a privacy-reduced structural recovery report.
Use a trusted local catalog constructed by your own application code:

```js
import {readFileSync} from 'node:fs';
import {summarizeTrustedCatalogCapture} from './src/trusted-catalog-capture.mjs';
// Import or construct your own trusted published-SDK v0.9 Catalog here.
const report = summarizeTrustedCatalogCapture(readFileSync('PRIVATE.jsonl'), {
  trustedCatalogs: [customCatalog],
  verifyChunks: true,
});
console.log(JSON.stringify(report, null, 2));
if (report.rejectedCount || report.halted) process.exitCode = 1;
```

Run in the Lab's pinned Node 22+ / SDK 0.15.0 environment after the normal
offline-capable dependency setup. The helper accepts 1-200 newline-terminated
messages (one explicit v0.9 operation per line, up to 512 KiB total).
It does not load catalog code or URLs from the capture. A missing catalog is
reported as a rejected event, and a rejected event that observably mutates
state halts replay. Do not equate safe continuation with a passing capture.

The returned report includes frame counts, applied/rejected counts,
operation names, observed surface/component counts and recovery outcomes.
It omits component/surface/catalog identifiers, raw state, action values
and SDK error messages. Optional byte trials at 1, 7 and 57 bytes compare
the complete private SDK trace in memory before returning the reduced view.
Use deterministic trusted catalogs for those repeated trials; catalog code
can have its own logging or side effects, which the helper does not sandbox.
Inspect structural counts before sharing. This is headless SDK recovery
evidence, not DOM rendering, actual application action clicks or official
conformance. Existing capture CLI and report schemas are unchanged.

## Compare a saved capture before and after a catalog change

Use the same saved JSONL bytes against two explicitly supplied trusted local
catalog sets to pinpoint recovery drift before integrating a catalog change:

```js
import {readFileSync} from 'node:fs';
import {compareTrustedCatalogCapture} from './src/trusted-catalog-capture.mjs';
// Construct the before and candidate Catalog instances in trusted local code.
const review = compareTrustedCatalogCapture(readFileSync('PRIVATE.jsonl'), {
  beforeCatalogs: [previousCatalog],
  afterCatalogs: [candidateCatalog],
  verifyChunks: true,
});
console.log(JSON.stringify(review, null, 2));
if (review.verdict !== 'observed-match-clean') process.exitCode = 1;
```

This runs two independent processors using the same installed published SDK;
it is not a comparison of two SDK versions. Read the verdict, counts and
zero-based first changed step before investigating the original local capture:

- `observed-match-clean`: no observed differences or rejected frames.
- `observed-match-with-rejections`: equal observations, but rejected frames
  remain; do not treat this as a pass.
- `observed-drift`: processed steps differ, including introduced or resolved
  rejections, observed addressed-surface state, rejection source, mutation
  flag or action count. A recovered later step does not erase earlier drift.
- `unsafe-recovery`: either lane halted after an observed mutation on a
  rejection. Do not treat unprocessed steps as successful.

The comparison uses private addressed-surface snapshots in memory (including
observed component keys and model data), but returns only fixed operation
names, zero-based indices, counts, outcomes and change categories. Raw
values, identifiers, catalog lists and SDK error text are not returned.
The helper does not compare the text of SDK errors, render components,
compare action payloads or certify that all unobserved state is identical.
Unchanged observations do not prove schema or renderer compatibility.
Optional chunk verification repeats each lane with the same trusted catalog
set; keep those catalogs deterministic and review aggregate metadata before
sharing. Catalog code is not sandboxed. The existing summary helper and CLI
remain unchanged.

### Run the synthetic consumer example first

From the repository root, with Node 22+ and the pinned root dependencies
installed (`npm ci --ignore-scripts --no-audit --no-fund`), run:

```sh
node examples/custom-catalog-migration/demo.mjs
node examples/custom-catalog-migration/demo.mjs --simulate-missing-registration
```

The [complete executable example](../examples/custom-catalog-migration/demo.mjs)
constructs a trusted local catalog with a custom Text component and one
four-frame synthetic capture. Both commands repeat the private trace at
multiple byte chunk sizes. No capture files, report directories, credentials
or network requests are needed after dependency installation.

- The first command exits **0**, prints `observed-match-clean` and applies
  all four frames in both lanes.
- The second intentionally exits **1**, prints `observed-drift` with
  `firstChangedIndex: 0` and `introducedRejections: 3`; the later independent
  basic-catalog surface still applies. Safe recovery does not erase the drift.
- An unsupported argument or execution error exits **2** without a report.

Use this as a starting point for your own trusted before/candidate catalogs
and saved JSONL bytes. The JSON is privacy-reduced structural evidence,
not a schema validator, component-rendering test or cross-SDK compatibility
certificate. Keep private captures local and review report metadata before
sharing.

### Review a saved local capture with the example

The example also accepts an explicit local JSONL file:

```sh
node examples/custom-catalog-migration/demo.mjs --capture PRIVATE.jsonl
node examples/custom-catalog-migration/demo.mjs --capture PRIVATE.jsonl --simulate-missing-registration
```

For your real application, copy/adapt the example's **trusted** catalog
factory and before/candidate registrations in source code first. The
bundled example recognizes its fixed synthetic catalog and the basic
catalog only; it does not automatically discover or import your app's
catalog. A capture referencing an unregistered catalog cannot establish
a clean migration. The optional simulation changes the example's
candidate registration, not the capture bytes.

The same 512 KiB, 1-200 newline-terminated v0.9 frame limits apply.
The command reads a regular file with a bounded read, verifies the same
saved bytes in both independent lanes and across chunk boundaries, and
prints only the existing reduced comparison JSON. Exit 0 requires a
clean observed match; exit 1 covers drift, rejections or unsafe recovery;
exit 2 covers invalid arguments, unreadable/oversized or invalid input,
or replay errors. Input paths and contents are omitted from diagnostics.
No report or capture is written by the command. Keep captures local,
review structural metadata before sharing, and do not load executable
catalog definitions from a capture. This is headless evidence, not
browser or arbitrary third-party renderer compatibility.

### Readable migration review

For a human-readable report instead of JSON, add `--markdown`:

```sh
node examples/custom-catalog-migration/demo.mjs --markdown
node examples/custom-catalog-migration/demo.mjs --capture PRIVATE.jsonl --markdown
node examples/custom-catalog-migration/demo.mjs --simulate-missing-registration --markdown
```

The review shows both lanes' processed/applied/rejected frame counts, action
counts, recovery status, first changed zero-based frame and changed-step
categories. It distinguishes equal rejections and unsafe recovery from a
clean match and suggests where to investigate the original local capture.
Exit codes are unchanged (0 clean, 1 non-clean, 2 invalid/error); JSON remains
the default. Only reduced report fields are rendered, never raw capture
identifiers, values, SDK messages or paths. No file is written; review the
structural metadata before sharing or redirecting stdout. This is still a
headless comparison of trusted catalogs on one installed SDK.

### JUnit migration gate for CI

Use `--junit` instead of `--markdown` to publish a single JUnit test case
from the same trusted-catalog comparison:

```sh
node examples/custom-catalog-migration/demo.mjs --junit > migration.xml
node examples/custom-catalog-migration/demo.mjs --capture PRIVATE.jsonl --junit > migration.xml
node examples/custom-catalog-migration/demo.mjs --simulate-missing-registration --junit > migration-drift.xml
```

A clean observed match exits 0 with one passing test. Drift, equal
rejections, or unsafe recovery exit 1 with one failed test, including the
reduced verdict, rejection counts, first changed frame (if any), and byte
chunk verification. Invalid input, conflicting/repeated format flags, or
execution errors exit 2 and emit no XML; do not upload the empty file that
shell redirection may create in this case. Preserve the command's exit code
as the CI gate, rather than treating successful artifact upload as a pass.

The XML uses fixed test names and reduced numeric/boolean diagnostics; no
raw capture identifiers, component names, values, SDK messages or paths are
included. It compares two trusted registrations on one installed SDK, not a
browser or a cross-SDK certification. Review structural metadata before
sharing artifacts, and keep private captures local.

### Reproducible saved-capture CI starter

The [consumer starter](../examples/custom-catalog-migration/README.md)
includes a public four-frame saved capture, a copyable manual CI workflow
pinned to a verified Lab revision, and clean/drift JUnit commands. It gates
the same reviewed trusted registration on one installed SDK, runs the
existing strict dependency audit before replay, and opts in to reduced
artifact upload only after a completed comparison. Review the security
cutoff and trust boundary before adopting it; no active Lab workflow or
dependency policy is changed.
