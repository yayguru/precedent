// Seed a free Atlassian developer site with the Northwind Pay demo workspace so the Forge app
// has something real to analyse in the demo video.
//
// Usage (your own site + your own API token, never commit it):
//   cp .env.seed.example .env.seed && chmod 600 .env.seed   # fill in values
//   node scripts/seed-site.mjs --dry-run                     # print the plan, no network
//   node scripts/seed-site.mjs                                # create pages + issues
import { readFileSync, existsSync } from 'node:fs';
import { pages, issues } from '../fixtures/northwind.js';

const DRY = process.argv.includes('--dry-run');

export function loadEnv(file = '.env.seed') {
  const env = { ...process.env };
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
      if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    }
  }
  return env;
}

const adf = (text) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });

/** Build the ordered list of API requests. Pure, so it can be tested offline. */
export function plan({ projectKey, spaceKey }) {
  const steps = [];
  for (const p of pages) {
    steps.push({
      kind: 'page',
      ref: p.id,
      method: 'POST',
      path: '/wiki/rest/api/content',
      body: {
        type: 'page',
        title: p.title,
        space: { key: spaceKey },
        body: { atlas_doc_format: { value: JSON.stringify(p.body), representation: 'atlas_doc_format' } },
        metadata: { labels: p.labels.map((name) => ({ prefix: 'global', name })) },
      },
    });
  }
  for (const i of issues) {
    steps.push({
      kind: 'issue',
      ref: i.key,
      method: 'POST',
      path: '/rest/api/3/issue',
      body: { fields: { project: { key: projectKey }, summary: i.summary, description: adf(i.description || i.summary), issuetype: { name: i.type === 'Epic' ? 'Epic' : 'Task' }, labels: i.labels } },
      transition: i.statusCategory === 'done' ? 'Done' : i.statusCategory === 'indeterminate' ? 'In Progress' : null,
      comments: i.comments.map((c) => `${c.author}: ${c.body}`),
      remotePage: i.links.pageIds[0] || null,
    });
  }
  return steps;
}

async function main() {
  const env = loadEnv();
  const site = (env.ATLASSIAN_SITE || '').replace(/\/$/, '');
  const projectKey = env.JIRA_PROJECT_KEY;
  const spaceKey = env.CONFLUENCE_SPACE_KEY;
  const steps = plan({ projectKey: projectKey || 'NWP', spaceKey: spaceKey || 'ENG' });
  if (DRY) {
    for (const s of steps) console.log(`${s.method} ${s.path}  ${s.kind} ${s.ref}${s.transition ? ` -> ${s.transition}` : ''}${s.comments?.length ? ` +${s.comments.length} comment` : ''}${s.remotePage ? ` +link page ${s.remotePage}` : ''}`);
    console.log(`${steps.length} create calls planned (dry run, nothing sent)`);
    return;
  }
  for (const k of ['ATLASSIAN_SITE', 'ATLASSIAN_EMAIL', 'ATLASSIAN_API_TOKEN', 'JIRA_PROJECT_KEY', 'CONFLUENCE_SPACE_KEY']) if (!env[k]) throw new Error(`missing ${k} in .env.seed`);
  const auth = 'Basic ' + Buffer.from(`${env.ATLASSIAN_EMAIL}:${env.ATLASSIAN_API_TOKEN}`).toString('base64');
  const call = async (method, path, body) => {
    const res = await fetch(site + path, { method, headers: { Authorization: auth, Accept: 'application/json', 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : {};
  };
  const pageUrl = {};
  for (const s of steps.filter((x) => x.kind === 'page')) {
    const r = await call(s.method, s.path, s.body);
    pageUrl[s.ref] = `${site}/wiki${r._links.webui}`;
    console.log(`page ${s.body.title} -> ${pageUrl[s.ref]}`);
  }
  for (const s of steps.filter((x) => x.kind === 'issue')) {
    const r = await call(s.method, s.path, s.body);
    if (s.transition) {
      const { transitions } = await call('GET', `/rest/api/3/issue/${r.key}/transitions`);
      const t = transitions.find((x) => x.name.toLowerCase() === s.transition.toLowerCase() || x.to?.name?.toLowerCase() === s.transition.toLowerCase());
      if (t) await call('POST', `/rest/api/3/issue/${r.key}/transitions`, { transition: { id: t.id } });
    }
    for (const c of s.comments) await call('POST', `/rest/api/3/issue/${r.key}/comment`, { body: adf(c) });
    if (s.remotePage && pageUrl[s.remotePage]) await call('POST', `/rest/api/3/issue/${r.key}/remotelink`, { object: { url: pageUrl[s.remotePage], title: 'Decision record' } });
    console.log(`issue ${r.key} ${s.body.fields.summary}`);
  }
  console.log('Seeded. Open the Jira project and select Apps > Precedent.');
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e.message); process.exit(1); });
