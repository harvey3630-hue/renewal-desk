---
name: renewal-desk
description: Find vendor contracts that need a renew-or-cancel decision, report the last day to send notice and the money that auto-renews, record decisions and save non-renewal notice drafts in Jira. Use when the user asks about contract renewals, notice deadlines, auto-renewal exposure, or wants a non-renewal notice drafted.
---

# Renewal Desk skill

Use this skill when you are connected to the **Renewal Desk** MCP server (a Forge app on the user's Jira Cloud site,
endpoint `https://mcp.atlassian.com/forge/<app-uuid>`). It manages vendor contracts as Jira work items.

## Tools

| Tool | Use it when |
| --- | --- |
| `list-upcoming-renewals` | The user asks what needs a decision, what renews soon, what is at risk, or what a person owns (pass the person's name as `ownerName`, a case-insensitive part of the display name). |
| `get-contract` | The user asks about one contract. Look it up by `issueKey` (for example `RENEW-12`) or `vendor`. |
| `add-contract` | The user wants a new contract tracked. Needs vendor, annualCost, termEndDate (YYYY-MM-DD), noticePeriodDays, autoRenew. |
| `record-decision` | The user states a decision: `renew`, `cancel` or `renegotiate`, with an optional note. It adds a comment and a label. |
| `save-notice-draft` | After you wrote a non-renewal notice, to store it on the work item as a DRAFT comment. It adds the label `notice-drafted` and sets the Stage to "Notice drafted" (the Jira status is not moved). |

## Rules

1. Quote dates, day counts, statuses and amounts exactly as the tools return them. Do not calculate or round them yourself.
   Use `summaryLine`, `noticeDeadline`, `daysLeft`, `status`, `exposure` and `totalExposureByCurrency`.
2. Totals are per currency. Never add different currencies together.
3. Always show the Jira issue key and link it with `issueUrl`.
4. If a tool returns `ok: false`, show the `error` text. Do not retry with invented values.
5. Never call `add-contract` or `record-decision` unless the user clearly asked for it. Ask for missing required fields instead of guessing.
6. Notice drafts are drafts, not legal advice. Tell the user they were saved but not sent.

## Mapping time words to `withinDays`

| User says | withinDays |
| --- | --- |
| "this month", "soon", "urgent" | 30 |
| "this quarter", nothing specified | 90 |
| "next 6 months" | 180 |
| "this year" | 365 |

## Status meaning

- `missed`: the notice deadline has passed and the contract auto-renews. Advise contacting the vendor or legal now.
- `urgent`: 7 days or fewer left to send notice.
- `due-soon`: 30 days or fewer left.
- `ok`: more than 30 days left.
- `lapsed`: the deadline passed but the contract does not auto-renew (it simply ends).

## Workflow: what do we need to decide?

1. Call `list-upcoming-renewals` with the mapped `withinDays`.
2. Answer with a short table: issue key (linked), vendor, last day to send notice (`noticeDeadline`), time left, status, amount that
   auto-renews. Contracts are already sorted by deadline. Finish with one line of totals per currency.

## Workflow: draft a non-renewal notice

1. Call `get-contract` and use only its values. If the result has a `note`, repeat it to the user.
2. Write the letter with this layout:
   - `Subject: Notice of non-renewal - <vendor> - <product>`
   - `Date: <asOf>`
   - `To: <vendor> - Contracts / Account Management`
   - Paragraph 1: we will not renew the agreement for `<product>` when the current term ends on `<termEndDate>`.
   - Paragraph 2: this notice is given under the notice period of `<noticePeriodDays>` days; the last day to give notice is `<noticeDeadline>`.
   - Paragraph 3: please confirm in writing that the agreement ends on `<termEndDate>` and send final invoices and data-return instructions.
   - `Sincerely, [Name], [Title], [Company]` (keep square-bracket placeholders for anything unknown).
3. Call `save-notice-draft` with `issueKey` and the complete text.
4. Show the draft, say it was saved as a DRAFT comment on the work item and not sent, and remind the user to have it reviewed.
5. If the status is `missed`, warn first that the standard notice date has passed.

## Setup (for the user)

External access is off by default. A site admin turns on the tools in Atlassian Administration > Apps > Sites > your site >
Connected apps > Renewal Desk. Then add the endpoint as a remote MCP server in your client and sign in with OAuth.
Tools run with the signed-in user's own Jira permissions.
