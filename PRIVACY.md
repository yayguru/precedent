# Privacy policy — Precedent

Precedent is a Forge app that runs entirely on Atlassian Cloud (Runs on Atlassian). It has no external network egress.

## What the app accesses
It reads Jira work items, comments, remote links, Confluence pages and labels, and (where available) pull requests linked through the Teamwork Graph, **as the signed-in user**. A user only ever sees decisions and work they can already open in Jira or Confluence.

## What the app stores
It may store a per-project setting (which Confluence space to scan) in Forge Key-Value Storage on Atlassian's platform. It does not store names, emails, passwords, or other personal information, and it does not send data to third-party services.

## Contact
Questions: open an issue at https://github.com/yayguru/precedent/issues
