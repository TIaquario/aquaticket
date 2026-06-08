require('dotenv').config();
const { Client } = require('pg');
(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  const r = await c.query(`select id, status, xml from "MovimentacaoFiscal" where status='ENVIADO' order by "updatedAt" desc limit 3`);
  for (const row of r.rows) {
    const xml = String(row.xml || '');
    console.log('---ID=' + row.id + ' LEN=' + xml.length + '---');
    console.log(xml.slice(0, 2500));
  }
  await c.end();
})().catch(e => { console.error(e); process.exit(1); });
