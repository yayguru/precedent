// Terminal demo: node scripts/demo-cli.mjs [issueKey|"question"]
import { pages, issues, NOW } from '../fixtures/northwind.js';
import { runPrecedent, healthSummary, checkWorkItem, findPrecedent } from '../src/core/index.js';

const a = runPrecedent({ pages, issues, now: NOW });
const arg = process.argv[2];
if (!arg) console.log(healthSummary(a, { top: 20 }));
else if (/^[A-Z]+-\d+$/.test(arg)) console.log(JSON.stringify(checkWorkItem(a, arg), null, 2));
else console.log(JSON.stringify(findPrecedent(a, arg), null, 2));
