// Forge entry points: UI resolver + Rovo actions (also exposed as MCP tools via rovo:mcp).
import Resolver from '@forge/resolver';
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

function cloudIdFrom(context = {}) {
  if (context.cloudId) return context.cloudId;
  const m = String(context.installContext || '').match(/site\/([0-9a-f-]{36})/i);
  return m ? m[1] : null;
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

// ---------- UI resolvers ---------------------------------------------------------------
const resolver = new Resolver();

resolver.define('getProjectAnalysis', async ({ payload, context }) => {
  const projectKey = resolveProjectKey({ projectKey: payload?.projectKey || context?.extension?.project?.key });
  const spaceKey = await spaceKeyFor(projectKey);
  const analysis = await analyseProject(forgeClient(), { projectKey, spaceKey, cloudId: cloudIdFrom(context), siteUrl: context?.siteUrl || '' });
  return { projectKey, spaceKey, ...serialise(analysis) };
});

resolver.define('getIssueCheck', async ({ payload, context }) => {
  const issueKey = resolveIssueKey({ issueKey: payload?.issueKey || context?.extension?.issue?.key });
  const projectKey = resolveProjectKey({ issueKey });
  const spaceKey = await spaceKeyFor(projectKey);
  const analysis = await analyseProject(forgeClient(), { projectKey, spaceKey, cloudId: cloudIdFrom(context), siteUrl: context?.siteUrl || '' });
  return { ...checkWorkItem(analysis, issueKey), health: analysis.health, commentPreview: precedentCommentAdf(analysis, issueKey) };
});

resolver.define('postComment', async ({ payload, context }) => {
  const issueKey = resolveIssueKey({ issueKey: payload?.issueKey || context?.extension?.issue?.key });
  const projectKey = resolveProjectKey({ issueKey });
  const r = await opPostPrecedentComment(forgeClient(), { projectKey, issueKey, spaceKey: await spaceKeyFor(projectKey), cloudId: cloudIdFrom(context) });
  return r.data;
});

resolver.define('getSettings', async ({ payload, context }) => {
  const projectKey = resolveProjectKey({ projectKey: payload?.projectKey || context?.extension?.project?.key });
  return { projectKey, spaceKey: await spaceKeyFor(projectKey) };
});

resolver.define('setSpaceKey', async ({ payload, context }) => {
  const projectKey = resolveProjectKey({ projectKey: payload?.projectKey || context?.extension?.project?.key });
  const spaceKey = String(payload?.spaceKey || '').trim().toUpperCase();
  if (spaceKey && !/^[A-Z0-9~][A-Z0-9_~]{0,254}$/i.test(spaceKey)) throw new UserError('Invalid Confluence space key');
  if (spaceKey) await kvs.set(`space:${projectKey}`, spaceKey);
  else await kvs.delete(`space:${projectKey}`);
  return { projectKey, spaceKey: spaceKey || null };
});

export const handler = resolver.getDefinitions();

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
