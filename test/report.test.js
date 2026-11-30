import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runPrecedent, precedentCommentAdf, draftDecisionRecord, healthSummary, parsePage, adfToText } from '../src/core/index.js';
import { pages, issues, NOW } from '../fixtures/northwind.js';

const a = runPrecedent({ pages, issues, now: NOW });

function assertAdf(node) {
  assert.equal(typeof node.type, 'string');
  if (node.type === 'text') assert.equal(typeof node.text, 'string');
  for (const c of node.content || []) assertAdf(c);
}

test('precedent comment is valid ADF that names the conflict and the decision link', () => {
  const doc = precedentCommentAdf(a, 'NWP-101');
  assert.equal(doc.type, 'doc');
  assert.equal(doc.version, 1);
  assertAdf(doc);
  const text = adfToText(doc);
  assert.match(text, /verdict: conflict/);
  assert.match(text, /ADR-001/);
  assert.ok(JSON.stringify(doc).includes('https://northwind-pay.atlassian.net/wiki/spaces/ENG/pages/1001'));
});

test('comment for unanchored work suggests drafting a record', () => {
  assert.match(adfToText(precedentCommentAdf(a, 'NWP-110')), /No decision record covers this work/);
});

test('decision draft round-trips through the parser as a proposed record', () => {
  const md = draftDecisionRecord(a, 'Event bus for notifications');
  assert.match(md, /## Prior precedent/);
  assert.match(md, /ADR-006/);
  const [d] = parsePage({ id: 'x', title: 'Decision: Event bus for notifications', body: md });
  assert.equal(d.status, 'undecided');
});

test('health summary is short and leads with the score', () => {
  const s = healthSummary(a);
  assert.match(s.split('\n')[0], /^Decision health \d+\/100 \(grade [A-E]\)/);
  assert.ok(s.split('\n').length <= 9);
});
