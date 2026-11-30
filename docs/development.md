# Development & compatibility

## Local workflow

```sh
bun install --frozen-lockfile
bun test
bun run typecheck
bun run build
bun run preview
```

Tests use synthetic credentials, temporary databases and mocked HTTP responses.
The isolated preview has no access to OpenCode accounts or ChatGPT. Use it for
Compact/Tickets/Mini, settings, narrow layouts, English/French, keyboard focus and
confirmation/uncertain-result checks. Public screenshots must use synthetic data.

For the repeatable Chromium reporting check, start the preview with
`PORT=4179 bun tests/preview.ts`, then run `bun tests/report-panel.mjs` in another
terminal with `PLAYWRIGHT_MODULE` pointing to an existing Playwright module.
If needed, set `CHROMIUM_EXECUTABLE` to its installed Chromium binary.
This optional check adds no production dependency; it uses only the synthetic
preview and writes screenshots to a temporary directory printed in its output.

Install the built checkout by folder in **Settings → Extensions**. Rebuild and
reload after source changes; disable and re-enable after service changes. Users
install ready-to-run `panel/` and `service/` entries, not TypeScript source.

```sh
bun run package /absolute/path/to/new/openchamber-codex-reset-credits-0.2.1
bun run docs:dev
bun run docs:build
```

The docs use VitePress 1.6.4, with English and French pages, local search and base
`/openchamber-codex-reset-credits/`. Keep both languages aligned when behaviour changes.
Packaging creates a new installable folder, `.tar.gz` archive and `.sha256` file;
the output paths must not already exist.

## Boundaries to preserve

- Manifest: OpenChamber **>=2.5.0**, API version **1**, SDK development dependency **2.5.3**.
- One rail panel, one Work Status section, one host service using integrated SQLite;
  no external command on PATH. Reads use a short-lived host-runtime child with
  timeout/output bounds. A runtime without a supported module fails explicitly.
- Read-only access to the default local OpenCode 2 credential schema only.
- Fixed internal ChatGPT endpoints; access tokens never leave the service except
  in authenticated requests to ChatGPT. No refresh-token handling or account switching.
- Irreversible consumption requires explicit confirmation, fresh validation and
  duplicate-attempt protection. Unknown results must never become retryable failures.

The manifest’s minimum version is not a claim that every host/version combination
has been tested. Remote OpenCode, custom database paths, V1 `auth.json`, VS Code and
mobile hosting are outside scope. No live credit consumption has been verified.

For small fixes, send a pull request; discuss larger changes in an issue first.
See [Contributing on GitHub](https://github.com/sofianbll/openchamber-codex-reset-credits/blob/main/CONTRIBUTING.md).
Do not include credentials or private account data in fixtures, logs or screenshots.

## Claude reset contract

The experimental connector follows the bundled client behavior observed in Claude
Code 2.1.330 and Claude Desktop 4.4212.0. The CLI reads `cedar_ember` from OAuth
usage and posts the offer and request IDs to the organization reset endpoint.
Stock and immediate usability are separate. A confirmed reset, a known refusal
and an unknown outcome have different UI states. The service and Chromium tests
use synthetic accounts and exercise the same confirmation flow as Codex.
They cannot establish that Anthropic exposes paid-account offers through the
Claude Code login. A real read can return HTTP 200 with `ineligible_reason:
surface` even when the web app shows tickets. Treat it as unknown inventory,
and verify a read against the intended account before claiming compatibility.
