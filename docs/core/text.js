// Text utilities shared by the Forge backend and the static web demo.
// Pure functions only: no Forge, no Node built-ins, so the same file runs in a browser.

const STOP = new Set(
  ('a an and are as at be by for from has have in is it its of on or that the this to was were will with we our ' +
    'should would could can may might must not no do does did done use using used into over under than then there ' +
    'these those they them their you your i me my he she his her so if but about after before also all any each ' +
    'which who what when where why how via per up out new add adds added make makes need needs only just more most ' +
    'other same such very too us let lets get gets go going one two').split(/\s+/)
);

/** Flatten an Atlassian Document Format node (or plain string) to text. */
export function adfToText(node) {
  if (node == null) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(adfToText).join('');
  const t = node.type;
  if (t === 'text') return node.text || '';
  if (t === 'hardBreak') return '\n';
  if (t === 'mention') return node.attrs?.text || '';
  if (t === 'inlineCard' || t === 'blockCard') return ` ${node.attrs?.url || ''} `;
  if (t === 'emoji') return node.attrs?.text || '';
  const inner = adfToText(node.content || []);
  const block = ['paragraph', 'heading', 'listItem', 'decisionItem', 'taskItem', 'codeBlock', 'blockquote', 'tableRow', 'panel'];
  return block.includes(t) ? inner + '\n' : inner;
}

/** Collect link URLs (marks + cards) from ADF. */
export function adfLinks(node, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    node.forEach((n) => adfLinks(n, out));
    return out;
  }
  if ((node.type === 'inlineCard' || node.type === 'blockCard') && node.attrs?.url) out.push(node.attrs.url);
  for (const m of node.marks || []) if (m.type === 'link' && m.attrs?.href) out.push(m.attrs.href);
  if (node.content) adfLinks(node.content, out);
  return out;
}

/**
 * Turn ADF into a flat list of blocks: {kind:'heading'|'para'|'item'|'decision', level?, text, state?}
 * Plain strings / markdown are also accepted (lines starting with # are headings, -/* are items).
 */
export function toBlocks(doc) {
  const blocks = [];
  if (typeof doc === 'string') {
    for (const raw of doc.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) continue;
      let m;
      if ((m = line.match(/^(#{1,6})\s+(.*)$/))) blocks.push({ kind: 'heading', level: m[1].length, text: m[2].trim() });
      else if ((m = line.match(/^\[(x| |\?)\]\s+(.*)$/i)))
        blocks.push({ kind: 'decision', state: m[1].toLowerCase() === 'x' ? 'DECIDED' : 'UNDECIDED', text: m[2].trim() });
      else if ((m = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)$/))) blocks.push({ kind: 'item', text: m[1].trim() });
      else blocks.push({ kind: 'para', text: line });
    }
    return blocks;
  }
  const walk = (n) => {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) return n.forEach(walk);
    switch (n.type) {
      case 'heading':
        blocks.push({ kind: 'heading', level: n.attrs?.level || 1, text: adfToText(n.content).trim() });
        return;
      case 'paragraph': {
        const text = adfToText(n.content).trim();
        if (text) blocks.push({ kind: 'para', text });
        return;
      }
      case 'listItem': {
        // first paragraph is the item text; nested lists recurse
        const [first, ...rest] = n.content || [];
        const text = adfToText(first).trim();
        if (text) blocks.push({ kind: 'item', text });
        rest.forEach(walk);
        return;
      }
      case 'decisionItem':
        blocks.push({ kind: 'decision', state: n.attrs?.state || 'DECIDED', localId: n.attrs?.localId, text: adfToText(n.content).trim() });
        return;
      default:
        if (n.content) walk(n.content);
    }
  };
  walk(doc);
  return blocks;
}

/** Very small suffix stemmer: good enough to match "caching"/"cache", "migrations"/"migrate". */
export function stem(w) {
  if (w.length <= 3) return w;
  return w
    .replace(/(ations?|ings?|ers?|ed|es|ly|ment|s)$/, '')
    .replace(/(e)$/, '') || w;
}

export function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .split(/[^a-z0-9+#.]+/)
    .map((w) => w.replace(/^\.+|\.+$/g, ''))
    .filter((w) => w.length > 1 && !STOP.has(w) && !/^\d+$/.test(w))
    .map(stem);
}

export const ISSUE_KEY_RE = /\b([A-Z][A-Z0-9]{1,9}-\d{1,6})\b/g;

export function issueKeysIn(text) {
  return [...new Set([...String(text || '').matchAll(ISSUE_KEY_RE)].map((m) => m[1]))];
}

/** Confluence page ids referenced by URLs like /wiki/spaces/X/pages/12345/Title or ?pageId=12345 */
export function pageIdsIn(text) {
  const s = String(text || '');
  const ids = new Set();
  for (const m of s.matchAll(/\/pages\/(\d{3,})/g)) ids.add(m[1]);
  for (const m of s.matchAll(/pageId=(\d{3,})/g)) ids.add(m[1]);
  return [...ids];
}

export function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Normalise an option label ("Postgres (managed)") to a match phrase ("postgres"). */
export function optionPhrase(label) {
  return String(label || '')
    .replace(/\(.*?\)/g, ' ')
    .replace(/^(option\s*[a-z0-9]+\s*[:.-]\s*)/i, '')
    .replace(/^(use|adopt|keep|build|buy|go with|stay on|move to|migrate to)\s+/i, '')
    .split(/\s+[-–—:]\s+|[,;]/)[0]
    .trim()
    .toLowerCase();
}
