require('dotenv').config();
const { Client } = require('pg');
(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  const r = await c.query(`select id, xml from "MovimentacaoFiscal" where status='ENVIADO' order by "updatedAt" desc limit 5`);
  const out = r.rows.map((row) => {
    const xml = String(row.xml || '');
    return {
      id: row.id,
      hasChNFSe: /<chNFSe>/i.test(xml),
      hasChaveAcesso: /chaveAcesso/i.test(xml),
      nNFSe: (xml.match(/<nNFSe>(\d+)<\/nNFSe>/i) || [])[1] || null,
      nDFSe: (xml.match(/<nDFSe>(\d+)<\/nDFSe>/i) || [])[1] || null,
      idDps: (xml.match(/<idDPS>([^<]+)<\/idDPS>/i) || [])[1] || null,
      chMatch: (xml.match(/\b(\d{56})\b/) || [])[1] || null,
    };
  });
  console.log(JSON.stringify(out, null, 2));
  await c.end();
})().catch(e => { console.error(e); process.exit(1); });
