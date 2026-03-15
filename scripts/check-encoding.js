/* eslint-disable no-console */
const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const TARGET_DIRS = ['src', 'pdv-frontend/src', 'site-publico/src'];
const FILE_EXTS = new Set(['.ts', '.tsx', '.js', '.jsx', '.css', '.md']);
const BAD_PATTERNS = [
  /Ã§/g,
  /Ã£/g,
  /Ã¡/g,
  /Ã©/g,
  /Ãª/g,
  /Ã­/g,
  /Ã³/g,
  /Ãº/g,
  /Ã€/g,
  /Ã‰/g,
  /Ã“/g,
  /Ã”/g,
  /Ãš/g,
  /Ãƒ/g,
  /Â£/g,
  /Âº/g,
  /Âª/g,
  /Â /g,
  /â€¢/g,
  /â€“/g,
  /â€™/g,
  /\uFFFD/g,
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

function lineAndColumn(text, index) {
  const before = text.slice(0, index);
  const line = before.split('\n').length;
  const col = before.length - before.lastIndexOf('\n');
  return { line, col };
}

const files = [];
for (const d of TARGET_DIRS) walk(path.join(ROOT, d), files);

const issues = [];
for (const file of files) {
  const content = fs.readFileSync(file, 'utf8');
  for (const pattern of BAD_PATTERNS) {
    pattern.lastIndex = 0;
    let match;
    while ((match = pattern.exec(content)) !== null) {
      const { line, col } = lineAndColumn(content, match.index);
      issues.push({
        file: path.relative(ROOT, file),
        line,
        col,
        snippet: match[0],
      });
    }
  }
}

if (issues.length > 0) {
  console.error('Foram encontrados possíveis textos corrompidos (encoding):');
  for (const item of issues.slice(0, 200)) {
    console.error(`- ${item.file}:${item.line}:${item.col} -> "${item.snippet}"`);
  }
  if (issues.length > 200) {
    console.error(`... e mais ${issues.length - 200} ocorrência(s).`);
  }
  process.exit(1);
}

console.log('Encoding OK: nenhuma sequência corrompida encontrada.');
