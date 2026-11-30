# Changelog

## Unreleased

## 0.2.2 — 2026-11-30

- Stop triggering Claude's "too many requests": Claude tickets are read at most
  once a minute, returning to the window no longer forces a read, and after a
  refusal the service waits for Anthropic's delay while showing the last known
  tickets. Redemption still checks the ticket with a fresh read.

## 0.2.1 — 2026-11-30

- Rename the extension to **dex-reset** and the repository to
  `openchamber-dex-reset`. The panel and Work Status section show **Reset**.
  The extension ID stays `codex-reset-credits`, so settings and grants are kept;
  GitHub redirects the old repository URL.
- Read Claude reset tickets: requests now identify as Claude Code, without which
  Anthropic answered `ineligible_reason: surface` and 0.2.0 showed 0 tickets.
- If Claude still withholds tickets, show the balance as unknown instead of 0.

## 0.2.0 — 2026-11-30

- Rename the panel and Work Status section to **claudex-reset**. The installation
  URL and extension ID stay the same.
- Enable experimental Claude resets in the panel settings to read tickets for
  the default local Claude Code profile and confirm their use in OpenChamber.
  The service checks the selected account and offer before sending the request.
- Claude endpoints are private. Consumption is tested with synthetic data only;
  no real Claude reset has been used to verify this release.

## 0.1.1 — 2026-11-16

- Use integrated SQLite instead of requiring an external `sqlite3` executable.
  Hosts without an integrated module report `SQLITE_UNAVAILABLE`; no new sign-in
  or account switching is introduced.
- Add a full-panel bug report action with a reviewable, filtered diagnostic;
  reports are submitted manually on GitHub, never sent automatically.

- Remove the sidebar summary pills and labels; keep only accounts and tickets.
- Replace Refresh and View panel text buttons with compact icons. In the full
  panel, Refresh sits beside the settings gear.

The account reader passes Windows CI under Bun. Packaged Windows/Electron still
needs a real installation check; no live credit consumption has been verified.

## 0.1.0 — 2026-10-28

First public release.

- View reset credits for each ChatGPT account already connected in OpenCode.
- Confirm before using a credit; uncertain results lock further attempts instead
  of automatically retrying an irreversible action.
- Open a full panel or use the Work Status section with Compact, Tickets and Mini views.
- Configure the default panel view and sidebar layout, account visibility,
  ordering and limit; see an availability summary at the top of the sidebar section.
- English/French interface, prebuilt installation archive and checksum.

Known limits: requires local OpenCode 2 credentials and sqlite3. Internal ChatGPT
endpoints may change; expired logins must be renewed through OpenCode. Uncertain
redemption locks are memory-only, and restarting is not proof a redemption failed.
No live redemption is exercised by automated tests.
