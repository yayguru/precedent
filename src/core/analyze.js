// Precedent analysis engine: link work items to decisions and flag drift.
// Deterministic and explainable: every finding carries the quote that triggered it.
import { TfIdf } from './search.js';
import { mentions, phraseRegex } from './decisions.js';
import { issueKeysIn } from './text.js';

export const SEVERITY_WEIGHT = { high: 12, medium: 6, low: 2 };
export const TOPICAL_MIN = 0.22; // cosine needed to treat a decision as "about" this work item
export const TOPICAL_WEAK = 0.08; // enough topical overlap to trust a rejected-option hit
export const ORPHAN_DAYS = 14;
export const RELITIGATE_DAYS = 30;

const NEGATION_BEFORE = /(?:\bnot|\bno|\bwithout|\bremov(?:e|ing)|\bdrop(?:ping)?|\breplac(?:e|ing)|\bdeprecat(?:e|ing)|\bsunset(?:ting)?|\bdecommission(?:ing)?|\brip(?:ping)? out|\bkill(?:ing)?|\binstead of|\brather than|\bover|\b(?:migrat(?:e|ing)|mov(?:e|ing)|switch(?:ing)?|port(?:ing)?)\s+(?:off|away from|from)|\baway from|\boff|\bvs\.?|\bversus)\s+(?:the\s+|our\s+|old\s+|legacy\s+)*$/i;
const RELITIGATE_CUE = /\b(why (?:don't|do not|not|aren't|can't) we|should(?:n't)? we|what about|how about|could we|can we|switch(?:ing)? (?:back )?to|go back to|reconsider|revisit|re-?open|let'?s (?:just )?(?:use|try|go with)|i propose|propose (?:we|using)|maybe we|we could just)\b/i;

function daysBetween(a, b) {
  const t1 = Date.parse(a);
  const t2 = Date.parse(b);
  if (Number.isNaN(t1) || Number.isNaN(t2)) return null;
  return Math.abs(t2 - t1) / 86400000;
}

/** Find a non-negated mention of `phrase` in `text`; returns the quote or null. */
export function affirmativeMention(text, phrase) {
  const s = String(text || '');
  const re = new RegExp(phraseRegex(phrase).source, 'gi');
  let m;
  while ((m = re.exec(s))) {
    const start = m.index + m[1].length;
    const before = s.slice(Math.max(0, start - 40), start);
    if (NEGATION_BEFORE.test(before)) continue;
    const qStart = Math.max(0, s.lastIndexOf('\n', start) + 1, start - 80);
    let qEnd = s.indexOf('\n', start);
    if (qEnd === -1 || qEnd - start > 120) qEnd = Math.min(s.length, start + 120);
    return s.slice(qStart, qEnd).trim();
  }
  return null;
}

function issueText(issue) {
  return [issue.summary, issue.description, ...(issue.prs || []).map((p) => `PR: ${p.title}`)].filter(Boolean).join('\n');
}

function isActive(issue) {
  return issue.statusCategory !== 'done';
}

function decisionDoc(d) {
  return [d.title, d.title, d.text, d.context, (d.options || []).join(' '), (d.chosen || []).join(' ')].join('\n');
}

let seq = 0;
function finding(type, severity, title, detail, extra) {
  seq += 1;
  return { id: `${type}-${extra.issueKey || ''}-${extra.decisionId || ''}-${seq}`.replace(/--+/g, '-'), type, severity, title, detail, ...extra };
}

/**
 * analyze({ decisions, issues, now? })
 * decisions: output of parsePages(); issues: normalised work items (see README "Data model").
 */
export function analyze({ decisions = [], issues = [], now = new Date().toISOString() } = {}) {
  seq = 0;
  const byId = new Map(decisions.map((d) => [d.id, d]));
  const index = new TfIdf(decisions.map((d) => ({ id: d.id, text: decisionDoc(d) })));

  // ---- 1. links -------------------------------------------------------------------------
  const links = [];
  const topical = new Map(); // issueKey -> Map(decisionId -> score)
  for (const issue of issues) {
    const text = issueText(issue);
    const scores = new Map(index.query(text, { limit: decisions.length || 1, min: 0.01 }).map((r) => [r.id, r.score]));
    topical.set(issue.key, scores);
    const pageIds = new Set((issue.links?.pageIds || []).map(String));
    const mentionedTitles = text.toLowerCase();
    for (const d of decisions) {
      const tag = (d.title.match(/^([A-Za-z]{2,6}[-\s]?\d+)/) || [])[1];
      const explicit =
        pageIds.has(d.source.pageId) ||
        (d.issueKeys || []).includes(issue.key) ||
        (tag && new RegExp(`\\b${tag.replace(/[-\s]/, '[-\\s]?')}\\b`, 'i').test(mentionedTitles));
      const score = scores.get(d.id) || 0;
      if (explicit) links.push({ issueKey: issue.key, decisionId: d.id, how: 'explicit', strength: 1 });
      else if (score >= TOPICAL_MIN) links.push({ issueKey: issue.key, decisionId: d.id, how: 'topical', strength: +score.toFixed(3) });
    }
  }
  const linksFor = (key) => links.filter((l) => l.issueKey === key);
  const linkedIssues = (id) => links.filter((l) => l.decisionId === id);

  // ---- 2. findings ----------------------------------------------------------------------
  const findings = [];
  for (const issue of issues) {
    const text = issueText(issue);
    const scores = topical.get(issue.key);
    const myLinks = linksFor(issue.key);
    const active = isActive(issue);

    if (active) {
      // 2a. contradiction: active work names an option a decided record rejected
      for (const d of decisions) {
        if (d.status !== 'decided' || !(d.rejected || []).length) continue;
        const link = myLinks.find((l) => l.decisionId === d.id);
        const score = scores.get(d.id) || 0;
        if (!link && score < TOPICAL_WEAK) continue;
        for (const r of d.rejected) {
          const quote = affirmativeMention(text, r);
          if (!quote) continue;
          // if the chosen option is named in the same quote as the target ("X over Y" in the issue), skip
          if ((d.chosen || []).some((c) => mentions(quote, c)) && !mentions(quote, r)) continue;
          findings.push(
            finding('contradiction', 'high', `${issue.key} builds on "${r}", which ${d.title} rejected`, `The decision chose ${d.chosen?.length ? `"${d.chosen.join('", "')}"` : 'another option'} and explicitly ruled out "${r}". Either the work drifted or the decision needs a superseding record.`, {
              issueKey: issue.key,
              decisionId: d.id,
              quote,
              action: { kind: 'comment', label: 'Post precedent comment' },
            })
          );
          break;
        }
      }
      // 2b. stale basis: explicitly linked decision was superseded
      for (const l of myLinks.filter((x) => x.how === 'explicit')) {
        const d = byId.get(l.decisionId);
        if (d?.status !== 'superseded') continue;
        const repl = d.supersededById ? byId.get(d.supersededById) : null;
        findings.push(
          finding('stale-basis', 'high', `${issue.key} cites ${d.title}, which is superseded`, repl ? `Current precedent is ${repl.title}. Re-check scope against it.` : `Superseded by ${d.supersededBy || 'a newer decision'}; re-check scope.`, {
            issueKey: issue.key,
            decisionId: d.id,
            replacementId: repl?.id || null,
            action: { kind: 'comment', label: 'Point to current decision' },
          })
        );
      }
      // 2c. building before deciding
      if (issue.statusCategory === 'indeterminate') {
        for (const l of myLinks) {
          const d = byId.get(l.decisionId);
          if (d?.status !== 'undecided' || (l.how === 'topical' && l.strength < 0.3)) continue;
          findings.push(
            finding('undecided-dependency', 'medium', `${issue.key} is in progress but ${d.title.length > 60 ? 'its decision' : `"${d.title}"`} is still open`, `Work started before the decision closed${d.owner ? `; owner: ${d.owner}` : ''}. Close the decision or pause the work.`, {
              issueKey: issue.key,
              decisionId: d.id,
              action: { kind: 'decide', label: 'Ask owner to decide' },
            })
          );
        }
      }
      // 2d. unanchored architectural work
      const labels = (issue.labels || []).map((x) => x.toLowerCase());
      const needsAnchor = labels.some((x) => ['needs-decision', 'architecture', 'design-decision', 'spike', 'rfc', 'adr'].includes(x)) || /epic/i.test(issue.type || '');
      if (needsAnchor && !myLinks.some((l) => l.how === 'explicit' || l.strength >= 0.3)) {
        findings.push(
          finding('unanchored', 'low', `${issue.key} needs a decision record`, `It is ${/epic/i.test(issue.type || '') ? 'an epic' : `labelled ${labels.filter((x) => x !== '').join(', ')}`} with no linked decision. Draft one so the reasoning outlives the ticket.`, {
            issueKey: issue.key,
            decisionId: null,
            action: { kind: 'draft', label: 'Draft decision record' },
          })
        );
      }
    }

    // 2e. re-litigation in recent comments (any status)
    for (const c of issue.comments || []) {
      const age = daysBetween(c.created, now);
      if (age != null && age > RELITIGATE_DAYS) continue;
      if (!RELITIGATE_CUE.test(c.body || '')) continue;
      for (const d of decisions) {
        if (d.status !== 'decided') continue;
        const link = myLinks.find((l) => l.decisionId === d.id);
        if (!link && (scores.get(d.id) || 0) < TOPICAL_WEAK) continue;
        const hit = (d.rejected || []).find((r) => affirmativeMention(c.body, r));
        if (!hit) continue;
        findings.push(
          finding('relitigation', 'medium', `${d.title} is being re-argued on ${issue.key}`, `${c.author || 'Someone'} is proposing "${hit}" again. Link the precedent, or write a superseding decision if the context really changed.`, {
            issueKey: issue.key,
            decisionId: d.id,
            quote: String(c.body).slice(0, 200),
            action: { kind: 'comment', label: 'Reply with precedent' },
          })
        );
        break;
      }
    }
  }

  // 2f. decided but nothing implements it
  for (const d of decisions) {
    if (d.status !== 'decided' || d.kind !== 'record') continue;
    const age = d.date ? daysBetween(d.date, now) : null;
    if (age != null && age < ORPHAN_DAYS) continue;
    const strong = linkedIssues(d.id).filter((l) => l.how === 'explicit' || l.strength >= 0.3);
    if (strong.length) continue;
    findings.push(
      finding('orphan-decision', 'low', `${d.title} has no work behind it`, `Decided${age != null ? ` ${Math.round(age)} days ago` : ''}, but no work item references it. Create follow-up work or mark it superseded.`, {
        issueKey: null,
        decisionId: d.id,
        action: { kind: 'create', label: 'Create follow-up work' },
      })
    );
  }

  // ---- 3. health ------------------------------------------------------------------------
  const activeIssues = issues.filter(isActive);
  const penalty = findings.reduce((s, f) => s + SEVERITY_WEIGHT[f.severity], 0);
  const score = Math.round(100 * (1 - penalty / (penalty + 30 + 3 * activeIssues.length)));
  const covered = activeIssues.filter((i) => linksFor(i.key).some((l) => l.how === 'explicit' || l.strength >= 0.3)).length;
  const grade = score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : score >= 40 ? 'D' : 'E';
  const countBy = (arr, f) => arr.reduce((m, x) => ((m[f(x)] = (m[f(x)] || 0) + 1), m), {});
  const order = { high: 0, medium: 1, low: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);

  return {
    generatedAt: now,
    health: {
      score,
      grade,
      penalty,
      activeIssues: activeIssues.length,
      decisionCoverage: activeIssues.length ? Math.round((100 * covered) / activeIssues.length) : 100,
      findingsBySeverity: countBy(findings, (f) => f.severity),
      findingsByType: countBy(findings, (f) => f.type),
      decisionsByStatus: countBy(decisions, (d) => d.status),
    },
    decisions: decisions.map((d) => ({ ...d, linkedIssues: linkedIssues(d.id).map((l) => ({ key: l.issueKey, how: l.how, strength: l.strength })) })),
    issues: issues.map((i) => ({ key: i.key, summary: i.summary, status: i.status, statusCategory: i.statusCategory, type: i.type, url: i.url || null })),
    links,
    findings,
    index,
  };
}

/** Rank decisions for a free-text question ("what did we decide about caching?"). */
export function findPrecedent(analysis, query, limit = 5) {
  const byId = new Map(analysis.decisions.map((d) => [d.id, d]));
  const keys = issueKeysIn(query);
  const hits = analysis.index.query(query, { limit: limit * 2, min: 0.03 });
  // a decision that names a mentioned issue key is always relevant
  for (const k of keys) for (const l of analysis.links.filter((x) => x.issueKey === k)) if (!hits.some((h) => h.id === l.decisionId)) hits.push({ id: l.decisionId, score: l.strength });
  const statusBoost = { decided: 1, undecided: 0.9, superseded: 0.6, rejected: 0.5 };
  return hits
    .map((h) => ({ d: byId.get(h.id), score: h.score * (statusBoost[byId.get(h.id)?.status] || 1) }))
    .filter((x) => x.d)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ d, score }) => ({
      id: d.id,
      title: d.title,
      status: d.status,
      chosen: d.chosen,
      rejected: d.rejected,
      owner: d.owner,
      date: d.date,
      url: d.source.url,
      supersededBy: d.supersededById || d.supersededBy || null,
      summary: (d.text || '').split('\n')[0].slice(0, 240),
      relevance: +score.toFixed(3),
      linkedIssues: d.linkedIssues.map((l) => l.key),
    }));
}

/** Everything known about one work item. */
export function checkWorkItem(analysis, key) {
  const issue = analysis.issues.find((i) => i.key === key);
  if (!issue) return { key, found: false, verdict: 'unknown', decisions: [], findings: [] };
  const byId = new Map(analysis.decisions.map((d) => [d.id, d]));
  const decisions = analysis.links
    .filter((l) => l.issueKey === key)
    .sort((a, b) => b.strength - a.strength)
    .map((l) => {
      const d = byId.get(l.decisionId);
      return { id: d.id, title: d.title, status: d.status, chosen: d.chosen, rejected: d.rejected, url: d.source.url, how: l.how, strength: l.strength };
    });
  const findings = analysis.findings.filter((f) => f.issueKey === key);
  const verdict = findings.some((f) => f.severity === 'high')
    ? 'conflict'
    : findings.some((f) => f.severity === 'medium')
      ? 'at-risk'
      : decisions.length
        ? 'aligned'
        : 'unanchored';
  return { key, found: true, issue, verdict, decisions, findings };
}
