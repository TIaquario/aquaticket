require('dotenv').config();
const { Client } = require('pg');
(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  const r = await c.query(`select id, status, "createdAt", "updatedAt", coalesce(xml,'') as xml from "MovimentacaoFiscal" where xml is not null order by "createdAt" desc limit 20`);
  const mapped = r.rows.map((row) => {
    const xml = String(row.xml || '');
    const keyMatch = xml.match(/\b(\d{56})\b/);
    const ndfse = (xml.match(/<nNFSe>(\d+)<\/nNFSe>/i) || [])[1] || null;
    return { id: row.id, status: row.status, createdAt: row.createdAt, updatedAt: row.updatedAt, chave: keyMatch ? keyMatch[1] : null, nNFSe: ndfse };
  });
  console.log(JSON.stringify(mapped, null, 2));
  await c.end();
})().catch(e => { console.error(e); process.exit(1); });
