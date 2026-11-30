# Demo video script: Precedent (target 3:30, hard limit < 5:00)

Upload to **YouTube, public**, and paste the link into Devpost. Judging gives Presentation 20%, so the video must show it working end to end.

## Before recording (one-off, ~20 min)
1. Free Atlassian developer site with Jira + Confluence + Rovo: http://go.atlassian.com/cloud-dev
2. Create a Jira project with key **NWP** (Scrum or Kanban, team-managed) and a Confluence space with key **ENG**.
3. `forge login` → `forge register` → `forge deploy` → `forge install` (see README).
4. Seed data: `cp .env.seed.example .env.seed && chmod 600 .env.seed`, fill in site/email/API token, then `node scripts/seed-site.mjs`.
5. Open Jira → NWP → Apps → Precedent and check the score shows and findings are listed.
6. If the Rovo agent or Teamwork Graph isn't available on the site, record those parts from the live web demo (https://yayguru.github.io/precedent/, "Agent and MCP tools" tab) and say so honestly.

Screen 1920×1080, browser zoom 110%, notifications off. Voice-over can be ElevenLabs (as for ElevenCreative) or your own voice.

## Script

| Time | Screen | Voice-over |
|---|---|---|
| 0:00–0:20 | Title card "Precedent: decision memory for Jira and Confluence", then the Confluence ADR-001 page | "Teams write decisions down: ADRs, DACI pages, decision macros in meeting notes. Then they forget them. Six weeks later someone builds on the option the team ruled out. Precedent connects what you decided to what you're doing." |
| 0:20–0:45 | Confluence: ADR-001 (PostgreSQL, options list), ADR-006 (Kafka; ADR-002 superseded), meeting notes with decision macros | "Precedent reads decisions where you already write them. It works out status, owner, the option you chose, and the options you ruled out, including supersession chains like ADR-002 replaced by ADR-006." |
| 0:45–1:30 | Jira → NWP → Apps → **Precedent** project page: score 46/100, findings table; hover the MongoDB contradiction quote | "Here's the project. Decision health is 46. Four high findings. NWP-101 is putting the payouts ledger in MongoDB, which ADR-001 explicitly ruled out. Here's the quote that triggered it. NWP-103 is still following ADR-002, which was superseded by the Kafka decision." |
| 1:30–1:50 | Decision ledger tab, then the settings tab | "The ledger shows every decision: what was chosen, what was ruled out, and which work implements it. ADR-003 has no work behind it at all." |
| 1:50–2:30 | Open **NWP-101**, Precedent issue panel: verdict *conflict*; click **Post precedent comment**; scroll to the posted comment | "On the ticket itself, the panel shows the verdict and the evidence. One click posts the precedent as a comment, so the whole team sees the reasoning, not just the person who remembers." |
| 2:30–2:45 | Open **NWP-113** "Move notification fan-out off RabbitMQ" → verdict aligned | "It understands negation. Moving *off* RabbitMQ agrees with the Kafka decision, so there's no false alarm." |
| 2:45–3:15 | Rovo chat → **Precedent** agent: "What did we decide about the event bus?" then "Check NWP-104" (re-litigation comment) | "The Rovo agent answers from the records and cites them. On NWP-104 it spots that a recent comment is re-arguing RabbitMQ, and suggests writing a superseding decision instead of drifting." |
| 3:15–3:35 | Rovo Studio → Create agent → Tools → Connected apps → Precedent tools; then `skills/precedent/SKILL.md` on GitHub | "The same tools are exposed through Atlassian MCP with the rovo:mcp module. Any agent, inside Rovo or a coding agent outside it, can check decisions before it writes code. There's an open skill file for that." |
| 3:35–3:50 | README architecture + mention Teamwork Graph PR evidence (show PR title line in a finding if seeded with a linked PR; otherwise show code `PR_QUERY`) | "Pull requests linked to each work item come from the Teamwork Graph, so a PR called 'mongo ledger repository' counts as evidence. Everything runs as the user, with no data leaving Atlassian." |
| 3:50–4:05 | Live web demo page + GitHub repo, test run `npm test` (44 passing) | "Try it without installing at yayguru.github.io/precedent. Same engine, in your browser. Precedent: ship with confidence, because you know what you already decided." |

## Shot checklist
- [ ] Score and findings visible on the project page
- [ ] A quote under a contradiction
- [ ] Post precedent comment → comment appears on the ticket
- [ ] Rovo agent answer with a decision link
- [ ] MCP tools visible in Rovo Studio
- [ ] Teamwork Graph mentioned with something on screen
- [ ] Total length < 5:00, public on YouTube
