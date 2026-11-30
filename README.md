# Precedent

**Decision memory for Jira and Confluence.** Precedent finds what your team already decided and flags Jira work that drifts from it, with the exact quote that triggered each finding.

- **Live demo (no login):** https://yayguru.github.io/precedent/ runs the same engine as the Forge app (`src/core`) in your browser on a sample workspace.
- **Forge app:** a Jira project page, a Jira issue panel, a Rovo agent with 5 actions, and a `rovo:mcp` server that exposes 4 read-only tools to any MCP client.
- **Teamwork Graph:** pull requests linked to each work item come from the Teamwork Graph curated query `jiraWorkItemLinkedExternalPullRequests`, so a PR titled "mongo ledger repository" counts as evidence.
- Built for **Atlassian Codegeist 2026**, category *Apps for Software Teams*.

## The problem

Teams write decisions down in ADRs, DACI pages and meeting-notes decision macros, and then they forget them. Six weeks later:

- someone builds on the option the team ruled out ("Store payouts ledger in MongoDB" after *ADR-001: PostgreSQL for the ledger*);
- a ticket cites a decision that was superseded (*ADR-002 RabbitMQ*, replaced by *ADR-006 Kafka*);
- work starts while the decision is still open (Flutter screens while *ADR-004 Mobile stack* is "Proposed");
- a settled call gets re-argued in comments ("should we go back to RabbitMQ?").

Nobody notices until review, or production. The knowledge exists in Atlassian already. What's missing is the connection between *what we decided* and *what we're doing*.

## What Precedent does

| Finding | Severity | Trigger |
|---|---|---|
| **Contradicts a decision** | high | An active work item (summary, description or linked PR) names an option a decided record ruled out. Negated mentions such as "remove MongoDB" or "move off RabbitMQ" don't count. |
| **Cites a superseded decision** | high | Work explicitly links an ADR whose status is superseded. Precedent points to the replacement. |
| **Building before deciding** | medium | In-progress work is linked to a proposed/undecided record or an open decision macro. |
| **Decision being re-argued** | medium | A comment from the last 30 days proposes a ruled-out option ("why don't we…", "should we go back to…"). |
| **Needs a decision record** | low | An epic, or work labelled `architecture` / `needs-decision` / `spike`, with no decision behind it. |
| **Decision with no work** | low | Decided more than 14 days ago, but no work item references it. |

It rolls these up into a **decision health score** (0–100) and a **decision coverage** figure: the share of active work anchored to a decision.

Every finding is deterministic and explainable: no LLM call is needed to produce it, and each one shows the quote and the decision it came from. The Rovo agent adds the conversation on top.

### Where it shows up

1. **Jira project page** (Apps > Precedent): health score, findings table, decision ledger (chosen / ruled-out options, linked work), and a setting to pick the Confluence space to scan.
2. **Jira issue panel**: a verdict for this ticket (`conflict`, `at-risk`, `aligned`, `unanchored`), the evidence, the relevant decisions, and a **Post precedent comment** button that writes the citation onto the ticket for everyone.
3. **Rovo agent "Precedent"**: "What did we decide about the event bus?", "Does NWP-101 contradict anything?", "How healthy are our decisions?", "Draft a decision record for multi-currency FX".
4. **MCP server** (`rovo:mcp`): `find-precedent`, `check-work-item`, `decision-health` and `draft-decision-record` as tools for other Rovo agents, and for external clients through `https://mcp.atlassian.com/forge/<appId>` once an admin enables them.

## How it reads decisions

Precedent works with what teams already write, so there's no new template to adopt:

- **ADR / DACI pages**: pages labelled `adr`, `decision`, `decision-record` or `daci`, or titled `ADR-…`, `DACI…`, `…decision…`. It reads `Status:` (Accepted / Proposed / Superseded by ADR-006 / Deprecated …), `Owner:`, `Date:`, a *Considered options* list and a *Decision* section. The chosen option is the one the decision names ("We will use PostgreSQL…"). The other options become ruled-out. Phrases like "instead of X", "we will not use X" and "rather than X" are understood too.
- **Decision macros** in any page, for example meeting notes: each `DECIDED` / `UNDECIDED` item becomes a lightweight decision.
- **Links** between work and decisions: an explicit Confluence link or remote link, an `ADR-00x` tag in the ticket, or the issue key in the page. Otherwise a TF-IDF topical match (cosine ≥ 0.22) is used, and it's shown as "topic match 39%", never passed off as a hard link.

## Atlassian platform usage

| Capability | How Precedent uses it |
|---|---|
| Forge UI Kit | `jira:projectPage` + `jira:issuePanel` (`src/frontend/*.jsx`) |
| Rovo agent | `rovo:agent` with prompt `prompts/agent.md` and 5 `action` modules |
| Atlassian MCP | `rovo:mcp` exposing 4 read-only actions as MCP tools |
| Teamwork Graph | `requestTeamworkGraph` curated query `jiraWorkItemLinkedExternalPullRequests` (scopes `read:graph:issue:jira`, `read:graph:pull-request:external`) |
| Jira REST | `search/jql`, remote links, comments (`read:jira-work`, `write:jira-work`) |
| Confluence REST | CQL content search with ADF bodies (`search:confluence`, `read:confluence-content.all`) |
| Forge KVS | per-project Confluence space setting (`storage:app`) |

Compatibility: Jira required, Confluence optional. Without Confluence, Precedent still checks work items but finds no decisions, and says so. All reads run **as the user**, so nobody sees decisions they can't already open. There's no external egress and no data leaves Atlassian.

## Architecture

```
Confluence pages ──CQL──┐                  ┌─> project page (UI Kit)
Jira work items ──JQL───┼─> src/atlassian ─┤
Teamwork Graph PRs ─────┘    (loader)      │   src/core (pure JS, no deps)
                                           ├─> parse decisions → link → rules → health
                                           ├─> issue panel (UI Kit)
                                           ├─> Rovo actions ──> Rovo agent
                                           └─> rovo:mcp tools ──> any MCP client
```

`src/core` has no Forge or Node imports, which is why the GitHub Pages demo runs exactly the same code. A test enforces that `docs/core` is byte-identical to `src/core`.

## Run it

```bash
npm ci
npm test            # 44 offline tests, no secrets, no network
npm run check       # official @forge/manifest schema validation + esbuild bundle + UI Kit prop typecheck
npm run demo        # terminal demo on the Northwind workspace
npm run demo NWP-101
npm run demo "what did we decide about the ledger database?"
```

### Deploy to your Atlassian site

You need a free [Atlassian developer site](http://go.atlassian.com/cloud-dev) with Jira and Confluence, and Rovo enabled.

```bash
npm install -g @forge/cli@latest
forge login                # Atlassian account email + API token
forge register             # writes your own app id into manifest.yml
forge deploy
forge install --product jira --site <your-site>.atlassian.net
# If Confluence decisions do not show up, also run the install for Confluence on the same site
```

Optional demo data: `cp .env.seed.example .env.seed && chmod 600 .env.seed`, fill it in, then `node scripts/seed-site.mjs --dry-run` and `node scripts/seed-site.mjs`. This creates the 7 Northwind decision pages and 12 work items on your site.

## Data model

Work items reaching the engine: `{ key, summary, description, type, status, statusCategory: new|indeterminate|done, labels[], links.pageIds[], comments[{author, body, created}], prs[{title, status, url}] }`.
Decisions: `{ id, kind: record|inline, title, status: decided|undecided|superseded|rejected, chosen[], rejected[], options[], owner, date, supersededById, source{pageId, url} }`.

## Limitations (honest list)

- Option matching is lexical with a small alias table (postgres/postgresql, k8s/kubernetes, mongo/mongodb …). A ruled-out option described only by paraphrase won't be caught.
- Scans the 100 most recently updated issues of a project and 50 decision pages per run. That's enough for a team; portfolio-wide scanning would need a scheduled trigger and storage.
- Teamwork Graph and `rovo:mcp` are in Preview on Atlassian's side. Precedent degrades gracefully if either is unavailable.

## License

MIT
