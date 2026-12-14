# DOM-less consumer import CI starter

Before upgrading an SDK used by a DOM-less client, check the installed package's
processing and proposed Lit-free v1 API exports under Node's browser condition.
The concrete portability gap is documented in [upstream issue #4238](https://github.com/a2ui-project/a2ui/issues/4238).
The result is a two-case JUnit report, not React Native/Metro/Hermes execution,
a renderer test, or a security certificate.

## Reproduce locally

Use Node.js 22, the verified Lab revision pinned in [workflow.yml](workflow.yml),
and a separate trusted npm application with a committed package-lock.json and
a directly installed `@a2ui/web_core`. Follow the
[Lab security policy](../../SECURITY.md) and your own dependency controls.
From a clean Lab checkout, with the consumer already audited and installed:

```sh
node scripts/security-audit.mjs --strict &&
node src/domless-browser-import-preflight.mjs --project-root /path/to/your/app --strict --junit
```

The diagnostic imports only the consumer's fixed SDK entrypoints. The Lab
checkout does not need its own node_modules for this specific command.
The known pinned Lab SDK 0.15.0 reports the missing v1 API; that expected
observed incompatibility is not a successful migration.

## Copy the manual workflow

Copy [workflow.yml](workflow.yml) to your application's
`.github/workflows/a2ui-domless-import.yml`, review the exact Lab pin and
run it manually on a trusted branch. The example uses separate app and Lab
checkouts, the Lab's strict security audit, a separate consumer npm audit,
and a lockfile-based consumer install with lifecycle scripts disabled.
It assumes a standalone npm application; do not point it at arbitrary code
or a hoisted-only workspace. Adapt the checkout and working directory
together for a supported directly installed app root.

The gate preserves exit 0 for both required contracts loaded, exit 1 for
an observed contract failure, and exit 2 for invalid metadata, import
execution errors or missing report output. Only a nonempty XML report on
exit 0 or 1 is eligible for upload. Enable the Actions variable
`A2UI_SHARE_DOMLESS_METADATA=true` only after review; by default nothing
is uploaded. The single one-day artifact contains fixed contract names and
states, not installed version, private paths or stack traces.

**Security:** the Lab's trusted-local-only Zod 3 exception expired on
2026-12-14 at 00:00 UTC. The pinned Lab audit must fail closed until a
compatible published remediation or separately authorized security decision
is integrated and verified. Then update the exact Lab pin to that reviewed
revision; this older pin does not inherit later security changes. Do not
remove either audit to make this example run. Importing
a package executes its initialization code; select only an installation
you trust. A passing import check is not a security or runtime guarantee.

See [diagnostic details](../../docs/DOMLESS_IMPORT_PREFLIGHT.md).
