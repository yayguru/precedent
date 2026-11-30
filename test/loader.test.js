import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadWorkspace, decisionCql, issueJql, normalisePage, absolutePageUrl, PR_QUERY } from '../src/atlassian.js';
import { runPrecedent } from '../src/core/index.js';
import { fakeClient } from '../fixtures/fake-client.js';
import { pages, issues, NOW } from '../fixtures/northwind.js';

const sig = (f) => `${f.type}:${f.issueKey || '-'}:${f.decisionId || '-'}`;

test('loader output matches the fixture analysis end to end (Jira + Confluence + Teamwork Graph)', async () => {
  const client = fakeClient();
  const ws = await loadWorkspace(client, { projectKey: 'NWP', cloudId: '11111111-2222-3333-4444-555555555555', siteUrl: 'https://northwind-pay.atlassian.net' });
  assert.equal(ws.issues.length, issues.length);
  assert.equal(ws.pages.length, pages.length);
  const i102 = ws.issues.find((i) => i.key === 'NWP-102');
  assert.ok(i102.links.pageIds.includes('1001'), 'remote link page id');
  const i101 = ws.issues.find((i) => i.key === 'NWP-101');
  assert.equal(i101.prs[0].title, 'feat(payouts): mongo ledger repository');
  assert.ok(client.calls.some((c) => c[0] === 'graph' && c[2] === 'ari:cloud:jira:11111111-2222-3333-4444-555555555555:issue/10101'));
  const viaLoader = runPrecedent({ ...ws, now: NOW }).findings.map(sig).sort();
  const direct = runPrecedent({ pages, issues, now: NOW }).findings.map(sig).sort();
  assert.deepEqual(viaLoader, direct);
});

test('done issues are not enriched (saves API calls)', async () => {
  const client = fakeClient();
  await loadWorkspace(client, { projectKey: 'NWP', cloudId: 'c' });
  assert.ok(!client.calls.some((c) => c[2].includes('NWP-107')));
});

test('Confluence or Teamwork Graph outages degrade gracefully', async () => {
  const ws = await loadWorkspace(fakeClient({ confluenceDown: true, graphDown: true }), { projectKey: 'NWP', cloudId: 'c' });
  assert.equal(ws.pages.length, 0);
  assert.equal(ws.issues.length, issues.length);
  assert.ok(ws.issues.every((i) => i.prs.length === 0));
});

test('query builders escape quotes', () => {
  assert.ok(!decisionCql('EN"G OR 1=1').includes('"EN"G'));
  assert.equal(issueJql('A"B'), 'project = "AB" AND (statusCategory != Done OR updated >= -30d) ORDER BY updated DESC');
  assert.match(decisionCql(), /label in \("adr"/);
});

test('normalisePage parses ADF JSON bodies and builds the web URL', () => {
  const p = normalisePage({ id: 5, title: 'T', body: { atlas_doc_format: { value: '{"type":"doc","content":[]}' } }, _links: { webui: '/spaces/X/pages/5' } }, 'https://s.atlassian.net');
  assert.deepEqual(p.body, { type: 'doc', content: [] });
  assert.equal(p.url, 'https://s.atlassian.net/wiki/spaces/X/pages/5');
});

test('Teamwork Graph query uses a curated query with a named operation', () => {
  assert.match(PR_QUERY, /^query precedent_linkedPullRequests\(\$id: ID!\)/);
  assert.match(PR_QUERY, /jiraWorkItemLinkedExternalPullRequests\(id: \$id, first: 25\)/);
});

test('absolutePageUrl uses the real Confluence base or page id and never invents a host', () => {
  const webui = { id: 5, _links: { webui: '/spaces/X/pages/5' } };
  assert.equal(absolutePageUrl(webui, 'https://s.atlassian.net'), 'https://s.atlassian.net/wiki/spaces/X/pages/5');
  assert.equal(
    absolutePageUrl(webui, '', 'https://s.atlassian.net/wiki'),
    'https://s.atlassian.net/wiki/spaces/X/pages/5',
  );
  assert.equal(
    absolutePageUrl({ id: 5, _links: { webui: '/spaces/X/pages/5', base: 'https://from-item.atlassian.net/wiki' } }),
    'https://from-item.atlassian.net/wiki/spaces/X/pages/5',
  );
  assert.equal(
    absolutePageUrl({ id: 9, space: { key: 'ENG' } }, 'https://s.atlassian.net'),
    'https://s.atlassian.net/wiki/spaces/ENG/pages/9',
  );
  assert.equal(
    absolutePageUrl({ id: 9, _links: { self: 'https://s.atlassian.net/wiki/rest/api/content/9' } }),
    'https://s.atlassian.net/wiki/pages/viewpage.action?pageId=9',
  );
  assert.equal(absolutePageUrl({ id: 5, _links: { webui: '/spaces/X/pages/5' } }), null);
  assert.equal(absolutePageUrl({ title: 'ADR-001' }), null);
});

test('pages loaded without siteUrl still get an absolute url from _links.base', async () => {
  const ws = await loadWorkspace(fakeClient(), { projectKey: 'NWP' });
  assert.ok(ws.pages.length);
  for (const page of ws.pages) {
    assert.match(page.url, /^https:\/\/northwind-pay\.atlassian\.net\/wiki\/spaces\/ENG\/pages\/\d+$/);
  }
});
