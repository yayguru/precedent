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

// Forge deploys with webpack (libraryTarget: commonjs), not esbuild. Webpack 5 wraps
// CJS packages such as @forge/resolver as a namespace object; a default import compiled
// to `new out_namespaceObject()` throws at module load. If webpack is resolvable, bundle
// the backend the same way and require() the output so this cannot ship again.
try {
  const { default: webpack } = await import('webpack');
  const { createRequire } = await import('node:module');
  const { mkdtempSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const outDir = mkdtempSync(join(tmpdir(), 'precedent-webpack-'));
  await new Promise((resolve, reject) => {
    webpack({
      entry: { index: join(process.cwd(), 'src/index.js') },
      mode: 'production',
      target: 'node18',
      optimization: { minimize: false },
      devtool: false,
      output: { libraryTarget: 'commonjs', globalObject: 'this', filename: '[name].cjs', path: outDir },
      performance: false,
      module: { rules: [{ test: /\.m?js$/, resolve: { fullySpecified: false } }] },
    }, (err, stats) => {
      if (err) return reject(err);
      if (stats.hasErrors()) return reject(new Error(stats.toJson().errors.map((x) => x.message).join('\n')));
      resolve();
    });
  });
  const bundled = createRequire(import.meta.url)(join(outDir, 'index.cjs'));
  for (const k of ['handler', 'findPrecedentAction', 'checkWorkItemAction', 'decisionHealth', 'draftDecisionRecordAction', 'postPrecedentCommentAction']) {
    if (typeof bundled[k] !== 'function') throw new Error(`webpack bundle: ${k} is not a function`);
  }
  console.log('bundle: webpack CJS require OK (Forge-style bundle loads; handler + 5 actions)');
} catch (e) {
  failed = true;
  console.error(`bundle: webpack CJS require FAILED\n${(e && e.stack) || e}`);
}

process.exit(failed ? 1 : 0);
