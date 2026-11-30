import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runPrecedent, findPrecedent, checkWorkItem, affirmativeMention, analyze } from '../src/core/index.js';
import { pages, issues, NOW } from '../fixtures/northwind.js';

const a = runPrecedent({ pages, issues, now: NOW });
const sig = (f) => `${f.type}:${f.issueKey || '-'}:${f.decisionId || '-'}`;

test('Northwind: exactly the expected findings, highest severity first', () => {
  assert.deepEqual(a.findings.map(sig).sort(), [
    'contradiction:NWP-101:C1001',
    'contradiction:NWP-103:C1006',
    'contradiction:NWP-106:C1005',
    'orphan-decision:-:C1003',
    'relitigation:NWP-104:C1006',
    'stale-basis:NWP-103:C1002',
    'unanchored:NWP-109:-',
    'undecided-dependency:NWP-105:C1004',
    'undecided-dependency:NWP-108:C2001-d3',
  ]);
  const sev = a.findings.map((f) => f.severity);
  assert.deepEqual(sev, [...sev].sort((x, y) => ['high', 'medium', 'low'].indexOf(x) - ['high', 'medium', 'low'].indexOf(y)));
});

test('every contradiction carries the quote that triggered it', () => {
  for (const f of a.findings.filter((x) => x.type === 'contradiction')) assert.ok(f.quote && f.quote.length > 5, f.id);
  const f = a.findings.find((x) => sig(x) === 'contradiction:NWP-101:C1001');
  assert.match(f.quote, /MongoDB/);
});

test('negated mentions are not drift ("remove MongoDB", "move off RabbitMQ")', () => {
  assert.ok(!a.findings.some((f) => f.issueKey === 'NWP-110'));
  assert.ok(!a.findings.some((f) => f.issueKey === 'NWP-113'));
  assert.equal(affirmativeMention('Drop the old MongoDB cluster', 'mongodb'), null);
  assert.equal(affirmativeMention('Migrate away from RabbitMQ', 'rabbitmq'), null);
  assert.match(affirmativeMention('Replace Redis. Then add MongoDB index', 'mongodb'), /MongoDB/);
});

test('done work never raises drift, only re-litigation', () => {
  const done = issues.filter((i) => i.statusCategory === 'done').map((i) => i.key);
  assert.ok(!a.findings.some((f) => done.includes(f.issueKey) && f.type !== 'relitigation'));
});

test('old comments are not re-litigation', () => {
  const old = issues.map((i) => (i.key === 'NWP-104' ? { ...i, comments: [{ ...i.comments[0], created: '2026-09-01T00:00:00Z' }] } : i));
  const r = runPrecedent({ pages, issues: old, now: NOW });
  assert.ok(!r.findings.some((f) => f.type === 'relitigation'));
});

test('a fresh decision is not an orphan yet', () => {
  const r = runPrecedent({ pages, issues, now: '2026-08-12T00:00:00Z' });
  assert.ok(!r.findings.some((f) => f.type === 'orphan-decision' && f.decisionId === 'C1003'));
});

test('explicit links: remote page id and ADR tag in text', () => {
  const l = (k, d) => a.links.find((x) => x.issueKey === k && x.decisionId === d);
  assert.equal(l('NWP-102', 'C1001').how, 'explicit');
  assert.equal(l('NWP-103', 'C1002').how, 'explicit');
});

test('health is bounded and explains itself', () => {
  assert.ok(a.health.score > 0 && a.health.score < 100);
  assert.equal(a.health.activeIssues, 10);
  assert.equal(a.health.findingsBySeverity.high, 4);
  assert.equal(a.health.decisionsByStatus.superseded, 1);
  const clean = analyze({ decisions: [], issues: [] });
  assert.equal(clean.health.score, 100);
  assert.equal(clean.findings.length, 0);
});

test('findPrecedent ranks the live decision first and skips superseded ones', () => {
  const r = findPrecedent(a, 'what did we decide about the event bus for refunds and settlement?');
  assert.equal(r[0].id, 'C1006');
  assert.ok(r.findIndex((x) => x.id === 'C1002') > 0 || !r.some((x) => x.id === 'C1002'));
  assert.equal(findPrecedent(a, 'ledger database')[0].id, 'C1001');
  assert.equal(findPrecedent(a, 'zzz qqq').length, 0);
});

test('findPrecedent accepts an issue key in the question', () => {
  assert.ok(findPrecedent(a, 'anything relevant to NWP-102?').some((x) => x.id === 'C1001'));
});

test('checkWorkItem verdicts', () => {
  assert.equal(checkWorkItem(a, 'NWP-101').verdict, 'conflict');
  assert.equal(checkWorkItem(a, 'NWP-105').verdict, 'at-risk');
  assert.equal(checkWorkItem(a, 'NWP-102').verdict, 'aligned');
  assert.equal(checkWorkItem(a, 'NWP-110').verdict, 'unanchored');
  assert.equal(checkWorkItem(a, 'NWP-999').found, false);
});

test('decision age comes from the "Date:" line, so freshly seeded pages still behave', () => {
  const fresh = pages.map((p) => ({ ...p, updated: NOW }));
  const r = runPrecedent({ pages: fresh, issues, now: NOW });
  assert.ok(r.findings.some((f) => f.type === 'orphan-decision' && f.decisionId === 'C1003'));
});
