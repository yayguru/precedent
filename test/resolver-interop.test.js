import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { makeResolver } from '@forge/resolver';

const require = createRequire(import.meta.url);
const src = readFileSync(new URL('../src/index.js', import.meta.url), 'utf8');

test('Forge webpack treats @forge/resolver as a CJS namespace, so default-import + new throws', () => {
  // This is the exact shape webpack 5 (Forge bundler) produces via __webpack_require__.cjs:
  // the module exports object is { __esModule, default: Resolver, makeResolver }.
  const ns = require('@forge/resolver');
  assert.equal(typeof ns.default, 'function');
  assert.equal(typeof ns.makeResolver, 'function');
  assert.throws(() => new ns(), TypeError);
  assert.ok(new ns.default());
});

test('the app entry uses the named makeResolver export, not a default-import constructor', () => {
  const code = src.replace(/\/\/.*$/gm, '');
  assert.match(code, /import\s*\{\s*makeResolver\s*\}\s*from\s*'@forge\/resolver'/);
  assert.doesNotMatch(code, /import\s+Resolver\s+from\s+'@forge\/resolver'/);
  assert.doesNotMatch(code, /new\s+Resolver\s*\(/);
  assert.match(code, /export const handler = makeResolver\(/);
});

test('makeResolver returns a callable handler for each defined key', async () => {
  const handler = makeResolver({
    ping: ({ payload }) => ({ ok: true, n: payload.n }),
  });
  assert.equal(typeof handler, 'function');
  const result = await handler({ call: { functionKey: 'ping', payload: { n: 7 } }, context: {} });
  assert.deepEqual(result, { ok: true, n: 7 });
});
