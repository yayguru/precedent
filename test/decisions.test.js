import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePage, parsePages, extractChoice, mentions, normaliseStatus } from '../src/core/decisions.js';
import { pages } from '../fixtures/northwind.js';

test('ADR page: status, chosen and rejected options', () => {
  const [d] = parsePage(pages[0]);
  assert.equal(d.kind, 'record');
  assert.equal(d.status, 'decided');
  assert.deepEqual(d.chosen, ['postgresql']);
  assert.deepEqual(d.rejected, ['mongodb', 'dynamodb']);
  assert.equal(d.owner, 'Priya Nair');
});

test('superseded ADR resolves to its replacement', () => {
  const all = parsePages(pages);
  const old = all.find((d) => d.id === 'C1002');
  assert.equal(old.status, 'superseded');
  assert.equal(old.supersededById, 'C1006');
});

test('proposed ADR rejects nothing yet', () => {
  const [d] = parsePage(pages.find((p) => p.id === '1004'));
  assert.equal(d.status, 'undecided');
  assert.deepEqual(d.rejected, []);
  assert.ok(d.options.includes('flutter'));
});

test('inline decision macros become lightweight decisions with state', () => {
  const ds = parsePage(pages.find((p) => p.id === '2001'));
  assert.equal(ds.length, 3);
  assert.deepEqual(ds.map((d) => d.status), ['decided', 'decided', 'undecided']);
  assert.deepEqual(ds[1].rejected, ['client-side dedupe']);
});

test('markdown ADR text (storage fallback) is parsed too', () => {
  const [d] = parsePage({ id: 7, title: 'ADR-7: Cache layer', body: '## Status\nAccepted\n## Considered options\n- Redis\n- Memcached\n## Decision\nWe will use Redis for session and rate-limit caches.' });
  assert.equal(d.status, 'decided');
  assert.deepEqual(d.chosen, ['redis']);
  assert.deepEqual(d.rejected, ['memcached']);
});

test('extractChoice understands common phrasings', () => {
  assert.deepEqual(extractChoice('We will use Terraform instead of Pulumi.'), { chosen: ['terraform'], rejected: ['pulumi'] });
  assert.deepEqual(extractChoice("We won't use Jenkins or CircleCI any more").rejected, ['jenkins', 'circleci']);
  assert.deepEqual(extractChoice('Chosen option: "GitHub Actions", because it is already in use').chosen, ['github actions']);
});

test('mentions uses aliases and word boundaries', () => {
  assert.ok(mentions('Spin up a k8s cluster', 'kubernetes'));
  assert.ok(mentions('use Mongo for now', 'mongodb'));
  assert.ok(!mentions('mongoose-like api', 'mongodb'));
  assert.ok(mentions('react-native screens', 'react native'));
});

test('normaliseStatus maps common vocabularies', () => {
  assert.equal(normaliseStatus('APPROVED'), 'decided');
  assert.equal(normaliseStatus('In progress'), 'undecided');
  assert.equal(normaliseStatus('Deprecated'), 'superseded');
  assert.equal(normaliseStatus('???'), null);
});
