import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveProjectKey, resolveIssueKey, UserError, opCheckWorkItem, opFindPrecedent, opDecisionHealth, opDraftDecisionRecord, opPostPrecedentComment } from '../src/service.js';
import { fakeClient } from '../fixtures/fake-client.js';
import { adfToText } from '../src/core/text.js';

const NOW = '2026-11-30T12:00:00.000Z';

test('project and issue keys come from payload, Rovo context or the issue key', () => {
  assert.equal(resolveProjectKey({ projectKey: 'nwp' }), 'NWP');
  assert.equal(resolveProjectKey({ context: { jira: { issueKey: 'NWP-7' } } }), 'NWP');
  assert.equal(resolveIssueKey({ context: { jira: { issueKey: 'nwp-7' } } }), 'NWP-7');
  assert.throws(() => resolveProjectKey({ projectKey: 'bad key; drop' }), UserError);
  assert.throws(() => resolveIssueKey({ issueKey: '../../etc' }), UserError);
});

test('check-work-item tool returns a readable verdict with evidence', async () => {
  const r = await opCheckWorkItem(fakeClient(), { projectKey: 'NWP', issueKey: 'NWP-103', now: NOW });
  assert.match(r.text, /^NWP-103: verdict conflict\./);
  assert.match(r.text, /superseded/);
});

test('check-work-item and find-precedent include the real absolute decision url', async () => {
  const r = await opCheckWorkItem(fakeClient(), { projectKey: 'NWP', issueKey: 'NWP-103', now: NOW });
  assert.ok(r.data.decisions.length, 'expected related decisions');
  for (const d of r.data.decisions) {
    assert.match(d.url, /^https:\/\/northwind-pay\.atlassian\.net\/wiki\/spaces\/ENG\/pages\/\d+$/);
    assert.match(r.text, new RegExp(`url: ${d.url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  }
  assert.equal(r.text.includes('example.atlassian.net'), false);
  const found = await opFindPrecedent(fakeClient(), { projectKey: 'NWP', query: 'which database for the ledger?', now: NOW });
  assert.ok(found.data.results.some((x) => /^https:\/\/northwind-pay\.atlassian\.net\/wiki\//.test(x.url)));
  assert.match(found.text, /url: https:\/\/northwind-pay\.atlassian\.net\/wiki\/spaces\/ENG\/pages\/\d+/);
});

test('find-precedent tool answers a question', async () => {
  const r = await opFindPrecedent(fakeClient(), { projectKey: 'NWP', query: 'which database for the ledger?', now: NOW });
  assert.match(r.text.split('\n')[0], /ADR-001/);
  const none = await opFindPrecedent(fakeClient(), { projectKey: 'NWP', query: 'zzz', now: NOW });
  assert.match(none.text, /draft a decision record/);
});

test('decision-health and draft tools', async () => {
  const h = await opDecisionHealth(fakeClient(), { projectKey: 'NWP', now: NOW });
  assert.match(h.text, /^Decision health/);
  const d = await opDraftDecisionRecord(fakeClient(), { projectKey: 'NWP', topic: 'Mobile push provider', now: NOW });
  assert.match(d.text, /^# Decision: Mobile push provider/);
});

test('post-precedent-comment writes one ADF comment to the right issue', async () => {
  const client = fakeClient();
  const r = await opPostPrecedentComment(client, { projectKey: 'NWP', issueKey: 'NWP-106', now: NOW });
  assert.match(r.text, /Posted/);
  assert.equal(client.comments.length, 1);
  assert.equal(client.comments[0].key, 'NWP-106');
  assert.match(adfToText(client.comments[0].body), /graphql/i);
});
