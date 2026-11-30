export * from './text.js';
export * from './decisions.js';
export * from './search.js';
export * from './analyze.js';
export * from './report.js';

import { parsePages } from './decisions.js';
import { analyze } from './analyze.js';

/** One-call helper: raw pages + normalised issues -> analysis. */
export function runPrecedent({ pages = [], issues = [], now } = {}) {
  return analyze({ decisions: parsePages(pages), issues, now });
}

/** Strip non-serialisable members (the search index) before sending to a UI. */
export function serialise(analysis) {
  const { index, ...rest } = analysis;
  return rest;
}
