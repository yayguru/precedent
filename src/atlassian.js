// Data loading from Jira, Confluence and Teamwork Graph.
// Every call goes through an injected `client`, so tests can run fully offline with fixtures.
import { adfToText, adfLinks, pageIdsIn } from './core/text.js';

export const DECISION_LABELS = ['adr', 'decision', 'decision-record', 'daci', 'architecture-decision'];

export function decisionCql(spaceKey) {
  const labelClause = `label in (${DECISION_LABELS.map((l) => `"${l}"`).join(',')})`;
  const titleClause = 'title ~ "ADR" OR title ~ "decision" OR title ~ "meeting notes" OR title ~ "DACI"';
  const scope = spaceKey ? ` AND space = "${String(spaceKey).replace(/"/g, '')}"` : '';
  return `type = page AND (${labelClause} OR ${titleClause})${scope} ORDER BY lastmodified DESC`;
}

export function issueJql(projectKey) {
  const key = String(projectKey).replace(/"/g, '');
  return `project = "${key}" AND (statusCategory != Done OR updated >= -30d) ORDER BY updated DESC`;
}

async function json(res) {
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    const err = new Error(`HTTP ${res.status}: ${body.slice(0, 200)}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export function normaliseIssue(raw, siteUrl = '') {
  const f = raw.fields || {};
  const description = adfToText(f.description).trim();
  const comments = (f.comment?.comments || []).map((c) => ({
    author: c.author?.displayName || null,
    body: adfToText(c.body).trim(),
    created: c.created,
  }));
  const urls = [...adfLinks(f.description), ...(f.comment?.comments || []).flatMap((c) => adfLinks(c.body))];
  return {
    key: raw.key,
    id: raw.id,
    summary: f.summary || '',
    description,
    type: f.issuetype?.name || null,
    status: f.status?.name || null,
    statusCategory: f.status?.statusCategory?.key || 'new',
    labels: f.labels || [],
    components: (f.components || []).map((c) => c.name),
    created: f.created,
    updated: f.updated,
    url: siteUrl ? `${siteUrl}/browse/${raw.key}` : null,
    links: { pageIds: pageIdsIn(urls.join(' ') + ' ' + description), urls },
    comments,
    prs: [],
  };
}

/** Wiki origin: Confluence `_links.base` (e.g. https://site.atlassian.net/wiki), or siteUrl + /wiki. */
export function confluenceWikiOrigin(siteUrl = '', base = '') {
  const b = String(base || '').replace(/\/$/, '');
  if (b) return b;
  const s = String(siteUrl || '').replace(/\/$/, '');
  if (!s) return '';
  return s.endsWith('/wiki') ? s : `${s}/wiki`;
}

function originFromSelf(self) {
  const m = String(self || '').match(/^(https?:\/\/[^/\s]+\/wiki)(?=\/|$)/i);
  return m ? m[1] : '';
}

/** Absolute Confluence page URL. Prefer `_links.base` (or `_links.self`) + `webui`; then siteUrl; then page id. Never invent a host. */
export function absolutePageUrl(raw = {}, siteUrl = '', base = '') {
  const links = raw._links || {};
  const webui = String(links.webui || '');
  if (/^https?:\/\//i.test(webui)) return webui;
  const origin = confluenceWikiOrigin(siteUrl, links.base || base || originFromSelf(links.self));
  if (origin && webui) {
    const path = webui.startsWith('/') ? webui : `/${webui}`;
    return `${origin}${path}`;
  }
  const id = raw.id != null && String(raw.id).trim();
  if (origin && id) {
    const space = raw.space?.key || raw.spaceKey;
    if (space) return `${origin}/spaces/${space}/pages/${id}`;
    return `${origin}/pages/viewpage.action?pageId=${encodeURIComponent(id)}`;
  }
  return null;
}

export function normalisePage(raw, siteUrl = '', base = '') {
  let body = raw.body?.atlas_doc_format?.value ?? raw.body?.storage?.value ?? '';
  if (typeof body === 'string' && body.trim().startsWith('{')) {
    try {
      body = JSON.parse(body);
    } catch {
      /* keep as text */
    }
  }
  return {
    id: String(raw.id),
    title: raw.title,
    url: absolutePageUrl(raw, siteUrl, base),
    body,
    labels: (raw.metadata?.labels?.results || []).map((l) => l.name),
    created: raw.history?.createdDate || null,
    updated: raw.version?.when || null,
    owner: raw.history?.createdBy?.displayName || null,
  };
}

export async function loadIssues(client, projectKey, { max = 100, siteUrl = '' } = {}) {
  const res = await client.jira('/rest/api/3/search/jql', {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jql: issueJql(projectKey),
      maxResults: max,
      fields: ['summary', 'description', 'status', 'labels', 'issuetype', 'created', 'updated', 'comment', 'components'],
    }),
  });
  const data = await json(res);
  return (data.issues || []).map((i) => normaliseIssue(i, siteUrl));
}

/** Confluence remote links on an issue ("mentioned in" / "links to" pages) */
export async function loadRemotePageIds(client, issueKey) {
  try {
    const res = await client.jira(`/rest/api/3/issue/${encodeURIComponent(issueKey)}/remotelink`, { headers: { Accept: 'application/json' } });
    const links = await json(res);
    return links.flatMap((l) => pageIdsIn(l.object?.url || ''));
  } catch {
    return [];
  }
}

export async function loadDecisionPages(client, { spaceKey, max = 50, siteUrl = '' } = {}) {
  const q = new URLSearchParams({
    cql: decisionCql(spaceKey),
    limit: String(max),
    expand: 'body.atlas_doc_format,metadata.labels,version,history',
  });
  try {
    const res = await client.confluence(`/wiki/rest/api/content/search?${q}`, { headers: { Accept: 'application/json' } });
    const data = await json(res);
    const base = data._links?.base || '';
    return (data.results || []).map((p) => normalisePage(p, siteUrl, base));
  } catch (e) {
    // Confluence not installed on this site, or no permission: degrade to Jira-only analysis
    if (client.log) client.log('confluence unavailable', e.message);
    return [];
  }
}

export const PR_QUERY = `query precedent_linkedPullRequests($id: ID!) {
  jiraWorkItemLinkedExternalPullRequests(id: $id, first: 25) {
    edges { node { __typename ... on ExternalPullRequest { title description status url } } }
  }
}`;

/** Teamwork Graph: pull requests linked to a work item (Bitbucket, GitHub, GitLab via connectors). */
export async function loadLinkedPullRequests(client, cloudId, issue) {
  if (!client.graph || !cloudId || !issue.id) return [];
  try {
    const ari = `ari:cloud:jira:${cloudId}:issue/${issue.id}`;
    const res = await client.graph(PR_QUERY, { id: ari });
    const edges = res?.data?.jiraWorkItemLinkedExternalPullRequests?.edges || [];
    return edges
      .map((e) => e.node)
      .filter((n) => n && n.title)
      .map((n) => ({ title: n.title, description: n.description || '', status: n.status || null, url: n.url || null }));
  } catch (e) {
    if (client.log) client.log('teamwork graph unavailable', e.message);
    return [];
  }
}

/** Load everything Precedent needs for a Jira project. */
export async function loadWorkspace(client, { projectKey, spaceKey, cloudId, siteUrl = '', enrichLimit = 30 } = {}) {
  const [issues, pages] = await Promise.all([loadIssues(client, projectKey, { siteUrl }), loadDecisionPages(client, { spaceKey, siteUrl })]);
  // Enrich the most recently updated active items with remote links + Teamwork Graph PRs.
  const enrich = issues.filter((i) => i.statusCategory !== 'done').slice(0, enrichLimit);
  await Promise.all(
    enrich.map(async (i) => {
      const [pageIds, prs] = await Promise.all([loadRemotePageIds(client, i.key), loadLinkedPullRequests(client, cloudId, i)]);
      i.links.pageIds = [...new Set([...i.links.pageIds, ...pageIds])];
      i.prs = prs;
    })
  );
  return { issues, pages };
}

export async function addComment(client, issueKey, adfBody) {
  const res = await client.jira(`/rest/api/3/issue/${encodeURIComponent(issueKey)}/comment`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ body: adfBody }),
  });
  return json(res);
}
