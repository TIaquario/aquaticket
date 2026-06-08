require('dotenv').config();
const { Client } = require('pg');
(async () => {
  const c = new Client({ connectionString: process.env.DATABASE_URL });
  await c.connect();
  const r = await c.query(`select id, "orderId", status, left(coalesce(xml,''),400) as xml_snip, left(coalesce("errorLog",''),300) as err, "createdAt", "updatedAt" from "MovimentacaoFiscal" order by "createdAt" desc limit 15`);
  console.log(JSON.stringify(r.rows, null, 2));
  await c.end();
})().catch(e => { console.error(e); process.exit(1); });
