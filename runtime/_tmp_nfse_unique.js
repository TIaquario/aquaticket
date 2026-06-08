require('dotenv').config();
const { Client } = require('pg');
(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  const r = await c.query(`select id, status, xml from "MovimentacaoFiscal" where status='ENVIADO' order by "updatedAt" desc`);
  const map = new Map();
  for (const row of r.rows) {
    const xml = String(row.xml || '');
    const chave = (xml.match(/<infNFSe\s+Id="NFS(\d{50})"/i) || [])[1] || (xml.match(/"chaveAcesso":"(\d{50})"/i) || [])[1] || null;
    const nNFSe = (xml.match(/<nNFSe>(\d+)<\/nNFSe>/i) || [])[1] || null;
    const nDFSe = (xml.match(/<nDFSe>(\d+)<\/nDFSe>/i) || [])[1] || null;
    if (chave && !map.has(chave)) map.set(chave, { chave, nNFSe, nDFSe, rows: [] });
    if (chave) map.get(chave).rows.push({ id: row.id, status: row.status });
  }
  console.log(JSON.stringify(Array.from(map.values()), null, 2));
  await c.end();
})().catch(e => { console.error(e); process.exit(1); });
