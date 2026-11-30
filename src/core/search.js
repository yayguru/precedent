// Tiny TF-IDF index (no deps) used for "find precedent" search and topical linking.
import { tokenize } from './text.js';

export class TfIdf {
  constructor(docs) {
    // docs: [{id, text}]
    this.docs = docs.map((d) => ({ id: d.id, tf: termFreq(tokenize(d.text)) }));
    const df = new Map();
    for (const d of this.docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) || 0) + 1);
    const n = this.docs.length || 1;
    this.idf = new Map([...df].map(([t, c]) => [t, Math.log(1 + n / c)]));
    for (const d of this.docs) d.vec = this.weigh(d.tf);
  }
  weigh(tf) {
    const v = new Map();
    let norm = 0;
    for (const [t, c] of tf) {
      const w = (1 + Math.log(c)) * (this.idf.get(t) || Math.log(1 + (this.docs.length || 1)));
      v.set(t, w);
      norm += w * w;
    }
    norm = Math.sqrt(norm) || 1;
    for (const [t, w] of v) v.set(t, w / norm);
    return v;
  }
  query(text, { limit = 5, min = 0.05 } = {}) {
    const q = this.weigh(termFreq(tokenize(text)));
    return this.docs
      .map((d) => ({ id: d.id, score: cosine(q, d.vec) }))
      .filter((r) => r.score >= min)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit);
  }
}

function termFreq(tokens) {
  const m = new Map();
  for (const t of tokens) m.set(t, (m.get(t) || 0) + 1);
  return m;
}

export function cosine(a, b) {
  let s = 0;
  const [small, big] = a.size < b.size ? [a, b] : [b, a];
  for (const [t, w] of small) {
    const o = big.get(t);
    if (o) s += w * o;
  }
  return s;
}
