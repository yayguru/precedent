// Human-facing output: Jira comment (ADF), decision-record draft (markdown), text summary for agents.
import { checkWorkItem, findPrecedent } from './analyze.js';

const p = (...content) => ({ type: 'paragraph', content });
const t = (text, marks) => (marks ? { type: 'text', text, marks } : { type: 'text', text });
const strong = (text) => t(text, [{ type: 'strong' }]);
const link = (text, href) => (href ? t(text, [{ type: 'link', attrs: { href } }]) : t(text));

/** ADF document for a Jira comment that cites precedent for one work item. */
export function precedentCommentAdf(analysis, key) {
  const r = checkWorkItem(analysis, key);
  const content = [p(strong('Precedent check'), t(` — verdict: ${r.verdict}`))];
  if (r.findings.length) {
    content.push({
      type: 'bulletList',
      content: r.findings.map((f) => ({ type: 'listItem', content: [p(strong(`[${f.severity}] `), t(f.title)), p(t(f.detail))] })),
    });
  }
  if (r.decisions.length) {
    content.push(p(strong('Relevant decisions')));
    content.push({
      type: 'bulletList',
      content: r.decisions.slice(0, 5).map((d) => ({
        type: 'listItem',
        content: [p(link(d.title, d.url), t(` (${d.status}${d.chosen?.length ? `; chose ${d.chosen.join(', ')}` : ''}${d.rejected?.length ? `; ruled out ${d.rejected.join(', ')}` : ''})`))],
      })),
    });
  } else {
    content.push(p(t('No decision record covers this work yet. Consider drafting one.')));
  }
  content.push(p(t('Posted by Precedent. Reply here if the decision should change, and write a superseding record.', [{ type: 'em' }])));
  return { type: 'doc', version: 1, content };
}

/** Markdown decision-record draft prefilled from related work and older decisions. */
export function draftDecisionRecord(analysis, topic, { context = '' } = {}) {
  const related = findPrecedent(analysis, topic, 3);
  const issues = analysis.issues.filter((i) => analysis.index && relatedIssue(analysis, i.key, related)).slice(0, 6);
  const lines = [
    `# Decision: ${topic}`,
    '',
    'Status: Proposed',
    'Owner: <name>',
    `Date: ${analysis.generatedAt.slice(0, 10)}`,
    '',
    '## Context',
    context || `Why this needs deciding now. Related work: ${issues.map((i) => i.key).join(', ') || 'none found yet'}.`,
    '',
  ];
  if (related.length) {
    lines.push('## Prior precedent');
    for (const d of related) lines.push(`- ${d.title} (${d.status})${d.chosen?.length ? `: chose ${d.chosen.join(', ')}` : ''}${d.rejected?.length ? `; ruled out ${d.rejected.join(', ')}` : ''}`);
    lines.push('');
  }
  lines.push('## Considered options', '- Option 1: <name>', '- Option 2: <name>', '', '## Decision', 'We will use <option> because <reason>.', '', '## Consequences', '- <what changes, what we accept>');
  if (related.some((d) => d.status === 'decided')) lines.push('', `Supersedes: ${related.find((d) => d.status === 'decided').title} (only if this changes it)`);
  return lines.join('\n');
}

function relatedIssue(analysis, key, related) {
  const ids = new Set(related.map((d) => d.id));
  return analysis.links.some((l) => l.issueKey === key && ids.has(l.decisionId));
}

/** Compact plain-text summary used as the agent/MCP tool result. */
export function healthSummary(analysis, { top = 6 } = {}) {
  const h = analysis.health;
  const lines = [
    `Decision health ${h.score}/100 (grade ${h.grade}). ${h.activeIssues} active work items, ${h.decisionCoverage}% anchored to a decision.`,
    `Decisions: ${Object.entries(h.decisionsByStatus).map(([k, v]) => `${v} ${k}`).join(', ') || 'none found'}.`,
    `Findings: ${Object.entries(h.findingsBySeverity).map(([k, v]) => `${v} ${k}`).join(', ') || 'none'}.`,
  ];
  for (const f of analysis.findings.slice(0, top)) lines.push(`- [${f.severity}] ${f.title}${f.quote ? ` — "${f.quote.slice(0, 120)}"` : ''}`);
  return lines.join('\n');
}
