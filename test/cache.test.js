import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cacheKey, cacheSubject, saveAnalysis, loadAnalysis, CACHE_VERSION } from '../src/cache.js';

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
  assert.equal(cacheSubject({ accountId: 'acc-1', cloudId: 'cloud' }), 'acc-1');
});

test('cacheKey falls back to site or app when accountId is missing, so caching is not a no-op', () => {
  const cloudId = '11111111-1111-4111-8111-111111111111';
  assert.equal(cacheSubject({ cloudId }), `site:${cloudId}`);
  assert.equal(
    cacheKey({ projectKey: 'NWP', cloudId }),
    `pcache:v${CACHE_VERSION}:site:${cloudId}:NWP:_site`,
  );
  assert.equal(
    cacheKey({ projectKey: 'NWP', installContext: `ari:cloud:jira::site/${cloudId}` }),
    `pcache:v${CACHE_VERSION}:site:${cloudId}:NWP:_site`,
  );
  assert.equal(cacheKey({ projectKey: 'NWP' }), `pcache:v${CACHE_VERSION}:app:NWP:_site`);
  assert.notEqual(
    cacheKey({ accountId: 'acc-1', projectKey: 'NWP', cloudId }),
    cacheKey({ projectKey: 'NWP', cloudId }),
  );
});

test('save and load work with a site fallback, and stay isolated from a per-user key', async () => {
  const store = memStore();
  const analysis = { health: { score: 46 }, issues: [{ key: 'NWP-2' }] };
  const siteIds = { projectKey: 'NWP', cloudId: 'abc' };
  const userIds = { accountId: 'acc-1', projectKey: 'NWP', cloudId: 'abc' };
  assert.equal(await saveAnalysis(store, siteIds, analysis, Date.parse('2026-11-30T12:00:00Z')), true);
  const hit = await loadAnalysis(store, siteIds);
  assert.deepEqual(hit.analysis, analysis);
  assert.equal(hit.savedAt, '2026-11-30T12:00:00.000Z');
  assert.equal(await loadAnalysis(store, userIds), null);
  assert.equal(await saveAnalysis(store, { spaceKey: 'DEC' }, analysis), false);
});
