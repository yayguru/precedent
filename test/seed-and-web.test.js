import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { plan } from '../scripts/seed-site.mjs';

test('seed plan creates every page and issue with valid shapes, offline', () => {
  const steps = plan({ projectKey: 'NWP', spaceKey: 'ENG' });
  assert.equal(steps.filter((s) => s.kind === 'page').length, 7);
  assert.equal(steps.filter((s) => s.kind === 'issue').length, 12);
  const p = steps[0];
  assert.equal(p.body.space.key, 'ENG');
  assert.doesNotThrow(() => JSON.parse(p.body.body.atlas_doc_format.value));
  const epic = steps.find((s) => s.ref === 'NWP-109');
  assert.equal(epic.body.fields.issuetype.name, 'Epic');
  assert.equal(steps.find((s) => s.ref === 'NWP-102').remotePage, '1001');
});

test('the web demo ships the exact engine the Forge app runs', () => {
  for (const f of readdirSync('src/core')) assert.equal(readFileSync(`docs/core/${f}`, 'utf8'), readFileSync(`src/core/${f}`, 'utf8'), `docs/core/${f} is stale: run npm run build:web`);
  assert.equal(readFileSync('docs/data/northwind.js', 'utf8'), readFileSync('fixtures/northwind.js', 'utf8'));
});
