/* eslint-disable no-console */
const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const TARGET_DIRS = ['src', 'pdv-frontend/src', 'site-publico/src'];
const FILE_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.css', '.md']);

const REPLACEMENTS = [
  ['Ã§', 'ç'],
  ['Ã£', 'ã'],
  ['Ã¡', 'á'],
  ['Ã©', 'é'],
  ['Ãª', 'ê'],
  ['Ã­', 'í'],
  ['Ã³', 'ó'],
  ['Ãµ', 'õ'],
  ['Ãº', 'ú'],
  ['Ã€', 'À'],
  ['Ã‰', 'É'],
  ['Ã“', 'Ó'],
  ['Ã”', 'Ô'],
  ['Ãš', 'Ú'],
  ['Ã‡', 'Ç'],
  ['Ãƒ', 'Ã'],
  ['Ã±', 'ñ'],
  ['Âº', 'º'],
  ['Âª', 'ª'],
  ['Â°', '°'],
  ['Â', ''],
  ['â€¢', '•'],
  ['â€“', '–'],
  ['â€”', '—'],
  ['â€˜', '‘'],
  ['â€™', '’'],
  ['â€œ', '“'],
  ['â€', '”'],
  ['â€¦', '…'],
  ['âœ…', '✅'],
  ['âŒ', '❌'],
  ['ðŸ’³', '💳'],
];

function walk(dir, out) {
  if (!fs.existsSync(dir)) return;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
      continue;
    }
    if (FILE_EXTS.has(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
}

function replaceAll(content) {
  let out = content;
  for (const [from, to] of REPLACEMENTS) {
    out = out.split(from).join(to);
  }
  return out;
}

const files = [];
for (const d of TARGET_DIRS) walk(path.join(ROOT, d), files);

let changed = 0;
for (const file of files) {
  const before = fs.readFileSync(file, 'utf8');
  const after = replaceAll(before);
  if (after !== before) {
    fs.writeFileSync(file, after, 'utf8');
    changed += 1;
    console.log(`corrigido: ${path.relative(ROOT, file)}`);
  }
}

console.log(`Concluído. Arquivos alterados: ${changed}`);
