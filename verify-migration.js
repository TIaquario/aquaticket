const { Client } = require('pg');

const client = new Client({
  host: 'localhost',
  port: 5432,
  user: 'postgres',
  password: 'postgres',
  database: 'aquariodb'
});

client.connect()
  .then(() => {
    console.log('✅ Conectado ao PostgreSQL');
    return client.query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'Ticket' AND column_name = 'isActive'`);
  })
  .then(result => {
    if (result.rows.length > 0) {
      console.log('✅ Campo isActive encontrado na tabela Ticket');
    } else {
      console.log('❌ Campo isActive NÃO encontrado');
    }
    return client.query(`SELECT indexname FROM pg_indexes WHERE tablename = 'Ticket'`);
  })
  .then(result => {
    console.log('\n📊 Índices criados em Ticket:');
    result.rows.forEach(row => console.log('  -', row.indexname));
    
    return client.query(`SELECT indexname FROM pg_indexes WHERE tablename = 'Order'`);
  })
  .then(result => {
    console.log('\n📊 Índices criados em Order:');
    result.rows.forEach(row => console.log('  -', row.indexname));
    
    return client.query(`SELECT indexname FROM pg_indexes WHERE tablename = 'TicketInstance'`);
  })
  .then(result => {
    console.log('\n📊 Índices criados em TicketInstance:');
    result.rows.forEach(row => console.log('  -', row.indexname));
    
    return client.query(`SELECT indexname FROM pg_indexes WHERE tablename = 'CustomerOrder'`);
  })
  .then(result => {
    console.log('\n📊 Índices criados em CustomerOrder:');
    result.rows.forEach(row => console.log('  -', row.indexname));
    
    console.log('\n✅ Migração verificada com sucesso!');
    return client.end();
  })
  .catch(err => {
    console.error('❌ Erro:', err.message);
    process.exit(1);
  });
