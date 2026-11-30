// Offline stand-in for Jira / Confluence / Teamwork Graph, built from the Northwind fixture.
// Returns responses in the exact shapes the real REST and GraphQL APIs use.
import { pages, issues } from './northwind.js';

const adf = (text) => ({ type: 'doc', version: 1, content: text ? [{ type: 'paragraph', content: [{ type: 'text', text }] }] : [] });

export function rawIssue(i) {
  return {
    id: i.id,
    key: i.key,
    fields: {
      summary: i.summary,
      description: adf(i.description),
      status: { name: i.status, statusCategory: { key: i.statusCategory } },
      labels: i.labels,
      components: [],
      issuetype: { name: i.type },
      created: '2026-11-01T10:00:00.000+0000',
      updated: '2026-11-28T10:00:00.000+0000',
      comment: { comments: i.comments.map((c) => ({ author: { displayName: c.author }, body: adf(c.body), created: c.created })) },
    },
  };
}

export function rawPage(p) {
  return {
    id: p.id,
    type: 'page',
    title: p.title,
    body: { atlas_doc_format: { value: JSON.stringify(p.body), representation: 'atlas_doc_format' } },
    metadata: { labels: { results: p.labels.map((name) => ({ name })) } },
    version: { when: p.updated },
    history: { createdDate: p.updated, createdBy: { displayName: p.owner } },
    _links: { webui: `/spaces/ENG/pages/${p.id}` },
  };
}

const response = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});

export function fakeClient({ confluenceDown = false, graphDown = false } = {}) {
  const calls = [];
  const comments = [];
  // explicit links live in remote links here (the description-only fixture has them inline too)
  const remote = { 'NWP-102': [{ object: { url: 'https://northwind-pay.atlassian.net/wiki/spaces/ENG/pages/1001' } }] };
  const prs = { 'NWP-101': [{ title: 'feat(payouts): mongo ledger repository', status: 'OPEN', url: 'https://github.com/northwind/payouts/pull/42' }] };
  return {
    calls,
    comments,
    async jira(path, opts = {}) {
      calls.push(['jira', opts.method || 'GET', path]);
      if (path === '/rest/api/3/search/jql') {
        const body = JSON.parse(opts.body);
        if (!/project = "NWP"/.test(body.jql)) return response(200, { issues: [] });
        return response(200, { issues: issues.map((i) => rawIssue({ ...i, prs: [] })) });
      }
      let m;
      if ((m = path.match(/^\/rest\/api\/3\/issue\/([^/]+)\/remotelink$/))) return response(200, remote[decodeURIComponent(m[1])] || []);
      if ((m = path.match(/^\/rest\/api\/3\/issue\/([^/]+)\/comment$/)) && opts.method === 'POST') {
        comments.push({ key: decodeURIComponent(m[1]), body: JSON.parse(opts.body).body });
        return response(201, { id: String(90000 + comments.length) });
      }
      return response(404, { errorMessages: ['not found'] });
    },
    async confluence(path) {
      calls.push(['confluence', 'GET', path]);
      if (confluenceDown) return response(404, { message: 'Confluence is not installed' });
      if (path.startsWith('/wiki/rest/api/content/search?')) return response(200, { results: pages.map(rawPage), _links: { base: 'https://northwind-pay.atlassian.net/wiki' } });
      return response(404, {});
    },
    async graph(query, variables) {
      calls.push(['graph', 'POST', variables.id]);
      if (graphDown) throw new Error('graph 503');
      const id = variables.id.split('/').pop();
      const key = issues.find((i) => i.id === id)?.key;
      return { data: { jiraWorkItemLinkedExternalPullRequests: { edges: (prs[key] || []).map((n) => ({ node: { __typename: 'ExternalPullRequest', ...n } })) } } };
    },
  };
}
