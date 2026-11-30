import { pages, issues, NOW } from './data/northwind.js';
import { runPrecedent, findPrecedent, checkWorkItem, healthSummary, draftDecisionRecord, serialise } from './core/index.js';

const analysis = runPrecedent({ pages, issues, now: NOW });
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const byId = Object.fromEntries(analysis.decisions.map((d) => [d.id, d]));
const TYPE = {
  contradiction: 'Contradicts a decision',
  'stale-basis': 'Cites a superseded decision',
  'undecided-dependency': 'Building before deciding',
  relitigation: 'Decision being re-argued',
  unanchored: 'Needs a decision record',
  'orphan-decision': 'Decision with no work',
};
const VERDICT = {
  conflict: 'This work contradicts a recorded decision.',
  'at-risk': 'This work depends on an open or contested decision.',
  aligned: 'This work matches the recorded decisions.',
  unanchored: 'No decision record covers this work yet.',
  unknown: 'Not found.',
};
const lz = (cls, text) => `<span class="lz lz-${esc(cls)}">${esc(text)}</span>`;
const decisionLink = (d) => (d ? `<a href="#" data-decision="${esc(d.id)}">${esc(d.title)}</a>` : '—');

function renderHealth() {
  const h = analysis.health;
  $('#health').innerHTML = `
    <div class="score grade-${h.grade}"><b>${h.score}</b><span>/100</span><small>grade ${h.grade}</small></div>
    <div class="facts">
      <div><b>${h.activeIssues}</b> active work items</div>
      <div><b>${h.decisionCoverage}%</b> anchored to a decision</div>
      <div><b>${analysis.decisions.length}</b> decisions found (${Object.entries(h.decisionsByStatus).map(([k, v]) => `${v} ${k}`).join(', ')})</div>
    </div>
    <div class="sev">
      <div>${lz('high', 'high')} <b>${h.findingsBySeverity.high || 0}</b></div>
      <div>${lz('medium', 'medium')} <b>${h.findingsBySeverity.medium || 0}</b></div>
      <div>${lz('low', 'low')} <b>${h.findingsBySeverity.low || 0}</b></div>
    </div>`;
}

function findingCard(f) {
  return `<article class="finding sev-${f.severity}">
    <header>${lz(f.severity, f.severity)} <span class="type">${esc(TYPE[f.type] || f.type)}</span>${f.issueKey ? ` <a href="#" data-issue="${esc(f.issueKey)}" class="key">${esc(f.issueKey)}</a>` : ''}</header>
    <h3>${esc(f.title)}</h3>
    <p>${esc(f.detail)}</p>
    ${f.quote ? `<blockquote>${esc(f.quote)}</blockquote>` : ''}
    ${f.decisionId ? `<p class="muted">Decision: ${decisionLink(byId[f.decisionId])}</p>` : ''}
  </article>`;
}

function renderFindings() {
  $('#tab-findings').innerHTML = analysis.findings.map(findingCard).join('') || '<p>No drift found.</p>';
}

function renderLedger() {
  $('#tab-ledger').innerHTML = `<table><thead><tr><th>Decision</th><th>Status</th><th>Chosen</th><th>Ruled out</th><th>Linked work</th></tr></thead><tbody>
    ${analysis.decisions
      .map(
        (d) => `<tr id="dec-${esc(d.id)}"><td>${esc(d.title)}<div class="muted small">${esc(d.kind === 'inline' ? `decision macro in "${d.source.title}"` : d.owner ? `owner ${d.owner}` : '')}${d.supersededById ? ` · superseded by ${esc(byId[d.supersededById]?.title)}` : ''}</div></td>
        <td>${lz(d.status, d.status)}</td><td>${esc((d.chosen || []).join(', ') || '—')}</td><td>${esc((d.rejected || []).join(', ') || '—')}</td>
        <td>${d.linkedIssues.map((l) => `<a href="#" data-issue="${esc(l.key)}" class="key" title="${l.how}">${esc(l.key)}</a>`).join(' ') || '<span class="muted">none</span>'}</td></tr>`
      )
      .join('')}</tbody></table>`;
}

function renderWork(selected = 'NWP-101') {
  const verdicts = Object.fromEntries(analysis.issues.map((i) => [i.key, checkWorkItem(analysis, i.key).verdict]));
  $('#work-list').innerHTML = analysis.issues
    .map((i) => `<button class="work ${i.key === selected ? 'sel' : ''}" data-issue="${esc(i.key)}"><span class="key">${esc(i.key)}</span> ${esc(i.summary)} <span class="right">${lz(verdicts[i.key], verdicts[i.key])}<small>${esc(i.status)}</small></span></button>`)
    .join('');
  const r = checkWorkItem(analysis, selected);
  const src = issues.find((i) => i.key === selected);
  $('#work-detail').innerHTML = `
    <p class="muted small">Jira issue panel preview</p>
    <h3><span class="key">${esc(r.key)}</span> ${esc(src.summary)}</h3>
    <p class="muted">${esc(src.description)}</p>
    <p>${lz(r.verdict, r.verdict)} ${esc(VERDICT[r.verdict])}</p>
    ${r.findings.map(findingCard).join('')}
    <h4>Relevant decisions</h4>
    ${r.decisions.length ? `<ul>${r.decisions.map((d) => `<li>${lz(d.status, d.status)} ${decisionLink(byId[d.id])} <span class="muted small">${d.how === 'explicit' ? 'linked' : `topic match ${Math.round(d.strength * 100)}%`}</span></li>`).join('')}</ul>` : '<p class="muted">None yet. Ask the agent to draft a decision record.</p>'}
    ${src.comments.length ? `<h4>Recent comments</h4>${src.comments.map((c) => `<blockquote><b>${esc(c.author)}:</b> ${esc(c.body)}</blockquote>`).join('')}` : ''}`;
}

const EXAMPLES = {
  'find-precedent': ['what did we decide about the event bus for refunds?', 'which database for the ledger?', 'public API style', 'mobile app framework'],
  'check-work-item': ['NWP-101', 'NWP-103', 'NWP-105', 'NWP-113'],
  'decision-health': ['NWP'],
  'draft-decision-record': ['Multi-currency wallets FX provider', 'Mobile push notification provider'],
};

function runTool() {
  const tool = $('#tool').value;
  const input = $('#tool-input').value.trim();
  let text;
  let data;
  if (tool === 'find-precedent') {
    data = findPrecedent(analysis, input);
    text = data.length ? data.map((r) => `- ${r.title} [${r.status}]${r.chosen?.length ? ` chose: ${r.chosen.join(', ')}` : ''}${r.rejected?.length ? `; ruled out: ${r.rejected.join(', ')}` : ''}`).join('\n') : `No recorded decision matches "${input}". Offer to draft a decision record.`;
  } else if (tool === 'check-work-item') {
    data = checkWorkItem(analysis, input.toUpperCase());
    text = data.found ? [`${data.key}: verdict ${data.verdict}.`, ...data.findings.map((f) => `- [${f.severity}] ${f.title}. ${f.detail}`), ...data.decisions.slice(0, 4).map((d) => `- related: ${d.title} [${d.status}] (${d.how})`)].join('\n') : `${input} not found.`;
  } else if (tool === 'decision-health') {
    text = healthSummary(analysis);
    data = { health: analysis.health };
  } else {
    text = draftDecisionRecord(analysis, input || 'Untitled decision');
    data = { markdown: text };
  }
  $('#tool-text').textContent = text;
  $('#tool-json').textContent = JSON.stringify(data, null, 2);
}

function renderExamples() {
  const tool = $('#tool').value;
  $('#examples').innerHTML = EXAMPLES[tool].map((e) => `<button class="ex" data-ex="${esc(e)}">${esc(e)}</button>`).join('');
}

async function runTry() {
  const { runPrecedent: run, checkWorkItem: check } = await import('./core/index.js');
  const adr = $('#try-adr').value;
  const title = (adr.match(/^#\s+(.+)$/m) || [])[1] || 'Pasted decision';
  const r = run({
    pages: [{ id: '9001', title, body: adr, labels: ['adr'] }],
    issues: [{ key: 'TRY-1', summary: $('#try-summary').value, description: '', statusCategory: $('#try-status').value, status: $('#try-status').selectedOptions[0].text, labels: [], links: { pageIds: [] }, comments: [], prs: [] }],
    now: new Date().toISOString(),
  });
  const d = r.decisions[0];
  const c = check(r, 'TRY-1');
  $('#try-out').innerHTML = d
    ? `<h4>Parsed decision</h4><p>${esc(d.title)} ${lz(d.status, d.status)}</p><p>Chosen: <b>${esc(d.chosen.join(', ') || '—')}</b><br>Ruled out: <b>${esc(d.rejected.join(', ') || '—')}</b></p>
       <h4>Work item check</h4><p>${lz(c.verdict, c.verdict)} ${esc(VERDICT[c.verdict])}</p>${c.findings.map(findingCard).join('')}`
    : '<p>No decision found in that text. Add a "## Decision" section or a Status line.</p>';
}

function showTab(name) {
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
  document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('hidden', p.id !== `tab-${name}`));
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-tab],[data-issue],[data-decision],[data-ex]');
  if (!t) return;
  e.preventDefault();
  if (t.dataset.tab) showTab(t.dataset.tab);
  else if (t.dataset.issue) {
    showTab('work');
    renderWork(t.dataset.issue);
  } else if (t.dataset.decision) {
    showTab('ledger');
    const row = document.getElementById(`dec-${t.dataset.decision}`);
    if (row) {
      row.scrollIntoView({ block: 'center' });
      row.classList.add('flash');
      setTimeout(() => row.classList.remove('flash'), 1200);
    }
  } else if (t.dataset.ex) {
    $('#tool-input').value = t.dataset.ex;
    runTool();
  }
});
$('#run-tool').addEventListener('click', runTool);
$('#tool').addEventListener('change', () => {
  renderExamples();
  $('#tool-input').value = EXAMPLES[$('#tool').value][0];
  runTool();
});
$('#try-run').addEventListener('click', runTry);

renderHealth();
renderFindings();
renderLedger();
renderWork();
renderExamples();
runTool();
runTry();
window.precedent = serialise(analysis); // for the curious: inspect in devtools
