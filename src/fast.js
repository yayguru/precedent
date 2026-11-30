// Fast, single-issue preview for the issue panel. It runs the SAME engine (runPrecedent + checkWorkItem)
// on the same decision pages, but loads only the one work item instead of the whole project, so the
// panel can show this item's verdict in ~1-3 s while the full project scan (10-15 s) finishes.
//
// Why the verdict matches the full scan: links and findings for an item depend only on that item and
// the decision set (the TF-IDF index is built over decisions, not issues). Project-wide numbers (health,
// orphan decisions) do NOT survive this shortcut, so the preview never returns health.
// Known edge cases where the full scan can differ, and why the full result always replaces the preview:
//  - the full scan enriches only the 30 most recently updated active items with remote links and PRs;
//  - the full scan only sees items that are not Done or were updated in the last 30 days.
import { normaliseIssue, loadDecisionPages, loadRemotePageIds, loadLinkedPullRequests } from './atlassian.js';
import { runPrecedent, checkWorkItem } from './core/index.js';

const FIELDS = ['summary', 'description', 'status', 'labels', 'issuetype', 'created', 'updated', 'comment', 'components'];
const DAY = 86_400_000;

export async function loadSingleIssue(client, issueKey, { siteUrl = '' } = {}) {
  const res = await client.jira(`/rest/api/3/issue/${encodeURIComponent(issueKey)}?fields=${FIELDS.join(',')}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) return null;
  return normaliseIssue(await res.json(), siteUrl);
}

/** Mirrors the project JQL window: (statusCategory != Done OR updated >= -30d). */
export function inScanWindow(issue, now = Date.now()) {
  if (issue.statusCategory !== 'done') return true;
  const updated = Date.parse(issue.updated || '');
  return Number.isFinite(updated) && now - updated <= 30 * DAY;
}

export async function previewIssueCheck(client, { issueKey, spaceKey, cloudId, siteUrl = '', now } = {}) {
  const [issue, pages] = await Promise.all([loadSingleIssue(client, issueKey, { siteUrl }), loadDecisionPages(client, { spaceKey, siteUrl })]);
  if (!issue || !inScanWindow(issue, Date.parse(now || '') || Date.now())) return { key: issueKey, found: false, verdict: 'unknown', decisions: [], findings: [], preliminary: true };
  if (issue.statusCategory !== 'done') {
    const [pageIds, prs] = await Promise.all([loadRemotePageIds(client, issue.key), loadLinkedPullRequests(client, cloudId, issue)]);
    issue.links.pageIds = [...new Set([...issue.links.pageIds, ...pageIds])];
    issue.prs = prs;
  }
  const analysis = runPrecedent({ pages, issues: [issue], now });
  return { ...checkWorkItem(analysis, issueKey), preliminary: true };
}
