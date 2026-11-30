// Copies the engine and the demo workspace into docs/ so GitHub Pages serves the exact same code
// that the Forge app runs. Re-run after changing src/core or fixtures.
import { cpSync, mkdirSync, rmSync } from 'node:fs';

rmSync('docs/core', { recursive: true, force: true });
mkdirSync('docs/core', { recursive: true });
mkdirSync('docs/data', { recursive: true });
cpSync('src/core', 'docs/core', { recursive: true });
cpSync('fixtures/northwind.js', 'docs/data/northwind.js');
console.log('web: docs/core + docs/data refreshed');
