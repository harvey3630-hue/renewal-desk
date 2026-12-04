# Renewal Desk

**Never miss a vendor contract notice deadline.**

## In 30 seconds

Most vendor contracts renew by themselves unless someone sends written notice 30, 60 or 90 days before the term ends. Renewal Desk turns each contract into a Jira work item and does three things:

1. **Shows** a timeline sorted by the last day to send notice, with red / yellow / green status and the money that auto-renews if nothing is done (screenshot below, from a production install).
2. **Answers** in Rovo Chat: ask `What do we need to decide this month?` and get the contracts with their Jira keys, links and amounts.
3. **Drafts** a non-renewal notice from the agent, saved as a clearly marked DRAFT comment on the work item (never sent), and **reminds** owners daily by comment and @mention.

All dates and money are computed by plain code, not by the AI. The app makes no calls outside Atlassian ([PRIVACY.md](PRIVACY.md)).

![Renewal Desk timeline on a production install](docs/timeline.png)

Try it: install the app from the link in the submission, open **Apps > Renewal Desk**, click **Load sample data**, then ask the agent in Rovo Chat. Details: [Install and try it](#install-and-try-it-for-judges-about-5-minutes).

Renewal Desk keeps vendor contracts in Jira and answers the question every procurement, finance and legal team dreads:
*"Which contracts do we have to decide on in the next 90 days, who owns them, what is the last day to send notice, and how much
money renews automatically if we do nothing?"*

It is a Forge app with a Jira page, a Rovo agent and a Rovo MCP server. The same five tools are available to the agent in Rovo Chat
and to any external AI client (Claude Desktop, Claude Code, Cursor, ...) that speaks MCP.

> **Requires an Atlassian Cloud site with Rovo enabled** (Jira Cloud). Built for Codegeist 2026, category *Apps for Business Teams*.

## The problem

Most SaaS and service contracts renew automatically unless you send written notice 30, 60 or 90 days before the term ends.
Miss that date and you are locked in for another year. The dates live in PDFs and spreadsheets, and nobody is reminded.

## Who it is for

Procurement, finance, legal and IT-admin teams that already track work in Jira and want contract renewals to be work items
with an owner and a deadline, instead of a spreadsheet nobody opens.

## What it does

| Feature | How |
| --- | --- |
| Contract timeline | A Jira page (Apps > Renewal Desk) lists contracts by last day to send notice, colour-coded: red (urgent or missed), yellow (due soon), green (ok). Shows annual cost and the money that auto-renews if nothing is done. |
| Ask the agent | In Rovo Chat pick the **Renewal Desk** agent: "What do we need to decide this month?" The answer cites Jira issue keys and links. |
| Draft a non-renewal notice | "Draft a non-renewal notice for the Pixelmint Design contract". The agent writes the letter, saves it as a DRAFT comment on the work item, adds the label `notice-drafted` and changes the Stage to "Notice drafted". |
| Record decisions | "We decided to cancel RENEW-3, the team prefers the in-house tool". Stored on the work item with a comment. |
| Daily reminders | A scheduled trigger comments on work items and @mentions the owner when a contract becomes due-soon, urgent or missed. One reminder per threshold, never repeated. |
| External AI clients | The same five tools are exposed through the `rovo:mcp` module. `skill.md` teaches an external agent how to use them. |

**Deterministic dates and money.** All date and amount math is plain code (`src/core/dates.js`, 70 unit tests across the project, including leap years,
zero-day notice periods, month ends and an 800-day sweep of the sample data). The agent is instructed to only quote values returned by the tools, so demos do not
depend on a model doing arithmetic.

## Architecture

```mermaid
flowchart LR
  subgraph Clients
    U[User in Rovo Chat]
    X[External AI client<br/>Claude / Cursor via MCP]
    P[Jira page<br/>UI Kit]
  end
  subgraph Forge app: Renewal Desk
    A[rovo:agent<br/>Renewal Desk]
    M[rovo:mcp<br/>5 tools]
    ACT[5 actions<br/>list / get / add / decide / save draft]
    R[UI resolver]
    T[scheduledTrigger<br/>daily]
    CORE[Core logic<br/>dates, status, exposure]
    KVS[(Forge KVS<br/>index + reminder state)]
  end
  J[(Jira Cloud<br/>work items + issue property<br/>renewalDesk.contract)]
  U --> A --> ACT
  X -->|OAuth 2.1| M --> ACT
  P --> R --> CORE
  ACT --> CORE
  T --> CORE
  CORE --> KVS
  CORE -->|REST v3| J
```

Data model: each contract is a Jira work item. The contract terms (vendor, product, owner, annualCost, currency, termEndDate,
noticePeriodDays, autoRenew, renewalTermMonths, contractUrl) are stored in the work item property `renewalDesk.contract`. Forge KVS
keeps an index of the contract work items and which reminders were already sent. No field configuration is needed by the admin.

Derived values (computed, never stored):

- `noticeDeadline = termEndDate - noticePeriodDays` (the last day on which notice can still be sent)
- `daysLeft` = days from today (UTC) to `noticeDeadline`; 0 on the day itself, negative afterwards
- `status`: `ok` (more than 30 days), `due-soon` (8 to 30), `urgent` (0 to 7), `missed` (deadline passed and auto-renews), `lapsed` (deadline passed, does not auto-renew)
- `exposure = annualCost x renewalTermMonths / 12` for auto-renewing contracts, else 0

The app makes no external network calls and uses no Forge LLM. Scopes: `read:jira-work`, `write:jira-work`, `storage:app`.

## Install and try it (for judges, about 5 minutes)

1. Open the install link from the submission and install the app on a Jira Cloud site that has Rovo enabled.
   (You must be a site admin. A demo site from `forge site provision` works.)
2. Make sure the site has a Jira project to put the sample contracts in (any project; the app never creates projects).
   In Jira open **Apps > Renewal Desk**, pick that project in the drop-down (`RENEW` is preselected if it exists, otherwise the
   first project is preselected) and click **Load sample data**.
   This adds 12 sample contracts as work items: 1 already missed, 3 due within 30 days (1 urgent, 2 due soon; one of those 2
   does not auto-renew), 8 later.
3. Look at the timeline: sorted by the last day to send notice, with the auto-renewal total.
4. Open **Rovo Chat** (Ask Rovo), choose the **Renewal Desk** agent and try:
   - `What do we need to decide this month?`
   - `Which contracts will auto-renew in the next 90 days and for how much?`
   - `Draft a non-renewal notice for the Pixelmint Design contract` (then open the work item: the draft is a comment)
   Rovo asks you to confirm actions that write to Jira (saving a notice draft, adding a contract): click **Confirm selected**.
5. Optional: **Clear sample data** removes only the sample work items. Deleting work items needs the *Delete work items* permission in the
   project (in a project created through the API your account may not be in the project's *Administrators* role yet: add it first).
   Without that permission the page says nothing was deleted and why, instead of reporting success.

### Use the tools from an external AI client (MCP)

External MCP access is off by default.

1. A site admin opens [Atlassian Administration](https://admin.atlassian.com/) > **Apps > Sites > your site > Connected apps**
   (the site page: `admin.atlassian.com/s/<site cloud id>/user-connected-apps`), opens **Renewal Desk** (View app details), scrolls to **TOOLS**
   ("Expose tools to MCP-compatible apps": Disabled) and clicks **Enable tools**, then **Enable** in the confirmation dialog.
   It is one switch for all five tools (there are no per-tool switches).
2. The Connected apps page does **not** show the endpoint (checked on a live site). The endpoint is built from the app id:
   `https://mcp.atlassian.com/forge/87d95d53-6e51-4985-a932-22f1a3265bcf` (this is the id of the published app; for your own deployment use the UUID in your `manifest.yml` `app.id`, after `app/`).
   A POST to it without a token answers `401` with an OAuth challenge pointing at that same app, which confirms the endpoint exists.
3. Add that endpoint as a remote MCP server in your client. For Claude Code:
   `claude mcp add --transport http renewal-desk https://mcp.atlassian.com/forge/87d95d53-6e51-4985-a932-22f1a3265bcf`, then run `/mcp` to sign in.
4. A browser window asks you to pick the site and approve access (OAuth 2.1). Tools run with your own Jira permissions.
5. Ask the same question, for example *"Which vendor contracts need a decision in the next 30 days?"*, and use [`skill.md`](skill.md)
   as the agent instructions for best results.

Reference: [Rovo MCP module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/),
[hello world MCP tutorial](https://developer.atlassian.com/platform/forge/build-a-hello-world-rovo-mcp/).

## Tools

| Tool (action key) | Verb | Purpose |
| --- | --- | --- |
| `list-upcoming-renewals` | GET | Contracts with a notice deadline within N days (default 90), sorted, with per-currency totals; optional filter by owner name |
| `get-contract` | GET | One contract by issue key or vendor name, with computed values |
| `add-contract` | CREATE | Create a contract work item (the caller becomes the owner) |
| `record-decision` | UPDATE | Record renew, cancel or renegotiate; adds a comment and a label (the status moves only if the workflow already has a matching transition) |
| `save-notice-draft` | CREATE | Save a non-renewal notice draft as a work item comment |

## Develop

Requires Node.js 24.22.1 or later (Forge CLI requirement) and an Atlassian account.

```
npm install
npm test                      # unit tests (node:test), no Atlassian account needed
npm run check                 # manifest / handler / limits cross-check, offline
node scripts/validate-manifest.mjs   # official @forge/manifest schema, offline
npx forge login               # needs an Atlassian API token
npx forge register "Renewal Desk"   # writes your own app id into manifest.yml
npx forge deploy
npx forge install
```

The `app.id` in `manifest.yml` in this repository is a placeholder (`00000000-0000-0000-0000-000000000000`). **Judges do not need to register anything:** install the published app from the install link in the submission. Only if you want to deploy your own copy, run `forge register` first, which replaces the placeholder with your own app id. The MCP endpoint in the section above uses the id of the published app.

Project layout:

```
manifest.yml            modules: jira:globalPage, rovo:agent, rovo:mcp, action x5, scheduledTrigger
src/index.js            Forge handlers (actions, resolver, daily trigger)
src/core/               pure logic, no Forge imports: dates, validation, sample data, ADF, service
src/forge/              thin wrappers: Jira REST (jira.js) and key-value store (store.js)
src/frontend/index.jsx  UI Kit page
test/                   unit tests with in-memory fakes
scripts/                offline manifest checks
skill.md                instructions for external agents
```

## Limits and honest notes

- Dates use the UTC calendar day, not the site time zone.
- Statuses are tracked in the work item property and shown in the UI and agent answers. A Jira workflow status is only changed
  when the project's workflow already has a matching transition ("Notice drafted", "Renewed", "Cancelled", "Renegotiating");
  otherwise the app adds a label such as `notice-drafted` and the Stage column changes.
- The app does not roll a contract over to its next term. An auto-renewing contract whose term end date has passed stays
  `missed`, and `get-contract` says that the dates are for the previous term.
- Work items the app cannot read (deleted or no permission) are skipped and listed as skipped; they are never removed from the index.
- Uninstalling the app clears its Forge storage (the contract index). The contract work items stay in Jira, but after a reinstall the
  timeline starts empty because the app does not rebuild the index from existing work items.
- Not legal advice. Notice drafts must be reviewed before sending.

## License

MIT, see [LICENSE](LICENSE).
