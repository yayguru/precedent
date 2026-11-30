---
name: precedent
description: Check work against your team's recorded decisions (Confluence ADRs, DACI pages, decision macros) through the Precedent MCP server. Use before proposing a technology or approach, when reviewing a Jira ticket, or when someone asks "what did we decide about X".
---

# Precedent decisions skill

Precedent is a Forge app. Its `rovo:mcp` module exposes the team's decision memory as MCP tools at
`https://mcp.atlassian.com/forge/<appId>`. An Atlassian admin must first enable these tools under
Atlassian Administration > Apps > Connected apps > Precedent > Tools.

## Tools

| Tool | Use it when | Input |
|---|---|---|
| `find-precedent` | You are about to suggest a library, vendor, architecture or process, or someone asks what was decided | `query` (topic or question), optional `projectKey` |
| `check-work-item` | You are reviewing, planning or implementing a Jira work item | `issueKey`, e.g. `NWP-101` |
| `decision-health` | You need an overview of decision drift in a project | `projectKey` |
| `draft-decision-record` | No decision covers a topic, or a decision needs to change | `topic`, optional `context`, `projectKey` |

## How to act on results

1. **Before recommending an option, call `find-precedent`.** If a *decided* record ruled the option out, don't recommend it silently. Say which decision ruled it out and link it.
2. **When starting work on a ticket, call `check-work-item`.**
   - `conflict`: stop and surface the contradiction to the human, quoting the evidence.
   - `at-risk`: tell the human the decision is still open or contested, and name the owner if one is given.
   - `aligned`: proceed, and mention the decision you're following.
   - `unanchored`: proceed, but suggest `draft-decision-record` if the work is architectural.
3. **Never treat a decision as untouchable.** If the context has changed, the right move is a new superseding record (`draft-decision-record`), not quietly drifting.
4. Cite decision titles and links, and keep the quotes Precedent returns.
