# Use your reset credits

Open **claudex-reset** in the rail for the full panel, or expand its **Work Status**
section for the sidebar. Both use the same accounts, credits and service.

## Three views

- **Compact** groups credits under collapsible accounts.
- **Tickets** gives each credit a ticket layout; accounts can still collapse.
- **Mini** keeps account tickets visible. Select a ticket to toggle its details;
  Mini account headers do not collapse.

The full-width panel switch changes only the current panel view. Open the gear
to set the **sidebar view** and **default panel view** separately. The sidebar’s
panel icon opens with that default, not the last temporary view. Close the panel
with OpenChamber’s native controls. There is no settings menu
inside Work Status. UI labels follow the host’s English/French locale; credit
titles and descriptions stay as Codex returns them.

![Tickets view with fictional reset credits and account details](/screenshots/panel-tickets.png)

## A quieter sidebar

The panel’s gear also sets:

- **Unavailable accounts**: show errored accounts in Mini; off by default.
- **Accounts shown**: a positive maximum, or blank for all accounts.

![Panel gear with separate sidebar, default panel and account-limit settings](/screenshots/panel-settings.png)

The sidebar sorts the selected readable account first, then other accounts with
available resets, readable accounts without resets, and errored accounts. A
nonselected account is not automatically unavailable. Filtering and sorting happen
before the limit; **+N others** reveals the rest. The full panel stays unfiltered
and retains its account order.

![Mini sidebar with fictional accounts and compact credit tickets](/screenshots/sidebar-mini.png)

The sidebar stays limited to accounts and their tickets. Two small icons at the
bottom right refresh the data and open the full panel, without adding labels or
a separate summary row.

## Read, confirm, verify

1. Open a credit’s details. Check its account, status and dates. A missing date is
   **Not provided**, not a guarantee of unlimited validity.
2. Choose **Use**, then review the inline confirmation naming the credit and account.
3. Choose **Cancel**, or **Confirm consumption** to consume it irreversibly.
4. The service re-reads availability before sending the request, then the UI
   displays Codex’s result code and refreshes the list. An HTTP 200 is not proof of success.

Expired, used or unknown-status credits cannot be redeemed. Duplicate attempts are
blocked across the panel, sidebar and duplicate logins for the same ChatGPT account.

::: warning Uncertain result? Do not retry.
Refresh and inspect the account’s usage on ChatGPT. The service locks that credit
for its remaining lifetime. Locks are memory-only: restarting or pausing clears
them, but does not establish that consumption failed. [Safety details](privacy.md).
:::

**Refresh** re-reads accounts and credits, bypassing the normal cache (up to 30
seconds). An account sign-in failure is shown as an error, never as zero credits.

## Claude resets

Sign in to Claude Code on the machine that runs the OpenChamber service. In
**claudex-reset → gear**, turn on **Enable Claude resets**. It uses the default
Claude Code profile. Check the email shown before selecting **Use → Confirm
consumption** in the extension.

A ticket can remain in stock even when Claude does not let you use it right now.
A Fable reset restores the weekly usage spent on Fable and refills the five-hour
window if your plan has one. If the result is uncertain, check the selected
account’s [Claude usage](https://claude.ai/settings/usage?highlight=resets).

This opt-in feature uses an undocumented Anthropic API. It can stop working and
has not been verified by consuming a real Claude ticket.
If Claude reports that reset tickets are unavailable through the Claude Code
login, the extension cannot tell how many tickets you have. A ticket may still
appear under [Claude → Settings → Usage](https://claude.ai/settings/usage?highlight=resets).

## Report a bug

In the full panel, **Report a bug** opens the public GitHub template for you to
review and submit. It works independently of the account service. No report is sent
automatically and no diagnostics are added to the URL.

Expand **Optional diagnostics** to review and copy only the surface, view, UI
language and a fixed error code. If opening or copying fails, the panel offers
selectable text for manual use. Add versions and the host OS yourself; never share
account data, tokens, databases or raw logs, and never consume a real credit to reproduce a bug.
