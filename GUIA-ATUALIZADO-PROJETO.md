# GUIA ATUALIZADO DO PROJETO AQUATICKET

Data de referencia: 2026-03-07
Fonte de verdade usada: codigo do repositorio (`src/`, `prisma/`, `package.json`)

## 1. Visao geral
AquaTicket e um sistema de bilheteria com operacao presencial e online.

Blocos principais:
- Backend API + regras de negocio (Fastify + TypeScript)
- PDV/Admin (`pdv-frontend`)
- Site publico (e-commerce) (`site-publico`)
- Banco PostgreSQL (Prisma)
- Redis + BullMQ (fila/tempo real)
- Worker fiscal assincorno

## 2. Arquitetura atual (real)
- Backend principal: `src/server.ts`
- Rotas do site publico: `src/routes/public.routes.ts`
- Rotas de configuracao: `src/routes/settings.routes.ts`
- Worker fiscal: `src/workers/fiscal.worker.ts`
- Fila BullMQ: `src/lib/queue.ts`
- ORM/schema: `prisma/schema.prisma`

Stack atual detectada:
- Backend: Fastify 5, Prisma 5, BullMQ 5, Redis, Socket.IO, TypeScript
- PDV e Site publico: React 19 + Vite 7 + TypeScript
- Banco: PostgreSQL

## 3. Portas e servicos
Padrao de desenvolvimento:
- Backend: `http://127.0.0.1:3000`
- PDV/Admin: `http://127.0.0.1:5173`
- Site publico: `http://127.0.0.1:5174`
- Redis: `127.0.0.1:6379`

No `docker-compose.yml`:
- Postgres container exposto em `5433` no host (`5432` interno)
- Redis exposto em `6379`

## 4. Pre-requisitos
- Node.js 18+
- npm
- PostgreSQL (local ou Docker)
- Redis (local ou Docker)

## 5. Setup confiavel (passo a passo)
### 5.1 Instalar dependencias
Na raiz:
```bash
npm install
```

Frontends:
```bash
cd pdv-frontend && npm install && cd ..
cd site-publico && npm install && cd ..
```

### 5.2 Subir banco e Redis (opcao Docker)
```bash
docker compose up -d postgres redis
```

### 5.3 Criar `.env` na raiz
Variaveis minimas recomendadas para rodar:
```env
DATABASE_URL="postgresql://postgres:SUA_SENHA@localhost:5433/SEU_BANCO?schema=public"
JWT_SECRET="troque-esta-chave"
REDIS_HOST=localhost
REDIS_PORT=6379
PORT=3000
HOST=0.0.0.0

# Fluxos online
SITE_PUBLIC_API_KEY="aqua_chave_interna_site_publico"

# Modos de pagamento em desenvolvimento
TEF_MODE=mock
PIX_MODE=mock
```

Observacoes:
- `DATABASE_URL` e obrigatoria para Prisma.
- Sem `SITE_PUBLIC_API_KEY`, `POST /api/public/purchase` retorna erro `503`.

### 5.4 Aplicar schema/migrations e seed
Opcao recomendada:
```bash
npx prisma migrate deploy
npm run db:seed
```

Opcao de desenvolvimento rapido (sem migrations):
```bash
npx prisma db push
npm run db:seed
```

### 5.5 Rodar servicos
Terminal 1 (backend):
```bash
npm run dev
```

Terminal 2 (worker fiscal):
```bash
npm run dev-worker
```

Terminal 3 (worker de banco, quando necessario):
```bash
npm run dev-worker-db
```

Terminal 4 (PDV/Admin):
```bash
cd pdv-frontend
npm run dev
```

Terminal 5 (Site publico):
```bash
cd site-publico
npm run dev
```

## 6. Validacao rapida de funcionamento
- Health publico:
  - `GET /api/public/health`
- Lista de ingressos publica:
  - `GET /api/public/tickets`
- Login interno:
  - `POST /login`
- Sessao interna:
  - `GET /me` (com Bearer token)

## 7. Modulos principais (estado atual)
### 7.1 Autenticacao e autorizacao
- JWT interno com roles `ADMIN`, `CASHIER`, `GATE`
- JWT cliente para area publica
- Middleware interno: `src/middleware/auth.ts`
- Middleware cliente: `src/middleware/customerAuth.ts`

### 7.2 Vendas PDV
- Criacao de pedidos: `POST /orders`
- Reimpressao, cancelamento, cancelamento parcial
- Fechamento de caixa e movimentacoes

### 7.3 Site publico / e-commerce
- Cadastro/login de cliente
- Compra autenticada em `POST /api/public/purchase`
- Requer JWT cliente + API key interna (`SITE_PUBLIC_API_KEY` ou header `x-api-key`)

### 7.4 Pagamentos
- Rotas em `/payment/*`
- Fluxo de iniciacao/status/cancelamento
- PIX webhook em `POST /payment/pix/webhook`
- Providers reais e mock coexistem (config por env)

### 7.5 Portaria e acesso
- Validacao de ingresso: `POST /check-in`
- Integracao com controle de acesso/catraca e cache Redis

### 7.6 Catraca (conexao e configuracao)
Arquivos de referencia no codigo:
- `src/services/hardware/CatracaService.ts`
- `src/services/hardware/CatracaMonitorServer.ts`
- `INTEGRACAO-CATRACA.md` (visao de hardware/implantacao)

Modos de operacao da catraca (`CATRACA_MODE`):
- `disabled`: nao envia comando para catraca
- `mock`: simula liberacao sem conectar no hardware
- `real`: conecta via TCP no IP/porta da catraca

Variaveis principais (minimo para operar):
- `CATRACA_ENABLED=true|false`
- `CATRACA_MODE=disabled|mock|real`
- `CATRACA_IP=<ip_da_catraca>` (obrigatorio em `real`)
- `CATRACA_PORT=<porta_tcp>` (default no codigo: `9600`)
- `CATRACA_PROTOCOL=text|binary4access` (default: `text`)
- `CATRACA_TIMEOUT_MS=1500`
- `CATRACA_CONNECT_TIMEOUT_MS=1200`
- `CATRACA_BLOCK_ON_FAIL=true|false`

Variaveis importantes de protocolo:
- `CATRACA_RELEASE_PAYLOAD_TEMPLATE` (default: `LIBERAR|{{ticketInstanceId}}|{{qrCodeToken}}`)
- `CATRACA_APPEND_NEWLINE=true|false` (default: `true`)
- `CATRACA_EXPECT_RESPONSE_CONTAINS=<texto>` (opcional para validar resposta)
- `CATRACA_BINARY_RELEASE_HEX=<hex>` (quando `CATRACA_PROTOCOL=binary4access`)
- `CATRACA_BINARY_PING_HEX=<hex>` (opcional para teste de conexao)

Exemplo rapido `.env` (modo mock):
```env
CATRACA_ENABLED=true
CATRACA_MODE=mock
CATRACA_BLOCK_ON_FAIL=false
```

Exemplo rapido `.env` (modo real TCP texto):
```env
CATRACA_ENABLED=true
CATRACA_MODE=real
CATRACA_PROTOCOL=text
CATRACA_IP=192.168.1.50
CATRACA_PORT=9600
CATRACA_RELEASE_PAYLOAD_TEMPLATE=LIBERAR|{{ticketInstanceId}}|{{qrCodeToken}}
CATRACA_TIMEOUT_MS=1500
CATRACA_CONNECT_TIMEOUT_MS=1200
CATRACA_BLOCK_ON_FAIL=true
```

Comportamento no check-in (`POST /check-in`):
- se a catraca falhar e `CATRACA_BLOCK_ON_FAIL=true`: API retorna erro `502` e nao conclui check-in
- se a catraca falhar e `CATRACA_BLOCK_ON_FAIL=false`: check-in conclui e retorna aviso de falha da catraca

Endpoints uteis para teste/diagnostico:
- `GET /catraca/status` (ADMIN): status consolidado da integracao
- `POST /catraca/test-connect` (ADMIN): teste de conectividade TCP
- `POST /catraca/test-release` (ADMIN): envia comando manual de liberacao
- `POST /catraca/test-raw-hex` (ADMIN): depuracao com payload hexadecimal
- `GET /catraca/monitor/events` (GATE): eventos recentes do monitor

#### Monitor TCP da catraca (opcional)
O monitor permite receber eventos TCP da catraca e encaminhar para o fluxo de `POST /check-in`.

Variaveis principais do monitor:
- `CATRACA_MONITOR_ENABLED=true|false`
- `CATRACA_MONITOR_MODE=passive|active|hybrid`
- `CATRACA_MONITOR_PROTOCOL=line|4access`
- `CATRACA_MONITOR_HOST=0.0.0.0`
- `CATRACA_MONITOR_PORT=21041`
- `CATRACA_MONITOR_FALLBACK_PORT=<porta_opcional>`
- `CATRACA_MONITOR_ACTIVE_HOST=<ip_catraca>`
- `CATRACA_MONITOR_ACTIVE_PORT=<porta_catraca>`
- `CATRACA_MONITOR_PROFILE=alianza_pne` (preset opcional)

Exemplo minimo (monitor passive):
```env
CATRACA_MONITOR_ENABLED=true
CATRACA_MONITOR_MODE=passive
CATRACA_MONITOR_PROTOCOL=line
CATRACA_MONITOR_HOST=0.0.0.0
CATRACA_MONITOR_PORT=21041
```

### 7.7 Fiscal
- Worker processa fila `fiscalQueue`
- Persistencia de movimentacao fiscal
- Logica separa cenarios de ingressos/servicos vs NFC-e

### 7.8 Financeiro e relatorios
- Modulo financeiro amplo em `src/server.ts` (`/financeiro/*`)
- Relatorios classicos e avancados (`/reports/advanced/*`)
- Exportacoes CSV/PDF/XLSX

## 8. Endpoints chave (para onboarding)
Publico:
- `GET /api/public/health`
- `GET /api/public/tickets`
- `POST /api/public/auth/register`
- `POST /api/public/auth/login`
- `POST /api/public/purchase`
- `GET /api/public/orders`

Interno:
- `POST /login`
- `GET /me`
- `POST /orders`
- `GET /orders/recent`
- `POST /orders/:id/cancel`
- `POST /check-in`
- `POST /payment/initiate`
- `GET /payment/status/:transactionId`
- `GET /tickets/config`
- `GET /queues/health`

## 9. Scripts reais (raiz)
Principais scripts no `package.json`:
- `npm run dev` -> backend
- `npm run dev-worker` -> worker fiscal
- `npm run dev-worker-db` -> worker de banco
- `npm run db:seed` -> seed de dados
- `npm run typecheck` -> checagem TS

Scripts auxiliares de homologacao e servicos locais tambem existem (`scripts/*.cmd`, `scripts/release.ps1`).

## 10. Credenciais e usuarios
Nao existe uma unica credencial padrao garantida por todos os fluxos legados.
Use um destes caminhos:
- Rodar `npm run db:seed` (cria usuario operador de seed)
- Rodar `node reset-admin.js` (cria/atualiza admin `admin@aquario.com` com senha `admin123`)
- Listar usuarios com `npx ts-node list-users.ts`

## 11. Divergencias encontradas na documentacao legada
Ao analisar os arquivos antigos, ha pontos desatualizados:
- Referencias a scripts/arquivos que nao existem no repo atual (`create-admin.js`, `create-database.js`, `.env.example`)
- Parte dos READMEs ainda descreve estrutura antiga
- Alguns nomes de arquivo de worker mudaram em docs antigas

Recomendacao:
- Tratar este arquivo como guia de entrada principal.
- Atualizar gradualmente docs legadas para apontarem para este guia.

## 12. Proximo passo recomendado
Padronizar um unico `README.md` na raiz com:
- link para este guia
- setup curto (5 comandos)
- mapa de modulos
- politica de versao/changelog

## 13. Governanca de documentacao
- Documentos oficiais atuais estao em `DOCUMENTACAO-OFICIAL.md`.
- Documentacao historica/desatualizada foi movida para `docs/legado/`.
- Ao alterar comportamento real do sistema, atualize este guia no mesmo PR.
