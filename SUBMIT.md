# Devpost submission: Codegeist 2026

Form: https://codegeist2026.devpost.com/ → "Enter a submission". Deadline **22 Dec 2026, 12:00 PST = 21:00 Madrid**.
Fields below are copy-paste ready. The Forge app is deployed and shareable; `<<OPDE>>` now only marks the video URL and personal eligibility checkboxes.

## Project overview

**Project name:** Precedent

**Elevator pitch (≤200 chars):**
Decision memory for Jira and Confluence: Precedent finds what your team already decided and flags work that contradicts it, with a Rovo agent, MCP tools and Teamwork Graph.

**Thumbnail:** `docs/icon.svg` (export a 1200×800 PNG screenshot of the project page for the gallery)

## Project details ("About the project", markdown)

## Inspiration
Every engineering team has a graveyard of decisions: ADRs, DACI pages and meeting-notes decision macros that were carefully written and then forgotten. Six weeks later someone builds on the database the team ruled out, follows an ADR that was superseded, or re-argues a settled call in a ticket comment. The context exists in Atlassian already. What's missing is the link between *what we decided* and *what we're doing*. Codegeist's theme, "build with context, ship with confidence", is exactly this gap.

## What it does
Precedent reads decisions where teams already write them (ADR/DACI pages and Confluence decision macros), links them to Jira work, and flags drift:
- **Contradicts a decision:** active work, or a linked pull request, names an option a decided record ruled out. "Remove MongoDB" or "move off RabbitMQ" is understood as negation and isn't flagged.
- **Cites a superseded decision:** and points to the replacement.
- **Building before deciding:** in-progress work tied to a still-open decision.
- **Decision being re-argued:** a recent comment proposes a ruled-out option again.
- **Needs a decision record:** epics and architectural work with nothing behind them.
- **Decision with no work:** a decision older than 14 days that nothing implements.

Each finding carries the exact quote that triggered it and a link to the decision. Findings roll up into a 0–100 decision health score and a decision coverage figure: the share of active work anchored to a decision.

It shows up in four places:
1. A **Jira project page** with the health score, findings, a decision ledger (chosen vs ruled-out options, linked work) and a space setting.
2. A **Jira issue panel** with a verdict for the ticket (conflict, at-risk, aligned, unanchored), the evidence, and a one-click **Post precedent comment** that cites the decisions on the ticket.
3. A **Rovo agent, "Precedent"**, with five actions: find precedent, check work item, decision health, draft decision record, and post comment.
4. An **MCP server** (`rovo:mcp`) exposing the four read-only actions as tools, plus an open-source `skill.md` so third-party agents (Claude, Cursor…) check decisions before they suggest code.

## How we built it
- Forge UI Kit (`jira:projectPage`, `jira:issuePanel`), `rovo:agent` and `action` modules, `rovo:mcp`, and Forge KVS.
- **Teamwork Graph API:** the curated query `jiraWorkItemLinkedExternalPullRequests` brings in pull requests linked to each work item, so a PR titled "mongo ledger repository" is evidence too.
- Jira REST (JQL search, remote links, comments) and Confluence CQL with ADF bodies. Everything runs **as the user**, so nobody sees decisions they can't already open. There's no external egress.
- The engine (`src/core`) is dependency-free JavaScript: an ADF/markdown decision parser (status, owner, date, considered options, chosen vs ruled-out, supersession chains), TF-IDF topical linking, negation-aware option matching and a rules engine. Because it has no Forge imports, the identical code powers a public browser demo, and a test enforces that.
- 44 offline tests cover the parser, rules, loader (with recorded Jira/Confluence/Teamwork Graph response shapes), service layer and seed script. CI also validates the manifest with the official `@forge/manifest` schema, bundles every entry point and type-checks the UI Kit props.

## Challenges we ran into
- **Negation:** "Remove the legacy MongoDB session store" mentions MongoDB, but it *agrees* with the Postgres decision. We added a negation window ("remove", "drop", "move off", "away from", "instead of"…), and tests pin both the true and the false positives.
- **Decisions come in many shapes:** formal ADRs, DACI status vocabularies (NOT STARTED / IN PROGRESS / COMPLETE) and inline decision macros. A proposed ADR must not count its options as "rejected" yet.
- **Honest linking:** a topical match is shown as "topic match 39%", never as a hard link, so users can trust the explicit links.

## Accomplishments that we're proud of
- Every finding is explainable: a quote and a decision, no black box.
- One engine, four surfaces: project page, issue panel, Rovo agent and MCP tools for any agent.
- The live demo needs no login, so judges can try it in 10 seconds.

## What we learned
Most "AI for knowledge" tools retrieve documents. The bigger value is in noticing when *work* and *knowledge* disagree. That's a deterministic signal, and an agent becomes far more useful when it can cite the rule it's applying.

## What's next for Precedent
- Write-back: one-click "draft superseding ADR" pages in Confluence.
- A Teamwork Graph connector that publishes decisions as first-class graph objects, so other apps can query them.
- Scheduled scans with a weekly digest to decision owners.
- Bitbucket merge checks that warn when a PR contradicts a decision.

## Built with (tags)
atlassian-forge, forge-ui-kit, rovo, rovo-agents, rovo-mcp, mcp, teamwork-graph, jira, confluence, javascript, react, node.js, graphql, github-pages

## "Try it out" links
- Live demo: https://yayguru.github.io/precedent/
- Source: https://github.com/yayguru/precedent
- Installation link (judges): https://developer.atlassian.com/console/install/7c9fc692-f084-4e75-a791-6b850ea939ef?signature=AYABeOEROBO10SrTHnlYYvy0kPIAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB%2FlFAgcv8QL07njyx7kIvGAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDOhnk%2Bff2ATLJuP1ywIBEIA7RPHQ0g4WVgKv4zSLjTxKGqU0Jxhd1Lqq2UcpfQsoC49pg0g4vpDBZ2Vfs5fVhKQ5J4WiVQtyLKIvBcYAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgF68ej8sfIs61VRGCXDVSKXAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMhbZ6UpGfH2wGMb8qAgEQgDsfdAQpOTCmuQC9zX8mBHOHh74AYGa3K2bkrydRZDRn40Fd%2FgMqWZjipiFJBChE28lS7nRG5cdEhpcHiQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAUE5Mo53odvPPgNqbgtTIlsAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyYm%2FfSw55RbJ3ax54CARCAO5k5yTsik2iEmlhHDci3MjXkTDno9oW5V1mI0YMhXFF88MG4wjgY9mJVEqAcy%2FrrvBmE5OTbblAdSyVVAgAAAAAMAAAQAAAAAAAAAAAAAAAAAFMfn4j1TtkwFH9EY2l7Mjv%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADLXDz42WA5L7LavOGMEklNksdUB7qbCw1souyuuzLH9YGyuKlIadbkENp7iqXuzcGoIBIEMGag92gvjD%2Fd9qYzOk%2BU%3D
- App ID: `ari:cloud:ecosystem::app/7c9fc692-f084-4e75-a791-6b850ea939ef`

## Video demo link
`<<OPDE: public YouTube URL, under 5 minutes>>`, script in DEMO-VIDEO.md

Backup copy (GitHub Pages — not accepted as the Devpost video field): https://yayguru.github.io/precedent/demo.mp4

## Submission questions

- **Category:** Apps for Software Teams
- **Bonus prizes:**
  1. Best app with Atlassian MCP (`rovo:mcp` module `precedent-mcp` exposes 4 tools + `skills/precedent/SKILL.md` for third-party agents) ← **primary bonus pick**
  2. Best Agents (`rovo:agent` "Precedent" + 5 reusable `action` modules)
  3. Best apps with Teamwork Graph integration (consumes the TWG API via `requestTeamworkGraph`, curated query `jiraWorkItemLinkedExternalPullRequests`)
  - Only one bonus can be won per submission. If the form lets you tick several, tick all three; if it asks for one, choose **Atlassian MCP**.
- **Explain how your project meets the main technology requirement:**
  Precedent is a Forge app (manifest.yml with `jira:projectPage`, `jira:issuePanel`, `rovo:agent`, 5 `action` modules, `rovo:mcp`, and 6 Forge functions on the nodejs24.x runtime). It integrates Jira (JQL search, remote links, comments), Confluence (CQL search, ADF page bodies), Rovo (agent + MCP tools) and the Teamwork Graph API (curated query for linked pull requests). It's installed via a Forge installation link.
- **Installation instructions for judges:**
  1. Open the installation link and install on **both Jira and Confluence** (the link is scoped to those two apps). Rovo is needed for the agent.
  2. Optional sample data: run `node scripts/seed-site.mjs` from the repo with your own site/API token in `.env.seed`, or label any existing Confluence ADR page `adr`.
  3. In a Jira project choose **Apps → Precedent** for the project page; open any work item for the **Precedent** panel.
  4. In Rovo chat pick the **Precedent** agent: "What did we decide about the event bus?" / "Check NWP-1" (after `seed-site.mjs` on a new project the MongoDB ledger ticket is NWP-1; the offline demo uses NWP-101).
  5. MCP: in Rovo Studio → Create agent → Tools → Connected apps → Precedent; or enable the tools for external clients in Atlassian Administration and connect to `https://mcp.atlassian.com/forge/7c9fc692-f084-4e75-a791-6b850ea939ef`.
- **Testing:** `npm ci && npm test && npm run check` (no credentials needed).
- **Country of residence / team / eligibility checkboxes:** `<<OPDE fills: Spain, individual>>`
- **Marketplace bonus:** not claimed (needs a Marketplace vendor account; optional later).
