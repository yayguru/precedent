// Bundles the backend and both UI Kit frontends with esbuild to prove every import resolves
// (including named exports from @forge/react) without needing a Forge login.
import { build } from 'esbuild';

const common = { bundle: true, write: false, logLevel: 'silent', jsx: 'automatic', loader: { '.js': 'jsx', '.jsx': 'jsx' } };
const targets = [
  { entryPoints: ['src/index.js'], platform: 'node', format: 'esm', ...common },
  { entryPoints: ['src/frontend/project.jsx'], platform: 'browser', format: 'esm', ...common },
  { entryPoints: ['src/frontend/issue.jsx'], platform: 'browser', format: 'esm', ...common },
];
let failed = false;
for (const t of targets) {
  try {
    const r = await build(t);
    const kb = Math.round(r.outputFiles[0].contents.length / 1024);
    const warn = r.warnings.filter((w) => /No matching export|could not be resolved/i.test(w.text));
    if (warn.length) throw new Error(warn.map((w) => w.text).join('\n'));
    console.log(`bundle: ${t.entryPoints[0]} OK (${kb} KB)`);
  } catch (e) {
    failed = true;
    console.error(`bundle: ${t.entryPoints[0]} FAILED\n${e.message}`);
  }
}
process.exit(failed ? 1 : 0);
