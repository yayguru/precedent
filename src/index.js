// Forge entry points: UI resolver + Rovo actions (also exposed as MCP tools via rovo:mcp).
import { makeResolver } from '@forge/resolver';
import api, { assumeTrustedRoute } from '@forge/api';
import { kvs } from '@forge/kvs';
import {
  analyseProject,
  serialise,
  resolveProjectKey,
  resolveIssueKey,
  UserError,
  opDecisionHealth,
  opFindPrecedent,
  opCheckWorkItem,
  opDraftDecisionRecord,
  opPostPrecedentComment,
} from './service.js';
import { checkWorkItem, precedentCommentAdf } from './core/index.js';
import { decisionCql } from './atlassian.js';
import { saveAnalysis, loadAnalysis } from './cache.js';
import { previewIssueCheck } from './fast.js';

function cloudIdFrom(context = {}) {
  if (context.cloudId) return context.cloudId;
  const m = String(context.installContext || '').match(/site\/([0-9a-f-]{36})/i);
  return m ? m[1] : null;
}

/** Ids for the last-scan cache. accountId is preferred; cloudId/installContext keep it working if it is missing. */
function cacheIds(context, projectKey, spaceKey) {
  return { accountId: context?.accountId, cloudId: cloudIdFrom(context), installContext: context?.installContext, projectKey, spaceKey };
}

/** Client bound to the calling user (falls back to the app for background calls). */
export function forgeClient(asUser = true) {
  const who = () => (asUser ? api.asUser() : api.asApp());
  return {
    jira: (path, opts) => who().requestJira(assumeTrustedRoute(path), opts),
    confluence: (path, opts) => who().requestConfluence(assumeTrustedRoute(path), opts),
    // Teamwork Graph results are permission-filtered per user, so this always runs as the user.
    graph: async (query, variables) => {
      const res = await api.asUser().requestTeamworkGraph(query, variables);
      return res.json();
    },
    log: (...a) => console.warn('[precedent]', ...a),
  };
}

async function spaceKeyFor(projectKey) {
  try {
    return (await kvs.get(`space:${projectKey}`)) || null;
  } catch {
    return null;
  }
}

// Cache writes are best-effort: a storage hiccup must never fail the scan the user is waiting for.
async function remember(ids, serialised) {
  try {
    const ok = await saveAnalysis(kvs, ids, serialised);
    if (ok && !ids.accountId) console.warn('[precedent] cache keyed without accountId');
  } catch (e) {
    console.warn('[precedent] cache write skipped', e?.message || e);
  }
}

// ---------- UI resolvers ---------------------------------------------------------------
// Named makeResolver export: Forge webpack wraps @forge/resolver as a CJS namespace
// { default, makeResolver } and a default import used as a constructor throws
// "out_namespaceObject is not a constructor" at module load, taking Rovo actions down too.
export const handler = makeResolver({
  getProjectAnalysis: async ({ payload, context }) => {
    const projectKey = resolveProjectKey({ projectKey: payload?.projectKey || context?.extension?.project?.key });
    const spaceKey = await spaceKeyFor(projectKey);
    const analysis = await analyseProject(forgeClient(), { projectKey, spaceKey, cloudId: cloudIdFrom(context), siteUrl: context?.siteUrl || '' });
    const out = serialise(analysis);
    await remember(cacheIds(context, projectKey, spaceKey), out);
    return { projectKey, spaceKey, ...out };
  },

  // Fast paths for progressive rendering. Both only replay or re-run existing engine functions.
  getCachedProject: async ({ payload, context }) => {
    const projectKey = resolveProjectKey({ projectKey: payload?.projectKey || context?.extension?.project?.key });
    const spaceKey = await spaceKeyFor(projectKey);
    const hit = await loadAnalysis(kvs, cacheIds(context, projectKey, spaceKey));
    return hit ? { projectKey, spaceKey, ...hit.analysis, cachedAt: hit.savedAt } : null;
  },

  getCachedIssueCheck: async ({ payload, context }) => {
    const issueKey = resolveIssueKey({ issueKey: payload?.issueKey || context?.extension?.issue?.key });
    const projectKey = resolveProjectKey({ issueKey });
    const spaceKey = await spaceKeyFor(projectKey);
    const hit = await loadAnalysis(kvs, cacheIds(context, projectKey, spaceKey));
    if (!hit || !hit.analysis.issues?.some((i) => i.key === issueKey)) return null;
    return { ...checkWorkItem(hit.analysis, issueKey), health: hit.analysis.health, projectKey, cachedAt: hit.savedAt };
  },

  getIssuePreview: async ({ payload, context }) => {
    const issueKey = resolveIssueKey({ issueKey: payload?.issueKey || context?.extension?.issue?.key });
    const projectKey = resolveProjectKey({ issueKey });
    const spaceKey = await spaceKeyFor(projectKey);
    return { ...(await previewIssueCheck(forgeClient(), { issueKey, spaceKey, cloudId: cloudIdFrom(context), siteUrl: context?.siteUrl || '' })), projectKey };
  },

  getIssueCheck: async ({ payload, context }) => {
    const issueKey = resolveIssueKey({ issueKey: payload?.issueKey || context?.extension?.issue?.key });
    const projectKey = resolveProjectKey({ issueKey });
    const spaceKey = await spaceKeyFor(projectKey);
    const analysis = await analyseProject(forgeClient(), { projectKey, spaceKey, cloudId: cloudIdFrom(context), siteUrl: context?.siteUrl || '' });
    await remember(cacheIds(context, projectKey, spaceKey), serialise(analysis));
    return { ...checkWorkItem(analysis, issueKey), health: analysis.health, projectKey, commentPreview: precedentCommentAdf(analysis, issueKey) };
  },

  postComment: async ({ payload, context }) => {
    const issueKey = resolveIssueKey({ issueKey: payload?.issueKey || context?.extension?.issue?.key });
    const projectKey = resolveProjectKey({ issueKey });
    const r = await opPostPrecedentComment(forgeClient(), { projectKey, issueKey, spaceKey: await spaceKeyFor(projectKey), cloudId: cloudIdFrom(context) });
    return r.data;
  },

  getSettings: async ({ payload, context }) => {
    const projectKey = resolveProjectKey({ projectKey: payload?.projectKey || context?.extension?.project?.key });
    return { projectKey, spaceKey: await spaceKeyFor(projectKey) };
  },

  // Settings validation: does this space exist for the current user, and how many decision pages would a
  // scan find there? Read-only, uses the existing search:confluence scope and the scan's own CQL.
  checkSpace: async ({ payload }) => {
    const spaceKey = String(payload?.spaceKey || '').trim().toUpperCase();
    if (!spaceKey) return { spaceKey: null, exists: true, decisionPages: null };
    if (!/^[A-Z0-9~][A-Z0-9_~]{0,254}$/i.test(spaceKey)) return { spaceKey, exists: false, invalid: true, decisionPages: 0 };
    const count = async (cql) => {
      const q = new URLSearchParams({ cql, limit: '1' });
      const res = await forgeClient().confluence(`/wiki/rest/api/content/search?${q}`, { headers: { Accept: 'application/json' } });
      // CQL answers 400 for a space key that does not exist (or that this user cannot see).
      if (res.status === 400) return 0;
      if (!res.ok) return null;
      const body = await res.json();
      return typeof body.totalSize === 'number' ? body.totalSize : (body.results || []).length;
    };
    try {
      const safeKey = spaceKey.replace(/"/g, '');
      const [any, decisions] = await Promise.all([count(`space = "${safeKey}"`), count(decisionCql(safeKey))]);
      // null = could not tell (Confluence unavailable, rate limit): the UI then lets the save through.
      return { spaceKey, exists: any === null ? null : any > 0, decisionPages: decisions };
    } catch (e) {
      return { spaceKey, exists: null, decisionPages: null, error: e.message || String(e) };
    }
  },

  setSpaceKey: async ({ payload, context }) => {
    const projectKey = resolveProjectKey({ projectKey: payload?.projectKey || context?.extension?.project?.key });
    const spaceKey = String(payload?.spaceKey || '').trim().toUpperCase();
    if (spaceKey && !/^[A-Z0-9~][A-Z0-9_~]{0,254}$/i.test(spaceKey)) throw new UserError('Invalid Confluence space key');
    if (spaceKey) await kvs.set(`space:${projectKey}`, spaceKey);
    else await kvs.delete(`space:${projectKey}`);
    return { projectKey, spaceKey: spaceKey || null };
  },
});

// ---------- Rovo actions / MCP tools -----------------------------------------------------
async function runAction(op, payload, context, needsIssue = false) {
  try {
    const args = { ...payload };
    if (needsIssue) args.issueKey = resolveIssueKey(payload);
    args.projectKey = resolveProjectKey({ ...payload, issueKey: args.issueKey || payload.issueKey });
    args.spaceKey = payload.spaceKey || (await spaceKeyFor(args.projectKey));
    args.cloudId = cloudIdFrom(context);
    const r = await op(forgeClient(), args);
    return r.text;
  } catch (e) {
    if (e instanceof UserError) return e.message;
    console.error('[precedent] action failed', e);
    return `Precedent could not complete this: ${e.message}`;
  }
}

export const decisionHealth = (payload, context) => runAction(opDecisionHealth, payload, context);
export const findPrecedentAction = (payload, context) => runAction(opFindPrecedent, payload, context);
export const checkWorkItemAction = (payload, context) => runAction(opCheckWorkItem, payload, context, true);
export const draftDecisionRecordAction = (payload, context) => runAction(opDraftDecisionRecord, payload, context);
export const postPrecedentCommentAction = (payload, context) => runAction(opPostPrecedentComment, payload, context, true);
