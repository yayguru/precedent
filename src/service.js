// Glue between the data loader and the engine. No Forge imports: unit-testable with a fake client.
import { loadWorkspace, addComment } from './atlassian.js';
import { runPrecedent, serialise, findPrecedent, checkWorkItem, healthSummary, draftDecisionRecord, precedentCommentAdf } from './core/index.js';

export const PROJECT_KEY_RE = /^[A-Z][A-Z0-9_]{1,9}$/;
export const ISSUE_KEY_RE = /^[A-Z][A-Z0-9_]{1,9}-\d{1,7}$/;

export function projectFromIssueKey(key) {
  return String(key || '').split('-')[0];
}

export function resolveProjectKey(payload = {}) {
  const ctx = payload.context || {};
  const candidates = [payload.projectKey, ctx.jira?.projectKey, ctx.projectKey, payload.issueKey && projectFromIssueKey(payload.issueKey), ctx.jira?.issueKey && projectFromIssueKey(ctx.jira.issueKey)];
  const key = candidates.map((k) => String(k || '').trim().toUpperCase()).find((k) => PROJECT_KEY_RE.test(k));
  if (!key) throw new UserError('Tell me which Jira project to check (for example "NWP").');
  return key;
}

export function resolveIssueKey(payload = {}) {
  const ctx = payload.context || {};
  const key = [payload.issueKey, ctx.jira?.issueKey, ctx.issueKey].map((k) => String(k || '').trim().toUpperCase()).find((k) => ISSUE_KEY_RE.test(k));
  if (!key) throw new UserError('Tell me which work item to check (for example "NWP-101").');
  return key;
}

export class UserError extends Error {}

export async function analyseProject(client, { projectKey, spaceKey, cloudId, siteUrl, now } = {}) {
  const { issues, pages } = await loadWorkspace(client, { projectKey, spaceKey, cloudId, siteUrl });
  return runPrecedent({ pages, issues, now });
}

// ---- operations shared by UI resolvers, Rovo actions and the MCP tools -------------------

export async function opDecisionHealth(client, args) {
  const analysis = await analyseProject(client, args);
  return { text: healthSummary(analysis), data: { health: analysis.health, findings: analysis.findings.slice(0, 15) } };
}

export async function opFindPrecedent(client, args) {
  const analysis = await analyseProject(client, args);
  const results = findPrecedent(analysis, args.query || '', args.limit || 5);
  const text = results.length
    ? results.map((r) => `- ${r.title} [${r.status}]${r.chosen?.length ? ` chose: ${r.chosen.join(', ')}` : ''}${r.rejected?.length ? `; ruled out: ${r.rejected.join(', ')}` : ''}${r.url ? ` url: ${r.url}` : ''}`).join('\n')
    : `No recorded decision matches "${args.query}". This may be undecided territory — offer to draft a decision record.`;
  return { text, data: { results } };
}

export async function opCheckWorkItem(client, args) {
  const analysis = await analyseProject(client, args);
  const r = checkWorkItem(analysis, args.issueKey);
  if (!r.found) return { text: `${args.issueKey} was not found among recent work in ${args.projectKey}.`, data: r };
  const urlById = new Map(analysis.decisions.map((d) => [d.id, d.source?.url || null]));
  const lines = [`${r.key}: verdict ${r.verdict}.`];
  for (const f of r.findings) {
    const url = f.decisionId ? urlById.get(f.decisionId) : null;
    lines.push(`- [${f.severity}] ${f.title}. ${f.detail}${f.quote ? ` Evidence: "${f.quote.slice(0, 140)}"` : ''}${url ? ` url: ${url}` : ''}`);
  }
  for (const d of r.decisions.slice(0, 4)) lines.push(`- related: ${d.title} [${d.status}] (${d.how})${d.url ? ` url: ${d.url}` : ''}`);
  return { text: lines.join('\n'), data: r };
}

export async function opDraftDecisionRecord(client, args) {
  const analysis = await analyseProject(client, args);
  const md = draftDecisionRecord(analysis, args.topic || 'Untitled decision', { context: args.context || '' });
  return { text: md, data: { markdown: md } };
}

export async function opPostPrecedentComment(client, args) {
  const analysis = await analyseProject(client, args);
  const adf = precedentCommentAdf(analysis, args.issueKey);
  const res = await addComment(client, args.issueKey, adf);
  return { text: `Posted a precedent comment on ${args.issueKey}.`, data: { commentId: res.id || null } };
}

export { serialise };
