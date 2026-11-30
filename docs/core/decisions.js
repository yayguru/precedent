// Extract structured decisions from Confluence pages (ADF or markdown-ish text).
// Supports two shapes teams already use:
//   1. ADR / DACI pages: "Status", "Decision", "Considered options" sections.
//   2. Inline Confluence decision macros (ADF decisionItem, state DECIDED / UNDECIDED).
import { toBlocks, issueKeysIn, optionPhrase, escapeRe, pageIdsIn } from './text.js';

const ALIASES = {
  postgresql: ['postgres', 'postgresql', 'psql', 'pg'],
  postgres: ['postgres', 'postgresql', 'psql'],
  mongodb: ['mongodb', 'mongo'],
  kubernetes: ['kubernetes', 'k8s'],
  javascript: ['javascript'],
  typescript: ['typescript'],
  graphql: ['graphql'],
  rabbitmq: ['rabbitmq', 'rabbit'],
  dynamodb: ['dynamodb', 'dynamo'],
  elasticsearch: ['elasticsearch', 'elastic'],
  'github actions': ['github actions', 'gh actions'],
  'aws lambda': ['aws lambda', 'lambda'],
  'react native': ['react native', 'react-native'],
  'next.js': ['next.js', 'nextjs'],
  redis: ['redis'],
  kafka: ['kafka'],
};

export function aliasesFor(phrase) {
  const p = phrase.toLowerCase().trim();
  return ALIASES[p] || [p];
}

/** Regex that matches any alias of a phrase as whole words, tolerant to hyphen/space differences. */
export function phraseRegex(phrase) {
  const alts = aliasesFor(phrase).map((a) => escapeRe(a).replace(/\\?[\s-]+/g, '[\\s-]+'));
  return new RegExp(`(^|[^a-z0-9])(${alts.join('|')})(?=$|[^a-z0-9])`, 'i');
}

export function mentions(text, phrase) {
  if (!phrase || phrase.length < 2) return false;
  return phraseRegex(phrase).test(String(text || ''));
}

const STATUS_MAP = [
  [/superseded|replaced|deprecated|obsolete/i, 'superseded'],
  [/rejected|declined|abandoned/i, 'rejected'],
  [/accepted|approved|decided|agreed|complete|completed|done|final/i, 'decided'],
  [/proposed|draft|in progress|in review|open|not started|pending|undecided|tbd/i, 'undecided'],
];

export function normaliseStatus(s) {
  for (const [re, v] of STATUS_MAP) if (re.test(s || '')) return v;
  return null;
}

const SECTION = {
  status: /^status$/i,
  decision: /^(decision|decision outcome|outcome|the decision|we decided|resolution|final decision)\b/i,
  options: /^(considered options|options considered|options|alternatives( considered)?|choices)\b/i,
  context: /^(context|background|problem|problem statement|context and problem statement)\b/i,
  consequences: /^(consequences|implications|trade-?offs)\b/i,
};

const STOP_TAIL = /\s+(for|on|as|to|in|with|because|so|since|across|at|from|via|when|until|and|instead of|rather than|over|but|unless|any more|anymore)\b.*$/i;

function trimPhrase(s) {
  return optionPhrase(String(s || '').replace(STOP_TAIL, '').replace(/["'“”‘’]/g, ''));
}

/** Pull chosen / rejected phrases out of a free-text decision sentence. */
export function extractChoice(text) {
  const chosen = new Set();
  const rejected = new Set();
  const t = String(text || '');
  let m;
  const chosenRes = [
    /chosen option\s*[:\-]?\s*([^\n.;]+)/gi,
    /\bwe\s+(?:will|shall|'ll)?\s*(?:have\s+)?(?:decided\s+to\s+|chose\s+to\s+|choose\s+to\s+|agreed\s+to\s+)?(?:use|adopt|go with|standardi[sz]e on|move to|migrate to|stay on|keep|build on|pick)\s+([^\n,.;]+)/gi,
    /^(?:use|adopt|go with|standardi[sz]e on|keep|stay on)\s+([^\n,.;]+)/gim,
    /\b([A-Za-z0-9.+# -]{2,40}?)\s+(?:over|instead of|rather than)\s+[A-Za-z0-9.+#-]/gi,
  ];
  chosenRes.forEach((re, idx) => {
    // the "X over Y" form is only a fallback when no explicit "we will use X" exists
    if (idx === chosenRes.length - 1 && chosen.size) return;
    while ((m = re.exec(t))) {
      const p = trimPhrase(m[1].replace(/^(we\s+(will|shall)\s+(use|adopt)\s+)/i, ''));
      if (p && p.split(' ').length <= 4) chosen.add(p);
    }
  });
  const rejectedRes = [
    /\b(?:over|instead of|rather than)\s+([^\n,.;]+)/gi,
    /\b(?:will not|won't|do not|don't|never|no longer|stop)\s+(?:use|using|adopt|introduce|add|build on|run)\s+([^\n,.;]+)/gi,
    /\b(?:rejected|ruled out|not chosen)\s*[:\-]\s*([^\n.;]+)/gi,
    /\bnot\s+([A-Z][A-Za-z0-9.+#-]{1,30})\b/g,
  ];
  for (const re of rejectedRes) while ((m = re.exec(t))) {
    for (const part of m[1].split(/\s*(?:,|\bor\b|\bnor\b|\/)\s*/i)) {
      const p = trimPhrase(part);
      if (p && p.split(' ').length <= 4) rejected.add(p);
    }
  }
  for (const r of rejected) chosen.delete(r);
  return { chosen: [...chosen], rejected: [...rejected] };
}

function isAdrPage(page, blocks) {
  const labels = (page.labels || []).map((l) => String(l).toLowerCase());
  if (labels.some((l) => ['adr', 'decision', 'decision-record', 'daci', 'architecture-decision'].includes(l))) return true;
  if (/^(adr|rfc|daci)[\s\-:#]*\d*/i.test(page.title || '') || /decision/i.test(page.title || '')) return true;
  return blocks.some((b) => b.kind === 'heading' && SECTION.decision.test(b.text));
}

/**
 * Parse a Confluence page into zero or more decisions.
 * page: { id, title, url, body (ADF|string), labels?, created?, updated?, owner? }
 */
export function parsePage(page) {
  const blocks = toBlocks(page.body);
  const base = {
    source: { type: 'confluence', pageId: String(page.id), title: page.title, url: page.url || null },
    owner: page.owner || null,
    date: page.updated || page.created || null,
    linkedPageIds: pageIdsIn(JSON.stringify(page.body || '')).filter((id) => id !== String(page.id)),
  };
  const out = [];

  if (isAdrPage(page, blocks)) {
    let section = null;
    let status = null;
    let supersededBy = null;
    let owner = base.owner;
    let date = base.date;
    const decisionText = [];
    const contextText = [];
    const options = [];
    const decisionItems = [];
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.kind === 'heading') {
        section = Object.keys(SECTION).find((k) => SECTION[k].test(b.text)) || (section === 'options' && /^option\b/i.test(b.text) ? 'options' : null);
        if (section === 'options' && /^option\b/i.test(b.text)) options.push(b.text);
        // "Option 2: Kafka" as heading inside options section
        continue;
      }
      let m;
      if ((m = b.text.match(/^status\s*[:\-–]\s*(.+)$/i)) || (section === 'status' && b.kind === 'para' && (m = [null, b.text]))) {
        status = normaliseStatus(m[1]) || status;
        const sb = m[1].match(/superseded\s+by\s*[:\-]?\s*(.+)$/i);
        if (sb) supersededBy = sb[1].trim();
        if (section === 'status') section = null;
        continue;
      }
      if ((m = b.text.match(/^(?:owner|driver|decider|approver|decision maker)s?\s*[:\-–]\s*(.+)$/i))) { owner = m[1].trim(); continue; }
      if ((m = b.text.match(/^(?:date|decided on|decision date)\s*[:\-–]\s*(.+)$/i))) { date = m[1].trim(); continue; }
      if ((m = b.text.match(/^superseded\s+by\s*[:\-]?\s*(.+)$/i))) { supersededBy = m[1].trim(); status = 'superseded'; continue; }
      if (b.kind === 'decision') decisionItems.push(b);
      if (section === 'decision') decisionText.push(b.text);
      else if (section === 'options' && (b.kind === 'item' || /^option\b/i.test(b.text))) options.push(b.text);
      else if (section === 'context') contextText.push(b.text);
    }
    if (!status && decisionItems.length) status = decisionItems.every((d) => d.state === 'DECIDED') ? 'decided' : 'undecided';
    if (!status) status = decisionText.length ? 'decided' : 'undecided';
    const text = [...decisionText, ...decisionItems.filter((d) => !decisionText.includes(d.text)).map((d) => d.text)].join('\n');
    const optionPhrases = [...new Set(options.map(optionPhrase).filter(Boolean))];
    const choice = extractChoice(text);
    let chosen = choice.chosen;
    let rejected = choice.rejected;
    if (optionPhrases.length) {
      const inDecision = optionPhrases.filter((o) => mentions(text, o) && !rejected.some((r) => r === o));
      // prefer the explicit "chosen" capture if it names an option
      const fromCapture = optionPhrases.filter((o) => chosen.some((c) => c === o || mentions(c, o)));
      const pick = fromCapture.length ? fromCapture : inDecision.slice(0, 1);
      if (pick.length) chosen = [...new Set([...pick])];
      // options only become "rejected" once something was actually chosen
      if (chosen.length && status !== 'undecided') rejected = [...new Set([...rejected, ...optionPhrases.filter((o) => !chosen.includes(o))])];
    }
    rejected = rejected.filter((r) => !chosen.some((c) => c === r));
    out.push({
      ...base,
      id: `C${page.id}`,
      kind: 'record',
      title: page.title,
      status,
      supersededBy,
      owner,
      date,
      text: text || contextText.join('\n'),
      context: contextText.join('\n'),
      options: optionPhrases,
      chosen,
      rejected,
      issueKeys: issueKeysIn(JSON.stringify(page.body || '') + ' ' + page.title),
    });
    return out;
  }

  // Not an ADR page: each decision macro item is its own lightweight decision.
  blocks.filter((b) => b.kind === 'decision' && b.text).forEach((b, i) => {
    const choice = extractChoice(b.text);
    out.push({
      ...base,
      id: `C${page.id}-${b.localId || i + 1}`,
      kind: 'inline',
      title: b.text.length > 90 ? b.text.slice(0, 87) + '…' : b.text,
      status: b.state === 'UNDECIDED' ? 'undecided' : 'decided',
      supersededBy: null,
      text: b.text,
      context: page.title,
      options: [],
      chosen: choice.chosen,
      rejected: choice.rejected,
      issueKeys: issueKeysIn(b.text),
    });
  });
  return out;
}

export function parsePages(pages) {
  const all = pages.flatMap(parsePage);
  // resolve "Superseded by ADR-007" / page links to decision ids
  const norm = (x) => String(x || '').toLowerCase().replace(/[\s_-]+/g, '');
  for (const d of all) {
    if (!d.supersededBy) continue;
    const idFromUrl = pageIdsIn(d.supersededBy)[0];
    const token = (d.supersededBy.match(/\b([A-Za-z]{2,6}[-\s]?\d+)\b/) || [])[1];
    const target = all.find(
      (o) =>
        o !== d &&
        ((idFromUrl && o.source.pageId === idFromUrl) ||
          (token && norm(o.title).startsWith(norm(token))) ||
          (!token && norm(o.title) === norm(d.supersededBy)))
    );
    if (target) d.supersededById = target.id;
  }
  return all;
}
