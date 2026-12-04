# Renewal Desk - Devpost submission text

**Name:** Renewal Desk

**Tagline (<= 60 chars):** Never miss a vendor contract notice deadline

**Category:** Apps for Business Teams

**Install link:** https://developer.atlassian.com/console/install/87d95d53-6e51-4985-a932-22f1a3265bcf?signature=AYABeF9GYkRVAWsUb2LD7fvicTgAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBe9wouKVW72ouVI0MC5x0yAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDJ882TdJlEmsE6MeTgIBEIA7IKUJxWrPgDfO6U5A%2FwTm3b84%2FEm2DDGXRhMkGvups5JU%2FKjyF1G3iNxn70bj7SPYsvP6JvtdBG4qd7MAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgGD1grqZLjT7%2FijZA4QFoyWAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMwb%2F8uG%2Fm4b3PEyILAgEQgDve3T7bkbDjFccFhiuqjmhDCE0E%2BM%2FUd%2FEaU5kQ7dkzeP7EpRgGChugyAWsDWdELuA%2F4I9V7JQ7D6T9YQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAY99boTziUBkhujL8Ee7eRAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyOCoy6fpqxAtx672ECARCAO0n1FELKeBg4F7nqJnA2pwJVcQ%2FCLYeL1UFDJcT6SJhrtD86%2F4P5BS6TSE7r6%2B3QgFOAOGp4PMwjUaNvAgAAAAAMAAAQAAAAAAAAAAAAAAAAAHI8rHiq9jwzRD0XX8ClaPj%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLCA8IXnF7gmiCzfZp1Jy3v8AJouSCM%2BZO3L2a7lgnAfqeoNkPbt%2B5qxz8Stv3CoFL68MHgeksSfrfVE%2FFBYgXIW%2FQ%3D&product=jira

**Source code:** https://github.com/harvey3630-hue/renewal-desk (MIT)

**Disclosure:** This project was built with AI coding assistance.

## Inspiration

Most SaaS and service contracts renew by themselves unless someone sends written notice 30, 60 or 90 days before the term ends. The dates sit in PDFs and spreadsheets, nobody is reminded, and the company is locked in for another year. Procurement, finance and legal teams already track work in Jira, so we put contract renewals there.

## What it does

- A Jira page (Apps > Renewal Desk) lists contracts by the last day to send notice, with red, yellow and green status labels, a one-line summary (Missed / Urgent / Due soon) and the amount that auto-renews if nothing is done.
- A Rovo agent answers questions such as "What do we need to decide this month?" and cites Jira work item keys, deadlines and amounts.
- The agent drafts a non-renewal notice and saves it as a clearly marked DRAFT comment on the work item. Nothing is ever sent.
- The agent records renew, cancel or renegotiate decisions (comment, label and Stage) and adds new contracts from a sentence.
- A daily scheduled trigger comments on the work item and mentions the owner once per threshold (due soon, urgent, missed).
- The same five actions are exposed as tools through a `rovo:mcp` module.

## How we built it

A Forge app with `jira:globalPage` (UI Kit), `rovo:agent`, `rovo:mcp`, five `action` modules and a `scheduledTrigger`. Each contract is a Jira work item; its terms live in the work item property `renewalDesk.contract`, and Forge key-value storage keeps an index and the reminder state. All date and money math is plain code (`src/core`), covered by 70 unit tests; the agent prompt tells the model to quote only values returned by the tools. The app makes no calls outside Atlassian and uses only the scopes `read:jira-work`, `write:jira-work` and `storage:app`.

## How it meets the main technology requirement

The app is built on Atlassian Forge and runs entirely on Atlassian infrastructure (Jira, Rovo, Forge storage and Forge scheduled triggers). It uses a Forge Rovo agent and a Forge Rovo MCP module.

## Built with

Atlassian Forge, Rovo agent, Rovo MCP (`rovo:mcp`), Forge UI Kit (React), Forge key-value storage, Jira Cloud REST API, Node.js 24.

## Challenges

- Rovo asks the user to confirm every write action, so the demo flow has to include that step.
- An API-created Jira project did not give our test account the Delete permission, so "Clear sample data" reported success while deleting nothing. We found it on a live site, fixed it to report the real reason, and added tests.
- UI Kit tables give little control over column width; we merged two columns to avoid ugly wrapping at 1280 px.
- Forge scheduled triggers cannot be fired on demand; we tested them by temporarily using a five-minute interval, then went back to daily.

## Accomplishments

- Verified on live Jira Cloud sites (development and production): timeline, agent answers, draft notice, decisions, add-contract, owner filter, daily reminders (second run adds no duplicate comment).
- Agent totals match the page totals because both come from the same code.
- Honest error handling: partial or failed deletes, unreadable work items and missing permissions are reported, not hidden.

## What we learned

- Let code do arithmetic and let the model do language. A prompt rule plus tools that return finished numbers removed date and money errors from the agent.
- Test on a real site early: permission and workflow differences only show up there.

## What's next

- Roll a contract forward to its next term automatically.
- Import contract terms from uploaded PDFs.
- Per-site time zone support (today dates use the UTC day).
- Try the MCP tools from external AI clients (not tested yet).

## Bonus prize rationale

**Best app with Atlassian MCP.** The app ships a `rovo:mcp` module exposing five tools (list upcoming renewals, get contract, add contract, record decision, save notice draft), and Rovo Studio lists them as selectable tools. External MCP client connection was not tested.

**Best Agents - Rovo.** The Renewal Desk Rovo agent answers deadline and exposure questions with Jira keys, and it drafts and saves non-renewal notices through confirmed actions. It does the legal-ops legwork while a human reviews every write and every draft.

## Notes for judges

1. Open the install link, install on a Jira Cloud site with Rovo enabled (site admin needed).
2. Apps > Renewal Desk > pick a project > **Load sample data** (adds 12 sample contracts as work items).
3. In Rovo Chat pick the **Renewal Desk** agent and try the three conversation starters. Click **Confirm selected** when Rovo asks to confirm a write.
4. The daily reminder runs once a day; sample data triggers comments on the first run.
5. **Clear sample data** needs the Delete work items permission in the project.
6. External MCP access is off by default; see the README for the admin switch.
