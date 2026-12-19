// Dictionary test: node test/i18n.test.mjs
//  1) no empty texts in js/lang/en.js;
//  2) every key used in the code as t('…'), tn('…') or data-i18n="…" exists in the dictionary.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const en = (await import('../js/lang/en.js')).default;
const errors = [];
for (const [k, v] of Object.entries(en)) if (!String(v).trim()) errors.push(`empty text: ${k}`);

const files = [];
const walk = d => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) { if (f !== 'lang') walk(p); } else if (/\.(js|html)$/.test(f)) files.push(p); } };
walk(join(root, 'js'));
for (const f of readdirSync(root)) if (f.endsWith('.html')) files.push(join(root, f));
let used = 0;
for (const f of files) {
  const src = readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, ''); // without comments (they hold examples)
  for (const m of src.matchAll(/\b(t|tn|tr|trn)\(\s*'([\w.-]+)'/g)) {
    used++;
    const keys = m[1] === 'tn' || m[1] === 'trn' ? [m[2] + '.one', m[2] + '.other'] : [m[2]];
    for (const k of keys) if (!(k in en)) errors.push(`${f.slice(root.length + 1)} uses a key that doesn't exist: ${k}`);
  }
  for (const m of src.matchAll(/data-i18n(?:-title|-aria)?="([\w.-]+)"/g)) { used++; if (!(m[1] in en)) errors.push(`${f.slice(root.length + 1)} uses a key that doesn't exist: ${m[1]}`); }
}

if (errors.length) { console.error(errors.join('\n')); console.error(`\n✗ ${errors.length} problems`); process.exit(1); }
console.log(`✓ ${Object.keys(en).length} texts; ${used} uses in the code, all exist.`);
