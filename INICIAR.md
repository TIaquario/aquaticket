# Script de Inicialização do AquaTicket

## Passo 1: Iniciar o Redis
Execute o Redis em um terminal separado (Docker recomendado):
```bash
docker run -d -p 6379:6379 --name aquaticket-redis redis:alpine
```

## Passo 2: Configurar o Redis
Execute o script de configuração:
```bash
npx tsx setup-redis.ts
```

## Passo 3: Iniciar o Backend
Em um terminal, execute:
```bash
npm run dev
```

Aguarde até ver a mensagem: "Servidor escutando na porta 3000"

## Passo 4: Iniciar os Workers (opcional para desenvolvimento)
Em terminais separados:

**Database Worker:**
```bash
npx tsx src/workers/database.worker.ts
```

**Fiscal Worker:**
```bash
npx tsx src/workers/fiscal.worker.ts
```

## Passo 5: Iniciar o Frontend
Em um terminal separado:
```bash
cd pdv-frontend
npm run dev
```

## Verificação
Acesse:
- PDV: http://localhost:5173
- Dashboard: http://localhost:5173/admin
- API Health: http://localhost:3000/ticket-categories

## Troubleshooting

### Erro 404 nas rotas do dashboard
1. Certifique-se de que o backend está rodando
2. Reinicie o servidor backend (Ctrl+C e depois `npm run dev`)
3. Verifique se há erros no console do backend

### Redis Connection Error
1. Verifique se o Redis está rodando:
   ```bash
   docker ps
   ```
2. Teste a conexão:
   ```bash
   docker exec -it aquaticket-redis redis-cli ping
   ```
   Deve retornar: PONG

### PostgreSQL Error
1. Verifique se o banco está rodando
2. Execute as migrations:
   ```bash
   npx prisma migrate deploy
   ```
3. Execute o seed:
   ```bash
   npx prisma db seed
   ```

### Frontend não carrega
1. Limpe o cache:
   ```bash
   cd pdv-frontend
   rm -rf node_modules/.vite
   npm run dev
   ```
