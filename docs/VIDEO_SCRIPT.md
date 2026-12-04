# Renewal Desk - demo video script

Target length: 2:55 (limit 5:00). Language: English captions only, no voice-over (music optional, low). All footage is recorded on a production install of the app on a Jira Cloud demo site. Every caption is 12 words or fewer.

Rules for the recording: 1920x1080, browser zoom 100%, no email address, no token, no account settings page on screen. The avatar initials in the top-right corner are fine. Wait times (Rovo thinking, page loading) are cut in editing.

Pre-roll state before recording: project RENEW exists, sample data **cleared** (so shot 3 can load it live). For shots 1 and 2 use a second, already-loaded take of the same page.

| # | Time | Screen / action | Caption (<= 12 words) |
| --- | --- | --- | --- |
| 1 | 0:00-0:06 | Renewal Desk page, 12 contracts loaded. Slow scroll from the summary badges (1 Missed, 1 Urgent, 2 Due soon) down the table. Red, yellow and green status labels visible. | Which vendor contracts will renew by accident? |
| 2 | 0:06-0:15 | Rovo Chat panel, Renewal Desk agent selected. Type `What do we need to decide this month?`. Cut the wait. Answer appears: four contracts with Jira keys and links, `Total Exposure: USD 128,400`. | Ask in plain English. Get keys, deadlines and money. |
| 3 | 0:15-0:25 | Cut to the empty page (no contracts). Cursor moves to the project drop-down (RENEW) and pauses. | Contracts live in Jira, as work items. |
| 4 | 0:25-0:40 | Click **Load sample data**. Green message `Created 12 sample contracts in RENEW.`. Table fills in. | One click loads 12 sample contracts. |
| 5 | 0:40-1:05 | Zoom on the table, left to right: Notice deadline (time left), Status labels, Annual cost, Auto-renews for. Highlight the `Missed - auto-renewing` row, then the `Does not auto-renew` row. Zoom on the line `Auto-renews in the next 90 days ...: USD 275,400.00`. | Sorted by the last day to send notice. |
| 6 | 1:05-1:15 | Same zoom, point at `As of 2026-12-04 (UTC; dates count whole UTC days)`. | Dates and money are plain code, not AI guesses. |
| 7 | 1:15-1:35 | Open one work item (click the key of the missed contract) in a new tab: Jira issue with labels `renewal-desk`, `sample-data` and the contract data. Return to the page. | Each contract is a normal Jira work item. |
| 8 | 1:35-1:55 | Rovo Chat again. Type `Which contracts will auto-renew in the next 90 days and for how much?`. Cut the wait. Answer: seven contracts, `Total Exposure: USD 275,400`. Highlight that the total matches the page. | The agent total matches the page total. |
| 9 | 1:55-2:20 | Type `Draft a non-renewal notice for the Pixelmint Design contract`. The agent shows the draft and a confirmation (`Please review`, **Confirm selected**). Pause on the draft text (Subject, three short paragraphs, placeholders). | The agent drafts the notice. You confirm before it writes. |
| 10 | 2:20-2:35 | Click **Confirm selected**. Agent says the draft was saved as a comment and the label `notice-drafted` was added. Cut to the Jira work item: comment `NON-RENEWAL NOTICE DRAFT (not sent; review before sending)` and the label. | Saved as a draft comment. Never sent automatically. |
| 11 | 2:35-2:42 | Back on the Renewal Desk page: the Pixelmint row now shows Stage `Notice drafted`. | The timeline updates: Notice drafted. |
| 12 | 2:42-2:50 | Rovo Studio > Tools > Renewal Desk: the five tool cards (Add contract, Get contract, List upcoming renewals, Record decision, Save notice draft). | The same five tools are available in Rovo Studio. |
| 13 | 2:50-2:55 | End card, dark background, centered text: `Renewal Desk` / `Never miss a contract notice deadline.` / `github.com/harvey3630-hue/renewal-desk` | Renewal Desk. Built on Forge, Rovo and MCP. |

Notes

- Shot 12 shows the tools in Rovo Studio only. The app also exposes them as an external MCP server, but connecting an external AI client was not tested, so the video does not show it and the caption does not claim it.
- The daily reminder is not shown (it runs once a day). Mention it in the Devpost text instead, with the Jira comment as proof.
- Shot 9 and 10 are the key shots for the agent: the confirmation step is Rovo's own safety prompt for write actions.
- Hook rule: the timeline and an agent answer both appear in the first 15 seconds (shots 1 and 2).
- Caption style: white text, dark translucent bar at the bottom, 36 px, kept clear of the table and the answer text. End card 5 seconds.
