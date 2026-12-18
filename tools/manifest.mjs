// Writes web/manifest.json: a version number plus the sha256 of every game file.
// Run after changing anything in web/:   node tools/manifest.mjs        (version + 1)
//                                        node tools/manifest.mjs --keep (same version, refresh hashes)
// Installed apps download a new version only when this number goes up.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(import.meta.url), '..', '..', 'web');
const out = join(root, 'manifest.json');
const prev = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : { version: 0 };

const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    const rel = relative(root, p).split(sep).join('/');
    if (rel === 'manifest.json' || name.startsWith('.')) continue;
    const buf = readFileSync(p);
    files.push({ path: rel, size: buf.length, sha256: createHash('sha256').update(buf).digest('hex') });
  }
})(root);

const version = process.argv.includes('--keep') ? prev.version || 1 : (prev.version || 0) + 1;
writeFileSync(out, JSON.stringify({ version, minShell: 1, files }, null, 1) + '\n');
console.log(`manifest v${version}: ${files.length} files`);
