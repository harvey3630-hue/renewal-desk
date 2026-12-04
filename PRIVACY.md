# Privacy Policy - Renewal Desk

Last updated: 2026-12-05

Renewal Desk is an Atlassian Forge app that tracks vendor contract renewal dates in Jira. This page says what data the app handles and where it lives.

## Short version

- The app makes **no calls to any server outside Atlassian**. It declares no external network access (`permissions.external` is absent from `manifest.yml`) and the source contains no `fetch` or HTTP client code.
- The app **does not send any data to us or to any third party**. We run no server and have no database.
- All data stays inside **your own Jira site** and **Forge's built-in app storage for that site**.
- The app uses **no analytics, no tracking and no advertising**.
- The app does not call an AI model of its own. The Rovo agent and the MCP tools run on Atlassian's platform; the AI that reads the tool results is whichever Rovo (or MCP client) model you use, under Atlassian's or your client's terms.

## What data the app handles

| Data | Where it is stored | Why |
| --- | --- | --- |
| Contract terms you enter or load as sample data: vendor, product, annual cost, currency, term end date, notice period, auto-renewal flag, renewal term, optional contract URL, stage, who owns it (Atlassian account id) | Jira work item **property** `renewalDesk.contract` on each contract work item, in your Jira site | To compute the last day to send notice, the time left and the amount that auto-renews |
| Work item summary, labels, assignee, comments (reminders, notice drafts, decisions) | Normal Jira fields of the contract work item, in your Jira site | To make contracts visible and actionable in Jira |
| An index of contract work item keys (with a sample-data flag), which reminder levels were already sent per work item, and the key of the project used for sample data | **Forge key-value storage** (`storage:app` scope), scoped to your installation of the app | To list contracts quickly and to send each reminder only once |

The app reads and writes Jira data **as the signed-in user** (page, Rovo agent, MCP tools) or **as the app** (the daily reminder job), only through Atlassian's Jira REST API, and only with the scopes `read:jira-work`, `write:jira-work` and `storage:app`.

The app does not copy personal data (such as Atlassian account ids) into any system of its own. Account ids appear only in the Jira work item property above (owner, and who saved a notice draft).

## Rovo and MCP

When you use the Renewal Desk agent in Rovo Chat, Rovo passes your request to the app's actions and shows the results. When an administrator enables the app's tools for external MCP clients, those clients receive the same tool results under your own Jira permissions. What an external AI client does with the results is governed by that client, not by this app.

## Retention and deleting your data

- Data stays until you delete it. The app has no hidden copies.
- **Sample data**: the Clear sample data button deletes the sample work items it created (this needs the *Delete work items* permission in the project) and their storage entries.
- **Your own contract work items** are normal Jira work items: delete them in Jira, or remove the work item property.
- **Uninstalling the app** (Atlassian Administration > Apps > Connected apps > Renewal Desk > Uninstall, or `forge uninstall`) stops the app. The app's Forge storage belongs to the installation; its removal after uninstall is handled by Atlassian, see Atlassian's Forge data-handling documentation for the exact timing. Work items, comments, labels and work item properties created by the app **remain in Jira** until you delete them, because they are your Jira data.

## Children

The app is a business tool and is not directed at children.

## Changes

If this policy changes, the new text is published in this file with a new "Last updated" date.

## Contact

Questions or requests about this policy: https://github.com/harvey3630-hue/renewal-desk/issues
