import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cacheKey, saveAnalysis, loadAnalysis, CACHE_VERSION } from '../src/cache.js';

function memStore() {
  const m = new Map();
  return {
    set: async (k, v) => m.set(k, v),
    get: async (k) => (m.has(k) ? m.get(k) : undefined),
    _map: m,
  };
}

test('cacheKey is null without a project, and includes the user when accountId is present', () => {
  assert.equal(cacheKey({ accountId: 'acc-1', spaceKey: 'DEC' }), null);
  assert.equal(
    cacheKey({ accountId: 'acc-1', projectKey: 'NWP', spaceKey: 'DEC' }),
    `pcache:v${CACHE_VERSION}:acc-1:NWP:DEC`,
  );
});

test('cacheKey is null without accountId, even if a site or project is present', () => {
  const cloudId = '11111111-1111-4111-8111-111111111111';
  assert.equal(cacheKey({ projectKey: 'NWP' }), null);
  assert.equal(cacheKey({ projectKey: 'NWP', cloudId }), null);
  assert.equal(cacheKey({ projectKey: 'NWP', installContext: `ari:cloud:jira::site/${cloudId}` }), null);
  assert.equal(cacheKey({}), null);
});

test('save and load require a per-user key; missing accountId does not touch the store', async () => {
  const store = memStore();
  const analysis = { health: { score: 46 }, issues: [{ key: 'NWP-2' }] };
  const noUser = { projectKey: 'NWP', cloudId: 'abc' };
  const userIds = { accountId: 'acc-1', projectKey: 'NWP' };
  const other = { accountId: 'acc-2', projectKey: 'NWP' };
  const warns = [];
  const orig = console.warn;
  console.warn = (...a) => warns.push(a.join(' '));
  try {
    assert.equal(await saveAnalysis(store, noUser, analysis), false);
    assert.equal(store._map.size, 0);
    assert.equal(await loadAnalysis(store, noUser), null);
    assert.equal(store._map.size, 0);
    assert.equal(await saveAnalysis(store, { spaceKey: 'DEC' }, analysis), false);
    assert.equal(store._map.size, 0);
  } finally {
    console.warn = orig;
  }
  assert.equal(warns.filter((w) => w === '[precedent] no accountId; cache disabled for this call').length, 3);

  assert.equal(await saveAnalysis(store, userIds, analysis, Date.parse('2026-11-30T12:00:00Z')), true);
  const hit = await loadAnalysis(store, userIds);
  assert.deepEqual(hit.analysis, analysis);
  assert.equal(hit.savedAt, '2026-11-30T12:00:00.000Z');
  assert.equal(await loadAnalysis(store, other), null);
  assert.ok([...store._map.keys()].every((k) => k.includes('acc-1')));
});
