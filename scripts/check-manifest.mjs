// Offline manifest check: official @forge/manifest schema validation + handler/export cross-check.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import YAML from 'yaml';

const require = createRequire(import.meta.url);
const { validate } = require('@forge/manifest');

const result = await validate(false, resolve('manifest.yml'));
for (const e of result.errors || []) console.log(`${e.level}: ${e.message}`);
if (!result.success) {
  console.error('manifest: FAILED official schema validation');
  process.exit(1);
}

const manifest = YAML.parse(readFileSync('manifest.yml', 'utf8'));
const src = readFileSync('src/index.js', 'utf8');
const exported = new Set([...src.matchAll(/export const (\w+)/g)].map((m) => m[1]));
const problems = [];
for (const fn of manifest.modules.function) {
  const [file, name] = fn.handler.split('.');
  if (file !== 'index') problems.push(`${fn.key}: unexpected handler file ${file}`);
  if (!exported.has(name)) problems.push(`${fn.key}: src/index.js does not export ${name}`);
}
const actionKeys = new Set(manifest.modules.action.map((a) => a.key));
for (const a of manifest.modules['rovo:agent'][0].actions) if (!actionKeys.has(a)) problems.push(`agent action ${a} missing`);
for (const t of manifest.modules['rovo:mcp'][0].tools) if (!actionKeys.has(t)) problems.push(`mcp tool ${t} missing`);
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`manifest: OK (official schema valid; ${manifest.modules.function.length} handlers, ${actionKeys.size} actions, ${manifest.modules['rovo:mcp'][0].tools.length} MCP tools)`);
