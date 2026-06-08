const fs = require('fs');
const path = require('path');

const runtimeDir = __dirname;
const inputPath = path.join(runtimeDir, 'pagbank-homolog-end2end.jsonl');
const outputPath = path.join(runtimeDir, 'PAGBANK_HOMOLOGACAO_END2END.txt');
const orderRefArg = process.argv[2] ? String(process.argv[2]).trim() : '';

if (!fs.existsSync(inputPath)) {
  console.error(`Arquivo nao encontrado: ${inputPath}`);
  process.exit(1);
}

const lines = fs
  .readFileSync(inputPath, 'utf8')
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter(Boolean);

const entries = lines
  .map((line) => {
    const firstBrace = line.indexOf('{');
    if (firstBrace < 0) return null;
    const ts = line.slice(0, firstBrace).trim();
    const rawJson = line.slice(firstBrace);
    try {
      const payload = JSON.parse(rawJson);
      return { ts, ...payload };
    } catch {
      return null;
    }
  })
  .filter(Boolean);

const scope = orderRefArg
  ? entries.filter((e) => String(e.orderRef || '') === orderRefArg)
  : entries.slice(-300);

if (scope.length === 0) {
  console.error(`Nenhum log encontrado para orderRef=${orderRefArg || '(ultimo bloco)'}`);
  process.exit(1);
}

const grouped = new Map();
for (const e of scope) {
  const key = String(e.orderRef || 'sem_order_ref');
  if (!grouped.has(key)) grouped.set(key, []);
  grouped.get(key).push(e);
}

const out = [];
out.push('PAGBANK - LOGS END-TO-END (SANDBOX)');
out.push(`Gerado em: ${new Date().toISOString()}`);
out.push(`Fonte: ${inputPath}`);
out.push('');
out.push('Formato solicitado: Request + Response (com trilha de tokenizacao ate CARD_ID).');
out.push('');

for (const [orderRef, events] of grouped.entries()) {
  out.push('==================================================');
  out.push(`ORDER REF: ${orderRef}`);
  out.push('');
  for (const event of events) {
    const stage = String(event.stage || '');
    const method = String(event.method || '');
    const url = String(event.url || '');
    const status = event.status != null ? String(event.status) : '';
    const marker = stage.includes('.request') ? 'REQUEST' : stage.includes('.response') ? 'RESPONSE' : 'EVENT';
    out.push(`[${marker}] ${stage}`);
    if (method) out.push(`Method: ${method}`);
    if (url) out.push(`URL: ${url}`);
    if (status) out.push(`Status: ${status}`);
    out.push(`Timestamp: ${event.ts || ''}`);
    if (event.body !== undefined) {
      out.push(JSON.stringify(event.body, null, 2));
    }
    out.push('');
  }
}

fs.writeFileSync(outputPath, out.join('\n'), 'utf8');
console.log(`Arquivo gerado: ${outputPath}`);
