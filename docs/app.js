import { pages, issues, NOW } from './data/northwind.js';
import { runPrecedent, findPrecedent, checkWorkItem, healthSummary, draftDecisionRecord, serialise } from './core/index.js';

// Presentation layer only. Every number and finding below comes straight from the engine in ./core.
const analysis = runPrecedent({ pages, issues, now: NOW });
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const byId = Object.fromEntries(analysis.decisions.map((d) => [d.id, d]));
const issueByKey = Object.fromEntries(issues.map((i) => [i.key, i]));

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
// Same mapping as the Forge UI Kit screens (src/frontend/shared.jsx), so the demo and the app agree.
const APPEARANCE = { high: 'removed', medium: 'moved', low: 'default', conflict: 'removed', 'at-risk': 'moved', aligned: 'success', unanchored: 'default', unknown: 'default', decided: 'success', undecided: 'inprogress', superseded: 'default', rejected: 'removed' };
const SEV_ICON = { high: 'error', medium: 'warning', low: 'info' };
const VERDICT_ICON = { conflict: 'error', 'at-risk': 'warning', aligned: 'success', unanchored: 'info', unknown: 'info' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const icon = (name, cls = 'ic') => `<svg class="${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const lz = (kind, text, bold = false) => `<span class="lz lz-${esc(APPEARANCE[kind] || 'default')}${bold ? ' lz-bold' : ''}">${esc(text ?? kind)}</span>`;
const typeIcon = (type) => icon(type === 'Epic' ? 'epic' : 'story', 'ic ic-type');
const fmtDate = (iso) => {
  if (!iso) return '';
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};
const keyLink = (key) => `<a href="#work/${esc(key)}" class="key">${esc(key)}</a>`;
const decisionLink = (d) => (d ? `<a href="#ledger/${esc(d.id)}">${esc(d.title)}</a>` : '—');

// Wrap case-insensitive matches of terms in <mark>. Input is plain text; output is escaped HTML.
function highlight(text, terms, cls) {
  const list = terms.filter(Boolean).map((t) => t.trim()).filter((t) => t.length > 1);
  if (!list.length) return esc(text);
  const re = new RegExp(`(${list.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return String(text)
    .split(re)
    .map((part, i) => (i % 2 ? `<mark class="${cls}">${esc(part)}</mark>` : esc(part)))
    .join('');
}
function decisionHtml(d) {
  // Mark what was ruled out first, then what was chosen, so overlapping words stay readable.
  const marks = [...(d.rejected || []).map((t) => [t, 'm-out']), ...(d.chosen || []).map((t) => [t, 'm-in'])];
  let html = esc(d.text || d.title);
  for (const [term, cls] of marks) {
    const re = new RegExp(`\\b(${esc(term).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})\\b(?![^<]*>)`, 'gi');
    html = html.replace(re, `<mark class="${cls}">$1</mark>`);
  }
  return html;
}
const quotedTerm = (f) => (f.type === 'relitigation' ? f.detail : f.title).match(/"([^"]+)"/)?.[1];
const quoteSource = (f) => {
  const issue = issueByKey[f.issueKey];
  if (f.type === 'relitigation') {
    const c = issue?.comments?.find((x) => x.body.includes(f.quote));
    return c ? `Comment by ${c.author} on ${f.issueKey}` : `Comment on ${f.issueKey}`;
  }
  return `${f.issueKey} · ${issue?.status || 'Work item'}`;
};

/* ---------- Hero: score panel ---------- */
function renderHealth() {
  const h = analysis.health;
  const sev = h.findingsBySeverity;
  const total = (sev.high || 0) + (sev.medium || 0) + (sev.low || 0) || 1;
  const band = h.score >= 75 ? 'success' : h.score >= 50 ? 'moved' : 'removed';
  const st = h.decisionsByStatus;
  $('#health').innerHTML = `
    <p class="eyebrow">Decision health · NWP</p>
    <div class="score">
      <span class="score-n">${h.score}</span><span class="score-of">/100</span>
      <span class="lz lz-${band} lz-bold">Grade ${esc(h.grade)}</span>
    </div>
    <div class="meter" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${h.score}" aria-label="Decision health score">
      <span class="meter-zone z-r"></span><span class="meter-zone z-y"></span><span class="meter-zone z-g"></span>
      <span class="meter-pin" style="--at:${h.score}%"></span>
    </div>
    <div class="meter-scale" aria-hidden="true"><span>0</span><span style="--at:50%">50</span><span style="--at:75%">75</span><span>100</span></div>
    <dl class="stats">
      <div><dt>Active work items</dt><dd>${h.activeIssues}</dd></div>
      <div><dt>Anchored to a decision</dt><dd>${h.decisionCoverage}%<span class="bar" style="--w:${h.decisionCoverage}%"></span></dd></div>
      <div><dt>Decisions found</dt><dd>${analysis.decisions.length}<small>${st.decided || 0} decided · ${st.undecided || 0} open · ${st.superseded || 0} superseded</small></dd></div>
    </dl>
    <div class="sevbar" aria-hidden="true">${['high', 'medium', 'low'].map((s) => `<span class="sb-${s}" style="flex:${sev[s] || 0}"></span>`).join('')}</div>
    <ul class="sevlegend">${['high', 'medium', 'low'].map((s) => `<li>${icon(SEV_ICON[s], `ic sev-${s}`)}<b>${sev[s] || 0}</b> ${s}</li>`).join('')}</ul>
    <p class="score-note">${total} findings across ${h.activeIssues} active work items. Each one cites the words that triggered it.</p>`;
}

/* ---------- Hero: evidence exhibit ---------- */
const exhibits = analysis.findings.filter((f) => f.quote && f.decisionId);
let exhibitAt = 0;
function renderExhibit() {
  const el = $('#exhibit');
  if (!exhibits.length) {
    el.innerHTML = '<h2 id="h-exhibit">No drift found</h2><p>Work matches the recorded decisions.</p>';
    return;
  }
  const f = exhibits[exhibitAt];
  const d = byId[f.decisionId];
  const issue = issueByKey[f.issueKey];
  const term = quotedTerm(f);
  el.innerHTML = `
    <div class="ex-head">
      <h2 id="h-exhibit" class="eyebrow">Evidence ${exhibitAt + 1} of ${exhibits.length}</h2>
      <div class="pager">
        <button type="button" class="btn btn-icon" data-exhibit="-1" aria-label="Previous evidence">${icon('chev-l')}</button>
        <button type="button" class="btn btn-icon" data-exhibit="1" aria-label="Next evidence">${icon('chev-r')}</button>
      </div>
    </div>
    <figure class="ex-side ex-jira">
      <figcaption>${typeIcon(issue?.type)}${keyLink(f.issueKey)}${f.type === 'relitigation' ? `<span class="subtle">${esc(quoteSource(f).replace(` on ${f.issueKey}`, ''))}</span>` : `<span class="subtle">${esc(issue?.type || 'Work item')} summary</span>`}${issue ? lz(issue.statusCategory === 'done' ? 'aligned' : issue.statusCategory === 'new' ? 'unknown' : 'undecided', issue.status) : ''}</figcaption>
      <blockquote class="ex-quote">${highlight(f.quote, [term], 'm-out')}</blockquote>
    </figure>
    <div class="ex-verdict">${lz(f.severity, TYPE[f.type] || f.type, true)}<span class="subtle">${esc(f.detail)}</span></div>
    <figure class="ex-side ex-conf">
      <figcaption>${icon('page', 'ic ic-page')}${decisionLink(d)}${lz(d.status, d.status)}</figcaption>
      <blockquote class="ex-decision">${decisionHtml(d)}</blockquote>
      <p class="ex-meta">${d.owner ? `Owner ${esc(d.owner)}` : ''}${d.date ? ` · decided ${fmtDate(d.date)}` : ''}</p>
    </figure>
    <div class="ex-foot">
      <a class="btn btn-default" href="#work/${esc(f.issueKey)}">Open the ${esc(f.issueKey)} issue panel</a>
      <a class="btn" href="#ledger/${esc(d.id)}">Show in decision ledger</a>
    </div>`;
}

/* ---------- Findings list ---------- */
let sevFilter = 'all';
function evidencePair(f) {
  const d = f.decisionId ? byId[f.decisionId] : null;
  const repl = f.replacementId ? byId[f.replacementId] : null;
  const term = quotedTerm(f);
  const left = f.quote
    ? `<div class="ev ev-jira"><p class="ev-label">${icon('quote')}${esc(quoteSource(f))}</p><blockquote>${highlight(f.quote, [term], 'm-out')}</blockquote></div>`
    : '';
  const shown = repl || d;
  const right = shown
    ? `<div class="ev ev-conf"><p class="ev-label">${icon('page')}${repl ? 'Current decision' : 'Decision'} · ${decisionLink(shown)} ${lz(shown.status, shown.status)}</p><blockquote>${decisionHtml(shown)}</blockquote></div>`
    : '';
  return left || right ? `<div class="evpair${left && right ? '' : ' one'}">${left}${right}</div>` : '';
}
function findingRow(f) {
  return `<li class="finding" data-sev="${f.severity}">
    <div class="f-sev">${icon(SEV_ICON[f.severity], `ic sev-${f.severity}`)}${lz(f.severity, f.severity)}</div>
    <div class="f-body">
      <p class="f-type">${esc(TYPE[f.type] || f.type)}${f.issueKey ? ` · ${keyLink(f.issueKey)}` : ''}</p>
      <h3>${esc(f.title)}</h3>
      <p class="f-detail">${esc(f.detail)}</p>
      ${evidencePair(f)}
    </div>
    <div class="f-act">${f.action ? `<span class="btn btn-default btn-static" title="Available in Jira; read-only in this demo">${esc(f.action.label)}</span>` : ''}</div>
  </li>`;
}
function renderFindings() {
  const sev = analysis.health.findingsBySeverity;
  const opts = [['all', `All ${analysis.findings.length}`], ['high', `High ${sev.high || 0}`], ['medium', `Medium ${sev.medium || 0}`], ['low', `Low ${sev.low || 0}`]];
  $('#sev-filter').innerHTML = opts.map(([v, t]) => `<button type="button" data-sev-filter="${v}" aria-pressed="${v === sevFilter}">${t}</button>`).join('');
  const list = analysis.findings.filter((f) => sevFilter === 'all' || f.severity === sevFilter);
  $('#findings').innerHTML = list.map(findingRow).join('') || '<li class="empty">No drift found. Work matches the recorded decisions.</li>';
  $('#count-findings').textContent = analysis.findings.length;
}

/* ---------- Ledger ---------- */
function renderLedger() {
  $('#count-ledger').textContent = analysis.decisions.length;
  $('#ledger').innerHTML = `<div class="table-wrap" tabindex="0" role="region" aria-labelledby="ledger-cap"><table>
    <caption id="ledger-cap" class="vh">Decisions found in Confluence</caption>
    <thead><tr><th scope="col">Decision</th><th scope="col">Status</th><th scope="col">Chosen</th><th scope="col">Ruled out</th><th scope="col">Linked work</th></tr></thead><tbody>
    ${analysis.decisions
      .map(
        (d) => `<tr id="dec-${esc(d.id)}">
        <th scope="row"><span class="dt">${icon('page', 'ic ic-page')}<span>${esc(d.title)}<small>${esc(d.kind === 'inline' ? `Decision macro in “${d.source.title}”` : d.owner ? `Owner ${d.owner}` : '')}${d.date ? ` · ${fmtDate(d.date)}` : ''}${d.supersededById ? ` · superseded by ${esc(byId[d.supersededById]?.title)}` : ''}</small></span></span></th>
        <td>${lz(d.status, d.status)}</td>
        <td>${(d.chosen || []).map((c) => `<span class="tag tag-in">${esc(c)}</span>`).join(' ') || '<span class="subtlest">—</span>'}</td>
        <td>${(d.rejected || []).map((c) => `<span class="tag tag-out">${esc(c)}</span>`).join(' ') || '<span class="subtlest">—</span>'}</td>
        <td>${d.linkedIssues.map((l) => `<a href="#work/${esc(l.key)}" class="key" title="${l.how === 'explicit' ? 'linked' : `topic match ${Math.round(l.strength * 100)}%`}">${esc(l.key)}</a>`).join(' ') || '<span class="subtlest">none</span>'}</td></tr>`
      )
      .join('')}</tbody></table></div>`;
}

/* ---------- Work items + issue panel preview ---------- */
const verdicts = Object.fromEntries(analysis.issues.map((i) => [i.key, checkWorkItem(analysis, i.key).verdict]));
function renderWork(selected = 'NWP-101') {
  $('#count-work').textContent = analysis.issues.length;
  $('#work-list').innerHTML = analysis.issues
    .map((i) => `<li><a href="#work/${esc(i.key)}" class="work"${i.key === selected ? ' aria-current="true"' : ''}>${typeIcon(i.type)}<span class="key">${esc(i.key)}</span><span class="work-sum">${esc(i.summary)}</span><span class="work-v">${icon(VERDICT_ICON[verdicts[i.key]], `ic v-${verdicts[i.key]}`)}<span class="vh">${esc(verdicts[i.key])}</span></span></a></li>`)
    .join('');
  const r = checkWorkItem(analysis, selected);
  const src = issueByKey[selected];
  if (!src) return;
  $('#work-detail').innerHTML = `
    <p class="crumbs">Northwind Pay / ${typeIcon(src.type)} ${esc(r.key)}</p>
    <h2>${esc(src.summary)}</h2>
    <div class="issue-cols">
      <div class="issue-main">
        <h3 class="h-sm">Description</h3>
        <p>${esc(src.description)}</p>
        ${src.comments.length ? `<h3 class="h-sm">Comments</h3>${src.comments.map((c) => `<div class="comment"><span class="avatar sm" aria-hidden="true">${esc(c.author.split(' ').map((w) => w[0]).join(''))}</span><div><b>${esc(c.author)}</b><p>${esc(c.body)}</p></div></div>`).join('')}` : ''}
      </div>
      <aside class="forge-panel" aria-label="Precedent issue panel">
        <p class="forge-title"><img src="icon.svg" alt="" width="16" height="16">Precedent</p>
        <div class="sm sm-${APPEARANCE[r.verdict]}">${icon(VERDICT_ICON[r.verdict])}<div><p class="sm-title">${lz(r.verdict, r.verdict, true)}</p><p>${esc(VERDICT[r.verdict])}</p></div></div>
        ${r.findings
          .map((f) => {
            const term = quotedTerm(f);
            const d = byId[f.replacementId || f.decisionId];
            return `<div class="pf"><p class="pf-t">${lz(f.severity, f.severity)} ${esc(TYPE[f.type] || f.type)}</p><p>${esc(f.detail)}</p>${f.quote ? `<blockquote>${highlight(f.quote, [term], 'm-out')}</blockquote>` : ''}${d ? `<p class="pf-d">${icon('page', 'ic ic-page')}${decisionLink(d)}</p>` : ''}</div>`;
          })
          .join('')}
        <h3 class="h-sm">Relevant decisions</h3>
        ${r.decisions.length ? `<ul class="rel">${r.decisions.map((d) => `<li>${lz(d.status, d.status)} ${decisionLink(byId[d.id])} <small>${d.how === 'explicit' ? 'linked' : `topic match ${Math.round(d.strength * 100)}%`}</small></li>`).join('')}</ul>` : '<p class="subtle">None yet. Ask the agent to draft a decision record.</p>'}
        ${r.findings.length ? '<span class="btn btn-primary btn-static" title="Available in Jira; read-only in this demo">Post precedent comment</span>' : ''}
      </aside>
    </div>
    <dl class="issue-meta"><div><dt>Status</dt><dd>${esc(src.status)}</dd></div><div><dt>Type</dt><dd>${esc(src.type)}</dd></div><div><dt>Labels</dt><dd>${esc((src.labels || []).join(', ') || 'None')}</dd></div></dl>`;
}

/* ---------- Agent console ---------- */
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
  $('#examples').innerHTML = `<span class="subtlest">Try</span>${EXAMPLES[tool].map((e) => `<button type="button" class="tag tag-btn" data-ex="${esc(e)}">${esc(e)}</button>`).join('')}`;
}

/* ---------- Try your own ---------- */
function runTry() {
  const adr = $('#try-adr').value;
  const title = (adr.match(/^#\s+(.+)$/m) || [])[1] || 'Pasted decision';
  const r = runPrecedent({
    pages: [{ id: '9001', title, body: adr, labels: ['adr'] }],
    issues: [{ key: 'TRY-1', summary: $('#try-summary').value, description: '', statusCategory: $('#try-status').value, status: $('#try-status').selectedOptions[0].text, labels: [], links: { pageIds: [] }, comments: [], prs: [] }],
    now: new Date().toISOString(),
  });
  const d = r.decisions[0];
  const c = checkWorkItem(r, 'TRY-1');
  if (!d) {
    $('#try-out').innerHTML = '<div class="sm sm-moved">' + icon('warning') + '<div><p class="sm-title">No decision found</p><p>Add a “## Decision” section or a Status line.</p></div></div>';
    return;
  }
  const f = c.findings[0];
  const term = f ? quotedTerm(f) : null;
  $('#try-out').innerHTML = `
    <div class="sm sm-${APPEARANCE[c.verdict]}">${icon(VERDICT_ICON[c.verdict])}<div><p class="sm-title">${lz(c.verdict, c.verdict, true)}</p><p>${esc(VERDICT[c.verdict])}</p></div></div>
    <div class="evpair stack">
      <div class="ev ev-jira"><p class="ev-label">${icon('quote')}TRY-1 · ${esc($('#try-status').selectedOptions[0].text)}</p><blockquote>${highlight($('#try-summary').value, [term], 'm-out')}</blockquote></div>
      <div class="ev ev-conf"><p class="ev-label">${icon('page')}${esc(d.title)} ${lz(d.status, d.status)}</p><blockquote>${decisionHtml(d)}</blockquote></div>
    </div>
    <dl class="kv"><div><dt>Chosen</dt><dd>${(d.chosen || []).map((x) => `<span class="tag tag-in">${esc(x)}</span>`).join(' ') || '—'}</dd></div><div><dt>Ruled out</dt><dd>${(d.rejected || []).map((x) => `<span class="tag tag-out">${esc(x)}</span>`).join(' ') || '—'}</dd></div></dl>
    ${c.findings.map((x) => `<p class="f-detail"><b>${esc(x.title)}.</b> ${esc(x.detail)}</p>`).join('')}`;
}

/* ---------- Views (hash navigation) ---------- */
const VIEWS = ['findings', 'ledger', 'work', 'agent', 'try'];
function route() {
  const [view, arg] = decodeURIComponent(location.hash.slice(1)).split('/');
  const name = VIEWS.includes(view) ? view : 'findings';
  for (const v of VIEWS) $(`#view-${v}`).hidden = v !== name;
  document.querySelectorAll('[data-view]').forEach((a) => (a.dataset.view === name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  if (name === 'work') renderWork(arg && issueByKey[arg] ? arg : 'NWP-101');
  if (name === 'ledger' && arg) {
    const row = document.getElementById(`dec-${arg}`);
    if (row) {
      row.scrollIntoView({ block: 'center' });
      row.classList.remove('flash');
      void row.offsetWidth;
      row.classList.add('flash');
    }
  } else if (location.hash) {
    $('#main').focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }
}

document.addEventListener('click', (e) => {
  const t = e.target.closest('[data-exhibit],[data-sev-filter],[data-ex]');
  if (!t) return;
  if (t.dataset.exhibit) {
    exhibitAt = (exhibitAt + Number(t.dataset.exhibit) + exhibits.length) % exhibits.length;
    renderExhibit();
    $(`[data-exhibit="${t.dataset.exhibit}"]`).focus();
  } else if (t.dataset.sevFilter) {
    sevFilter = t.dataset.sevFilter;
    renderFindings();
    $(`[data-sev-filter="${sevFilter}"]`).focus();
  } else if (t.dataset.ex) {
    $('#tool-input').value = t.dataset.ex;
    runTool();
  }
});
$('#tool-form').addEventListener('submit', (e) => {
  e.preventDefault();
  runTool();
});
$('#tool').addEventListener('change', () => {
  renderExamples();
  $('#tool-input').value = EXAMPLES[$('#tool').value][0];
  runTool();
});
$('#try-form').addEventListener('submit', (e) => {
  e.preventDefault();
  runTry();
});
window.addEventListener('hashchange', route);

renderHealth();
renderExhibit();
renderFindings();
renderLedger();
renderWork();
renderExamples();
runTool();
runTry();
route();
window.precedent = serialise(analysis); // for the curious: inspect in devtools
