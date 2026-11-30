import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adfToText, adfLinks, toBlocks, tokenize, issueKeysIn, pageIdsIn, optionPhrase } from '../src/core/text.js';

test('adfToText flattens nested ADF with line breaks per block', () => {
  const doc = { type: 'doc', content: [{ type: 'heading', content: [{ type: 'text', text: 'Decision' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'Use ' }, { type: 'mention', attrs: { text: '@Priya' } }] }] };
  assert.equal(adfToText(doc), 'Decision\nUse @Priya\n');
  assert.equal(adfToText(null), '');
  assert.equal(adfToText('plain'), 'plain');
});

test('adfLinks collects link marks and smart cards', () => {
  const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'https://a/pages/123' } }] }, { type: 'inlineCard', attrs: { url: 'https://b' } }] }] };
  assert.deepEqual(adfLinks(doc), ['https://a/pages/123', 'https://b']);
});

test('toBlocks reads markdown-ish text including decision checkboxes', () => {
  const b = toBlocks('# ADR-9: Cache\nStatus: Accepted\n- Redis\n[x] Use Redis\n[ ] TTL policy?');
  assert.deepEqual(b.map((x) => x.kind), ['heading', 'para', 'item', 'decision', 'decision']);
  assert.equal(b[3].state, 'DECIDED');
  assert.equal(b[4].state, 'UNDECIDED');
});

test('toBlocks reads ADF decision items and list items', () => {
  const doc = { type: 'doc', content: [{ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Kafka' }] }] }] }, { type: 'decisionList', content: [{ type: 'decisionItem', attrs: { state: 'UNDECIDED', localId: 'q' }, content: [{ type: 'text', text: 'Pick a bus' }] }] }] };
  assert.deepEqual(toBlocks(doc), [{ kind: 'item', text: 'Kafka' }, { kind: 'decision', state: 'UNDECIDED', localId: 'q', text: 'Pick a bus' }]);
});

test('tokenize drops stop words, numbers and urls, and stems', () => {
  assert.deepEqual(tokenize('We will be caching the payouts at https://x.y 2026'), ['cach', 'payout']);
});

test('issue keys and page ids are extracted', () => {
  assert.deepEqual(issueKeysIn('see NWP-12 and ABC-3, not abc-4'), ['NWP-12', 'ABC-3']);
  assert.deepEqual(pageIdsIn('https://x/wiki/spaces/E/pages/1001/T and ?pageId=2002'), ['1001', '2002']);
});

test('optionPhrase normalises option labels', () => {
  assert.equal(optionPhrase('PostgreSQL (managed RDS)'), 'postgresql');
  assert.equal(optionPhrase('Option 2: Kafka – replayable'), 'kafka');
  assert.equal(optionPhrase('Use LaunchDarkly'), 'launchdarkly');
});
