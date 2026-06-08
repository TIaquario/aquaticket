require('dotenv').config();
const { Client } = require('pg');
(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  const r = await c.query(`select id, "orderId", status, xml, "createdAt", "updatedAt" from "MovimentacaoFiscal" where status='ENVIADO' order by "updatedAt" desc`);
  const out = r.rows.map((row) => {
    const xml = String(row.xml || '');
    const infId = (xml.match(/<infNFSe\s+Id="NFS(\d{50})"/i) || [])[1] || null;
    const rawKey = (xml.match(/"chaveAcesso":"(\d{50})"/i) || [])[1] || null;
    const chave = infId || rawKey;
    const nNFSe = (xml.match(/<nNFSe>(\d+)<\/nNFSe>/i) || [])[1] || null;
    const nDFSe = (xml.match(/<nDFSe>(\d+)<\/nDFSe>/i) || [])[1] || null;
    return { id: row.id, orderId: row.orderId, createdAt: row.createdAt, updatedAt: row.updatedAt, chave, nNFSe, nDFSe };
  });
  console.log(JSON.stringify(out, null, 2));
  await c.end();
})().catch(e => { console.error(e); process.exit(1); });
