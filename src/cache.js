// Last-result cache for the UI: lets the project page and issue panel paint the previous scan
// immediately while a fresh scan runs. Pure helpers; the KVS store is injected (tests can pass a Map shim).
//
// Results are cached PER USER, because every Jira/Confluence/Teamwork Graph read runs asUser and is
// permission-filtered: one user's scan must never be shown to another. Nothing here changes what the
// engine computes; it only stores and replays its serialised output.
//
// accountId is officially optional on the Forge resolver context. If it is missing, we still key the
// cache by site (cloudId / installContext) or, last, by the app, so a missing id is not a silent no-op.
// That fallback may be shared across users on the same site; prefer accountId whenever it is present.

export const CACHE_VERSION = 1;
export const CHUNK_CHARS = 180_000; // KVS caps a value at 240 KiB raw; stay well under it
export const MAX_CHUNKS = 20;
export const TTL = { value: 7, unit: 'DAYS' };

const safe = (s) => String(s ?? '').replace(/[^a-zA-Z0-9:._-]/g, '_');

/** Stable cache subject: the calling user, or the site/app when accountId is absent. */
export function cacheSubject({ accountId, cloudId, installContext } = {}) {
  if (accountId) return String(accountId);
  const fromInstall = String(installContext || '').match(/site\/([0-9a-f-]{36})/i);
  const site = cloudId || (fromInstall && fromInstall[1]);
  if (site) return `site:${site}`;
  if (installContext) return `install:${installContext}`;
  return 'app';
}

export function cacheKey({ accountId, projectKey, spaceKey, cloudId, installContext } = {}) {
  if (!projectKey) return null;
  return `pcache:v${CACHE_VERSION}:${safe(cacheSubject({ accountId, cloudId, installContext }))}:${safe(projectKey)}:${safe(spaceKey || '_site')}`;
}

export function splitChunks(text, size = CHUNK_CHARS) {
  const out = [];
  for (let i = 0; i < text.length; i += size) out.push(text.slice(i, i + size));
  return out.length ? out : [''];
}

/** Store a serialised analysis. Chunks are written first under a fresh version id, the pointer last,
 *  so a reader never sees a half-written result. Old chunks expire through the TTL. */
export async function saveAnalysis(store, ids, serialised, now = Date.now()) {
  const key = cacheKey(ids);
  if (!key) return false;
  const text = JSON.stringify(serialised);
  const parts = splitChunks(text);
  if (parts.length > MAX_CHUNKS) return false;
  const ver = now.toString(36);
  await Promise.all(parts.map((p, i) => store.set(`${key}:${ver}:${i}`, p, { ttl: TTL })));
  await store.set(key, { ver, n: parts.length, savedAt: new Date(now).toISOString() }, { ttl: TTL });
  return true;
}

/** Read the last stored analysis, or null. Never throws: a cache miss must not break the UI. */
export async function loadAnalysis(store, ids) {
  try {
    const key = cacheKey(ids);
    if (!key) return null;
    const meta = await store.get(key);
    if (!meta?.ver || !meta.n) return null;
    const parts = await Promise.all(Array.from({ length: meta.n }, (_, i) => store.get(`${key}:${meta.ver}:${i}`)));
    if (parts.some((p) => typeof p !== 'string')) return null;
    return { analysis: JSON.parse(parts.join('')), savedAt: meta.savedAt };
  } catch {
    return null;
  }
}
