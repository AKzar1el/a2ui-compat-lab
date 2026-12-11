# Try the v1.0 binding migration review

This public, synthetic contact form demonstrates how to review a v1.0
capture that still contains v0.9 binding shapes. It needs no private
capture, network connection or API key. Both files describe the same
surface, components and data; only four binding keys change.

## Review and rerun

From the repository root with Node.js 22+:

```sh
node src/v1-text-binding-preflight.mjs --input examples/v1-binding-migration/before.jsonl --include-input-values --include-event-context --strict --markdown
```

Expected **exit 1**: four review candidates, all on JSONL line 2. This
nonzero result is intentional, not a syntax or renderer failure.

| Component index (0-based) | Intended behavior |
| ---: | --- |
| 1 | Resolve the contact name in Text using `@path`. |
| 2 | Resolve the greeting function in Text using `@call`. |
| 3 | Resolve the TextField value using `@path`. |
| 4 | Resolve the nested Button action recipient using `@path`. |

Review the original capture at each position. The example's
[after.jsonl](after.jsonl) intentionally migrates all four bindings.
For real captures, retain literal objects when that is the intended
behavior; do not mechanically rewrite every `path` or `call` key.

```sh
node src/v1-text-binding-preflight.mjs --input examples/v1-binding-migration/after.jsonl --include-input-values --include-event-context --strict --markdown
```

Expected **exit 0**: no candidates, with the same three Text components,
one input value and one Button event context inspected. If you omit the
optional scopes, the before capture reports only two Text candidates;
a clean narrow advisory is not evidence that the other scopes are clean.
Exit 2 means invalid input or output failure, not migration drift.
Omit `--markdown` for JSON, or add `--out` with a fresh local path to
save the selected report format.

## Verify the published SDK behavior

The diagnostic itself does not need installed npm packages. To run the
example's four regression tests, install the pinned root dependencies:

```sh
npm ci --ignore-scripts --no-audit --no-fund
node --test test/v1-binding-migration-example.test.mjs
```

The tests check both CLI exit codes, the reported structural coordinates,
the Markdown review, and actual headless resolution and Button context
dispatch from both captures in the published
`@a2ui/web_core@0.15.0` strict processor. The legacy shapes resolve as
literal objects; the migrated shapes resolve to the intended strings.
Neither capture is a real customer trace. The tests do not render a
browser surface, prove two-way input writeback or certify conformance.

The example data is synthetic. With your own capture, keep original
JSONL private, use local report paths and review structural counts and
positions before sharing. See the [preflight scope and privacy
limits](../../docs/V1_TEXT_BINDING_PREFLIGHT.md).
