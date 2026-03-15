# 📚 Documentação Completa - AquaTicket

## Índice

1. [Visão Geral](#visão-geral)
2. [Arquitetura do Sistema](#arquitetura-do-sistema)
3. [Guia de Instalação](#guia-de-instalação)
4. [Configuração](#configuração)
5. [Módulos do Sistema](#módulos-do-sistema)
6. [API Reference](#api-reference)
7. [Banco de Dados](#banco-de-dados)
8. [Sistema de Pagamentos](#sistema-de-pagamentos)
9. [Sistema Fiscal](#sistema-fiscal)
10. [Segurança](#segurança)
11. [Deploy em Produção](#deploy-em-produção)
12. [Troubleshooting](#troubleshooting)
13. [FAQ](#faq)

---

## Visão Geral

### O que é o AquaTicket?

AquaTicket é um sistema ERP completo desenvolvido especificamente para gestão de vendas de ingressos do Aquário de Ubatuba. O sistema integra:

- **PDV Físico** - Ponto de venda com integração TEF
- **E-commerce** - Site público para vendas online
- **Gestão Fiscal** - Emissão automática de NFC-e e NFS-e
- **Controle de Acesso** - Validação de QR Codes na entrada
- **Relatórios** - Dashboard e relatórios avançados

### Tecnologias Utilizadas

**Backend:**
- Node.js 18+ com TypeScript
- Fastify (framework web)
- Prisma ORM (PostgreSQL)
- Redis (cache e filas)
- BullMQ (processamento assíncrono)

**Frontend:**
- React 18 com TypeScript
- Vite (build tool)
- Tailwind CSS
- React Router

**Infraestrutura:**
- PostgreSQL 15
- Redis 7
- Docker (opcional)

---

## Arquitetura do Sistema

### Diagrama de Componentes

```
┌─────────────────────────────────────────────────────────────┐
│                     CAMADA DE APRESENTAÇÃO                   │
├────────────────────────┬────────────────────────────────────┤
│   PDV Frontend         │   Site Público (E-commerce)        │
│   (React + Vite)       │   (React + Vite)                   │
│   Porta: 5173          │   Porta: 5174                      │
└────────────┬───────────┴──────────────┬─────────────────────┘
             │                          │
             └──────────┬───────────────┘
                        │ HTTP/REST
             ┌──────────▼──────────────────────────────────────┐
             │         BACKEND API (Fastify)                   │
             │         Porta: 3000                             │
             │  ┌──────────────────────────────────────┐      │
             │  │  Rotas Públicas   │  Rotas Protegidas│      │
             │  │  /api/ecommerce   │  /orders         │      │
             │  │  /access          │  /tickets        │      │
             │  └──────────────────────────────────────┘      │
             └─────────┬─────────────┬─────────────┬──────────┘
                       │             │             │
        ┌──────────────▼──┐  ┌──────▼──────┐  ┌──▼──────────┐
        │   PostgreSQL    │  │    Redis    │  │  Worker     │
        │   (Dados)       │  │   (Cache)   │  │  Fiscal     │
        │   Porta: 5432   │  │  Porta:6379 │  │  (BullMQ)   │
        └─────────────────┘  └─────────────┘  └─────────────┘
```

### Fluxo de Dados

1. **Venda no PDV:**
   ```
   PDV → POST /orders → Validação → PostgreSQL → 
   Fila Fiscal → Worker → Emissão NFC-e → Cache Redis
   ```

2. **Venda Online:**
   ```
   Site → POST /api/public/purchase → Validação → 
   Criação Order → Fila Fiscal → Email Confirmação
   ```

3. **Controle de Acesso:**
   ```
   QR Code Scan → POST /check-in → 
   Verifica Redis → Atualiza Contador → PostgreSQL
   ```

---

## Guia de Instalação

### Requisitos do Sistema

**Hardware Mínimo:**
- CPU: 4 cores
- RAM: 8GB
- Disco: 50GB SSD

**Software:**
- Windows 10/11 ou Linux (Ubuntu 20.04+)
- Node.js 18+ ([Download](https://nodejs.org))
- PostgreSQL 15+ ([Download](https://www.postgresql.org/download/))
- Redis 7+ ([Download](https://redis.io/download))
- Git ([Download](https://git-scm.com/))

### Instalação Passo a Passo

#### 1. Clonar o Repositório

```bash
git clone https://github.com/erickjsl/aquaticket.git
cd aquaticket
```

#### 2. Instalar Dependências

```bash
# Backend
npm install

# PDV Frontend
cd pdv-frontend
npm install
cd ..

# Site Público
cd site-publico
npm install
cd ..
```

#### 3. Configurar PostgreSQL

**Windows:**
```bash
# Abrir SQL Shell (psql)
CREATE DATABASE aquariodb;
```

**Linux:**
```bash
sudo -u postgres psql
CREATE DATABASE aquariodb;
\q
```

#### 4. Configurar Redis

**Windows:**
- Baixar Redis do [Memurai](https://www.memurai.com/) ou [Redis for Windows](https://github.com/microsoftarchive/redis/releases)
- Instalar e iniciar o serviço

**Linux:**
```bash
sudo apt-get install redis-server
sudo systemctl start redis-server
sudo systemctl enable redis-server
```

#### 5. Configurar Variáveis de Ambiente

```bash
cp .env.example .env
```

Edite o arquivo `.env`:

```env
# Banco de Dados
DATABASE_URL="postgresql://postgres:sua-senha@localhost:5432/aquariodb?schema=public"

# Redis
REDIS_HOST=localhost
REDIS_PORT=6379

# JWT
JWT_SECRET=sua-chave-secreta-super-segura-aqui

# Pagamentos
TEF_MODE=mock  # usar 'real' em produção
PIX_MODE=mock  # usar 'real' em produção

# Email (opcional)
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_USER=seu@email.com
EMAIL_PASS=sua-senha-app
```

#### 6. Configurar Banco de Dados

```bash
# Criar banco (se ainda não existe)
node create-database.js

# Aplicar schema
npx prisma db push

# Criar usuário admin
node create-admin.js
```

#### 7. Iniciar o Sistema

Abra **4 terminais diferentes**:

**Terminal 1 - Backend:**
```bash
npm start
```

**Terminal 2 - Worker Fiscal:**
```bash
npm run dev-worker
```

**Terminal 3 - PDV Frontend:**
```bash
cd pdv-frontend
npm run dev
```

**Terminal 4 - Site Público:**
```bash
cd site-publico
npm run dev
```

#### 8. Acessar o Sistema

- **PDV/Admin**: http://localhost:5173
- **Site Público**: http://localhost:5174
- **API**: http://localhost:3000

**Login padrão:**
- Email: `admin@aquaticket.com`
- Senha: `admin123`

---

## Configuração

### Configuração de Pagamentos

#### TEF (Terminal de Pagamento)

**Modo Mock (Desenvolvimento):**
```env
TEF_MODE=mock
```

**Modo Real (Produção com Gertec PPC 930):**
```env
TEF_MODE=real
TEF_COM_PORT=COM4  # Porta serial do PinPad
TEF_BAUDRATE=115200
```

#### PIX

**Modo Mock:**
```env
PIX_MODE=mock
```

**Modo Real - Mercado Pago:**
```env
PIX_MODE=real
PIX_PROVIDER=mercadopago
MERCADOPAGO_ACCESS_TOKEN=seu_token_aqui
MERCADOPAGO_PUBLIC_KEY=sua_chave_publica
```

**Modo Real - Gerencianet/Efi:**
```env
PIX_MODE=real
PIX_PROVIDER=gerencianet
EFI_CLIENT_ID=seu_client_id
EFI_CLIENT_SECRET=seu_client_secret
EFI_CERTIFICATE_PATH=/path/to/cert.pem
EFI_PIX_KEY=seu@email.com
```

### Configuração de Email

**Gmail:**
```env
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_USER=seu@gmail.com
EMAIL_PASS=senha-de-app  # Gerar em: myaccount.google.com/apppasswords
EMAIL_FROM="AquaTicket <noreply@aquaticket.com>"
```

**Outros provedores:**
```env
EMAIL_HOST=smtp.seudominio.com
EMAIL_PORT=587
EMAIL_USER=noreply@aquaticket.com
EMAIL_PASS=sua-senha
```

### Configuração Fiscal

Para emissão de NFC-e, você precisa:

1. **Certificado Digital A1:**
   - Colocar o arquivo `.pfx` na pasta `cert/`
   - Configurar senha no código em `src/workers/fiscal.worker.ts`

2. **Homologação SEFAZ:**
   - Cadastrar empresa na SEFAZ
   - Obter código CSC (Código de Segurança do Contribuinte)
   - Configurar ambiente (homologação ou produção)

---

## Módulos do Sistema

### 1. Autenticação

#### Usuários Internos (Admin/Caixa)

**Tabela:** `User`

**Roles:**
- `ADMIN` - Acesso total ao sistema
- `CASHIER` - Acesso ao PDV

**Autenticação:**
- JWT com expiração de 12h
- Senha hasheada com bcrypt (salt 10)
- Refresh token automático

#### Clientes (E-commerce)

**Tabela:** `Customer`

**Funcionalidades:**
- Registro de conta
- Login com JWT (7 dias)
- Recuperação de senha (token temporário 2h)
- Histórico de compras
- Reimpressão de ingressos

### 2. Gestão de Ingressos

**Tabela:** `Ticket`

**Campos:**
```typescript
{
  id: string
  name: string
  description?: string
  price: number
  stock: number
  ticketsPerUnit: number  // Para combos familiares
  createdAt: DateTime
  updatedAt: DateTime
}
```

**Operações:**
- Criar ingresso
- Atualizar preço e estoque
- Desativar ingresso
- Ajustar estoque

### 3. Sistema de Vendas

**Fluxo de Venda:**

```typescript
// 1. Criar pedido
POST /orders
{
  items: [
    { ticketId: "uuid", quantity: 2 }
  ],
  paymentMethod: "CREDIT_CARD" | "DEBIT_CARD" | "PIX" | "MONEY"
}

// 2. Processamento
- Valida estoque
- Calcula total
- Cria transação
- Gera QR Codes
- Envia para fila fiscal

// 3. Retorno
{
  orderId: "uuid",
  tickets: [
    { name: "Adulto", qrToken: "encrypted-token" }
  ]
}
```

**Métodos de Pagamento:**
- Dinheiro
- Cartão de Crédito (TEF)
- Cartão de Débito (TEF)
- PIX

### 4. Worker Fiscal

**Responsabilidades:**
- Emitir NFC-e para produtos
- Registrar NFS-e para serviços (ingressos)
- Assinar XML com certificado A1
- Enviar para SEFAZ
- Tratar contingência

**Estados:**
```
PENDENTE → PROCESSANDO → ENVIADO (sucesso)
                      → FALHA (contingência)
```

### 5. Controle de Acesso

**Fluxo de Validação:**

```typescript
// 1. Scan QR Code
POST /check-in
{
  qrCodeToken: "encrypted-token"
}

// 2. Validação
- Descriptografa token
- Busca no Redis (cache)
- Verifica status (VALID, USED, INVALID)
- Verifica limite de usos

// 3. Check-in
// O próprio endpoint /check-in já valida e registra a entrada

// 4. Atualiza contador
- Incrementa usedCount
- Atualiza Redis
- Registra timestamp
```

### 6. Relatórios

#### Dashboard Resumo
- Total de vendas (dia/semana/mês)
- Vendas por método de pagamento
- Ingressos mais vendidos
- Origem das vendas (online vs física)

#### Relatórios Avançados
- Análise de desempenho por período
- Relatório fiscal (NFC-e/NFS-e)
- Cortesias emitidas
- Fechamento de caixa

#### Exportação
- PDF com gráficos
- Excel (XLSX)
- CSV

### 7. Sistema de Cortesias

**Funcionalidades:**
- Gerar cortesias sem cobrança
- Registro de motivo/observação
- Associar a usuário interno
- Rastreamento de uso
- Relatório específico

**Fluxo:**
```typescript
POST /cortesias
{
  ticketId: "uuid",
  quantity: 2,
  observacao: "Imprensa"
}

// Cria order com valor 0
// Gera ingressos normalmente
// Marca como ISENTO no fiscal
```

### 8. API E-commerce

**Endpoints Públicos:**

```typescript
// Listar ingressos
GET /api/public/tickets
Response: [
  {
    id: string,
    name: string,
    description: string,
    price: number,
    available: boolean
  }
]

// Comprar
POST /api/public/purchase
{
  tickets: [{ ticketId: "uuid", quantity: 2 }],
  paymentMethod: "PIX"
}
```

**Autenticação:**
- JWT de cliente obrigatório (Bearer token)
- API Key do site público usada internamente no backend (`SITE_PUBLIC_API_KEY`)
- Rate limiting aplicado no backend para integrações por chave

---

## API Reference

### Autenticação Interna

#### Login
```http
POST /login
Content-Type: application/json

{
  "email": "admin@aquaticket.com",
  "password": "admin123"
}

Response 200:
{
  "token": "eyJhbGc...",
  "user": {
    "id": "uuid",
    "email": "admin@aquaticket.com",
    "name": "Administrador",
    "role": "ADMIN"
  }
}
```

#### Verificar Token
```http
GET /me
Authorization: Bearer {token}

Response 200:
{
  "id": "uuid",
  "email": "admin@aquaticket.com",
  "name": "Administrador",
  "role": "ADMIN"
}
```

### Ingressos

#### Listar Todos
```http
GET /tickets
Authorization: Bearer {token}

Response 200:
[
  {
    "id": "uuid",
    "name": "Adulto",
    "price": 50.00,
    "stock": 100,
    "ticketsPerUnit": 1
  }
]
```

#### Criar Ingresso
```http
POST /tickets
Authorization: Bearer {token}
Content-Type: application/json

{
  "name": "Infantil",
  "description": "Crianças de 6 a 12 anos",
  "price": 25.00,
  "stock": 200,
  "ticketsPerUnit": 1
}

Response 201:
{
  "id": "uuid",
  "name": "Infantil",
  "price": 25.00,
  "stock": 200
}
```

#### Atualizar Ingresso
```http
PUT /tickets/:id
Authorization: Bearer {token}
Content-Type: application/json

{
  "price": 30.00,
  "stock": 250
}

Response 200:
{
  "id": "uuid",
  "price": 30.00,
  "stock": 250
}
```

### Vendas

#### Criar Venda
```http
POST /orders
Authorization: Bearer {token}
Content-Type: application/json

{
  "items": [
    {
      "ticketId": "uuid",
      "quantity": 2
    }
  ],
  "paymentMethod": "CREDIT_CARD"
}

Response 201:
{
  "orderId": "uuid",
  "tickets": [
    {
      "name": "Adulto",
      "qrToken": "encrypted-token"
    }
  ]
}
```

#### Últimas Vendas
```http
GET /orders/recent?limit=20
Authorization: Bearer {token}

Response 200:
[
  {
    "id": "uuid",
    "total": 100.00,
    "status": "PAID",
    "createdAt": "2026-02-16T12:00:00Z",
    "user": {
      "name": "Caixa 1",
      "email": "caixa@aquaticket.com"
    }
  }
]
```

#### Cancelar Venda
```http
POST /orders/cancel
Authorization: Bearer {token}
Content-Type: application/json

{
  "orderId": "uuid",
  "reason": "Cliente desistiu"
}

Response 200:
{
  "success": true,
  "invalidatedTickets": 2,
  "stockRestored": 2
}
```

### Controle de Acesso

#### Validar QR Code
```http
POST /check-in
Content-Type: application/json

{
  "qrCodeToken": "encrypted-token"
}

Response 200:
{
  "success": true,
  "message": "Check-in realizado com sucesso!",
  "usedCount": 1,
  "maxUses": 1
}

Response 400:
{
  "success": false,
  "message": "Ingresso já utilizado"
}
```

#### Registrar Entrada
```http
POST /check-in
Content-Type: application/json

{
  "qrCodeToken": "encrypted-token"
}

Response 200:
{
  "success": true,
  "usedCount": 1,
  "maxUses": 1
}
```

### API Keys

#### Criar API Key
```http
POST /api/keys
Authorization: Bearer {token}
Content-Type: application/json

{
  "name": "Integração Site",
  "description": "Chave para vendas online"
}

Response 201:
{
  "id": "uuid",
  "name": "Integração Site",
  "key": "aqua_live_abc123...",
  "isActive": true
}
```

#### Listar API Keys
```http
GET /api/keys
Authorization: Bearer {token}

Response 200:
[
  {
    "id": "uuid",
    "name": "Integração Site",
    "key": "aqua_live_abc123...",
    "isActive": true,
    "usageCount": 150
  }
]
```

---

## Banco de Dados

### Schema Completo

```prisma
// Usuários Internos
model User {
  id           String   @id @default(cuid())
  email        String   @unique
  name         String
  passwordHash String
  role         Role     @default(CASHIER)
  isActive     Boolean  @default(true)
  lastLoginAt  DateTime?
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
}

enum Role {
  ADMIN
  CASHIER
}

// Clientes E-commerce
model Customer {
  id              String   @id @default(cuid())
  email           String   @unique
  name            String
  passwordHash    String
  phone           String?
  document        String?  @unique
  isActive        Boolean  @default(true)
  emailVerified   Boolean  @default(false)
  passwordResetToken String?
  passwordResetExpires DateTime?
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt
}

// Ingressos
model Ticket {
  id             String   @id @default(cuid())
  name           String   @unique
  description    String?
  price          Float
  stock          Int
  ticketsPerUnit Int      @default(1)
  createdAt      DateTime @default(now())
  updatedAt      DateTime @updatedAt
}

// Pedidos
model Order {
  id           String      @id @default(cuid())
  userId       String
  total        Float
  status       OrderStatus @default(PENDING)
  canceledAt   DateTime?
  canceledBy   String?
  cancelReason String?
  createdAt    DateTime    @default(now())
  updatedAt    DateTime    @updatedAt
}

enum OrderStatus {
  PENDING
  PAID
  CANCELED
}

// Itens do Pedido
model OrderItem {
  id        String   @id @default(cuid())
  orderId   String
  ticketId  String?
  productId String?
  quantity  Int
  price     Float
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
}

// Ingressos Individuais
model TicketInstance {
  id          String   @id @default(cuid())
  orderItemId String
  qrCode      String   @unique
  status      Status   @default(VALID)
  maxUses     Int      @default(1)
  usedCount   Int      @default(0)
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt
}

enum Status {
  VALID
  USED
  INVALID
}

// Transações de Pagamento
model Transaction {
  id            String   @id @default(cuid())
  orderId       String
  paymentMethod String
  amount        Float
  status        String
  fiscalData    Json?
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt
}

// Movimentação Fiscal
model MovimentacaoFiscal {
  id           String   @id @default(cuid())
  orderId      String   @unique
  xml          String?
  status       String
  contingencia Boolean  @default(false)
  errorLog     String?
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
}

// Fechamento de Caixa
model FechamentoCaixa {
  id                String   @id @default(cuid())
  userId            String
  dataAbertura      DateTime @default(now())
  dataFechamento    DateTime?
  totalDinheiro     Float    @default(0)
  totalPix          Float    @default(0)
  totalDebito       Float    @default(0)
  totalCredito      Float    @default(0)
  totalCortesias    Float    @default(0)
  totalVendido      Float    @default(0)
  quantidadeVendas  Int      @default(0)
  status            FechamentoStatus @default(ABERTO)
  createdAt         DateTime @default(now())
  updatedAt         DateTime @updatedAt
}

enum FechamentoStatus {
  ABERTO
  FECHADO
}

// API Keys
model ApiKey {
  id          String    @id @default(cuid())
  name        String
  key         String    @unique
  isActive    Boolean   @default(true)
  rateLimit   Int       @default(100)
  description String?
  lastUsedAt  DateTime?
  usageCount  Int       @default(0)
  createdAt   DateTime  @default(now())
  updatedAt   DateTime  @updatedAt
}
```

### Relacionamentos

```
User (1) ──────── (N) Order
User (1) ──────── (N) FechamentoCaixa

Customer (1) ──── (N) CustomerOrder

Order (1) ──────── (N) OrderItem
Order (1) ──────── (1) MovimentacaoFiscal
Order (1) ──────── (N) Transaction

OrderItem (1) ──── (N) TicketInstance
OrderItem (N) ──── (1) Ticket

Ticket (1) ──────── (N) OrderItem
```

### Índices

```sql
-- Performance queries
CREATE INDEX idx_orders_user_id ON "Order"(userId);
CREATE INDEX idx_orders_created_at ON "Order"(createdAt DESC);
CREATE INDEX idx_order_items_order_id ON "OrderItem"(orderId);
CREATE INDEX idx_ticket_instances_qr_code ON "TicketInstance"(qrCode);
CREATE INDEX idx_transactions_order_id ON "Transaction"(orderId);
```

### Queries Úteis

**Total de vendas por dia:**
```sql
SELECT 
  DATE(createdAt) as data,
  COUNT(*) as quantidade,
  SUM(total) as valor_total
FROM "Order"
WHERE status = 'PAID'
GROUP BY DATE(createdAt)
ORDER BY data DESC;
```

**Ingressos mais vendidos:**
```sql
SELECT 
  t.name,
  SUM(oi.quantity) as total_vendido
FROM "OrderItem" oi
JOIN "Ticket" t ON oi.ticketId = t.id
JOIN "Order" o ON oi.orderId = o.id
WHERE o.status = 'PAID'
GROUP BY t.name
ORDER BY total_vendido DESC;
```

**Taxa de uso de ingressos:**
```sql
SELECT 
  COUNT(*) as total_ingressos,
  COUNT(*) FILTER (WHERE status = 'USED') as utilizados,
  COUNT(*) FILTER (WHERE status = 'VALID') as pendentes,
  ROUND(COUNT(*) FILTER (WHERE status = 'USED')::numeric / COUNT(*) * 100, 2) as taxa_uso
FROM "TicketInstance";
```

---

## Sistema de Pagamentos

### TEF (Terminal de Pagamento Eletrônico)

#### Integração Gertec PPC 930

**Conexão:**
- Comunicação via porta serial (COM4)
- Baudrate: 115200
- Protocolo: Comandos ASCII

**Fluxo de Pagamento:**

```typescript
// 1. Iniciar transação
await pinpad.displayMessage("INSIRA O CARTAO");
await pinpad.startTransaction({
  amount: 100.00,
  type: "CREDIT" // ou "DEBIT"
});

// 2. Aguardar resposta
// PinPad exibe mensagens:
// "PROCESSANDO..."
// "SENHA:"
// "APROVADO" ou "NEGADO"

// 3. Receber resultado
{
  approved: true,
  authCode: "123456",
  nsu: "000001",
  transactionId: "abc123"
}
```

**Comandos Disponíveis:**

| Comando | Descrição | Exemplo |
|---------|-----------|---------|
| `CLE` | Limpar display | `CLE\r\n` |
| `DSP` | Exibir mensagem | `DSP,0,0,Mensagem\r\n` |
| `PAY` | Iniciar pagamento | `PAY,10000,1\r\n` |
| `CNC` | Cancelar transação | `CNC\r\n` |

#### CliSiTef (Integradora)

**Instalação:**
1. Baixar DLL do SiTef
2. Colocar em: `d:\clisitefwin32\CliSiTef32I.dll`
3. Configurar IP do servidor SiTef

**Configuração:**
```env
CLISITEF_MODE=real
CLISITEF_DLL_PATH=d:\clisitefwin32\CliSiTef32I.dll
SITEF_IP=127.0.0.1
SITEF_CODIGO_LOJA=00000000
SITEF_TERMINAL=SW000001
```

**Uso:**
```typescript
const sitef = new CliSitefService();

// Inicializar
await sitef.initialize();

// Processar pagamento
const result = await sitef.processPayment({
  amount: 100.00,
  type: "CREDIT",
  installments: 1
});

// Cancelar
await sitef.cancelTransaction(transactionId);
```

### PIX

#### Modo Mock (Desenvolvimento)

Gera QR Code simulado que auto-aprova após 5 segundos:

```typescript
const qrCode = await pixService.generateQrCode({
  amount: 100.00,
  description: "Ingresso Adulto"
});

// Retorna:
{
  qrCode: "00020126580014BR.GOV.BCB.PIX...",
  qrCodeBase64: "data:image/png;base64,...",
  txid: "abc123",
  expiresAt: "2026-02-16T13:00:00Z"
}
```

#### Mercado Pago

**Configuração:**
```env
PIX_MODE=real
PIX_PROVIDER=mercadopago
MERCADOPAGO_ACCESS_TOKEN=APP-xxx
MERCADOPAGO_PUBLIC_KEY=APP_USR-xxx
```

**Uso:**
```typescript
import { MercadoPagoService } from './services/MercadoPagoService';

const mp = new MercadoPagoService();

// Criar cobrança PIX
const payment = await mp.createPixPayment({
  amount: 100.00,
  description: "Ingresso Adulto",
  email: "cliente@email.com"
});

// Verificar status
const status = await mp.getPaymentStatus(payment.id);
```

#### Gerencianet/Efi

**Configuração:**
```env
PIX_MODE=real
PIX_PROVIDER=gerencianet
EFI_CLIENT_ID=Client_Id_xxx
EFI_CLIENT_SECRET=Client_Secret_xxx
EFI_CERTIFICATE_PATH=/path/to/cert.pem
EFI_PIX_KEY=pix@dominio.com.br
```

---

## Sistema Fiscal

### NFC-e (Nota Fiscal de Consumidor Eletrônica)

**Quando emitir:**
- Vendas com produtos físicos (souvenirs, etc)

**Não emitir:**
- Apenas ingressos (serviços) → NFS-e

### NFS-e (Nota Fiscal de Serviços Eletrônica)

**Quando emitir:**
- Vendas apenas de ingressos

**Como emitir:**
- Manual no portal da prefeitura
- Sistema registra como `PENDENTE_NFS`

### Worker Fiscal

**Funcionamento:**

```typescript
// 1. Ordem entra na fila
await fiscalQueue.add('processarNfce', { 
  orderId: 'uuid' 
});

// 2. Worker processa
const worker = new Worker('fiscalQueue', async (job) => {
  const { orderId } = job.data;
  
  // Buscar pedido
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { OrderItem: { include: { Ticket: true }}}
  });
  
  // Verificar se contém apenas ingressos
  const onlyTickets = order.OrderItem.every(
    item => item.ticketId !== null
  );
  
  if (onlyTickets) {
    // Registrar como NFS-e pendente
    await prisma.movimentacaoFiscal.create({
      data: {
        orderId,
        status: 'PENDENTE_NFS',
        errorLog: 'Aguardando emissão manual'
      }
    });
  } else {
    // Emitir NFC-e
    const xml = await fiscalEngine.gerarNfceXml(order);
    const xmlAssinado = await fiscalEngine.assinarXml(xml);
    const resultado = await enviarSefaz(xmlAssinado);
    
    await prisma.movimentacaoFiscal.create({
      data: {
        orderId,
        xml: xmlAssinado,
        status: resultado.sucesso ? 'ENVIADO' : 'FALHA',
        contingencia: !resultado.sucesso
      }
    });
  }
});
```

### Certificado Digital

**Requisitos:**
- Certificado A1 (arquivo .pfx)
- Senha do certificado
- Validade mínima de 6 meses

**Instalação:**
```bash
# Colocar arquivo na pasta cert/
mkdir cert
copy certificado.pfx cert/

# Configurar senha no código
// src/workers/fiscal.worker.ts
const caminhoCertificado = './cert/certificado.pfx';
const senhaCertificado = 'SUA_SENHA_AQUI';
```

### Contingência

**Quando ativar:**
- Falha na comunicação com SEFAZ
- Timeout na requisição
- Erro no certificado

**Ações em contingência:**
- Marcar venda como `contingencia: true`
- Permitir continuidade das vendas
- Processar posteriormente

---

## Segurança

### Autenticação

**JWT (JSON Web Token):**
```typescript
// Gerar token
const token = jwt.sign(
  { 
    userId: user.id,
    email: user.email,
    role: user.role
  },
  process.env.JWT_SECRET,
  { expiresIn: '12h' }
);

// Verificar token
const decoded = jwt.verify(token, process.env.JWT_SECRET);
```

**Bcrypt (Hash de Senhas):**
```typescript
// Criar hash
const hash = await bcrypt.hash(password, 10);

// Verificar senha
const valid = await bcrypt.compare(password, hash);
```

### Proteção de Rotas

**Middleware de Autenticação:**
```typescript
async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply
) {
  try {
    const token = request.headers.authorization?.replace('Bearer ', '');
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    request.user = decoded;
  } catch (error) {
    return reply.status(401).send({ error: 'Não autorizado' });
  }
}

// Uso
server.get('/protected', {
  preHandler: authenticate
}, async (request, reply) => {
  // Rota protegida
});
```

### API Keys

**Formato:**
```
aqua_live_abc123def456ghi789  (produção)
aqua_test_abc123def456ghi789  (desenvolvimento)
```

**Validação:**
```typescript
const apiKey = request.headers['x-api-key'];
const key = await prisma.apiKey.findUnique({
  where: { key: apiKey }
});

if (!key || !key.isActive) {
  return reply.status(401).send({ error: 'API Key inválida' });
}

// Incrementar contador de uso
await prisma.apiKey.update({
  where: { id: key.id },
  data: {
    usageCount: { increment: 1 },
    lastUsedAt: new Date()
  }
});
```

### Rate Limiting

**Por API Key:**
```typescript
// Verificar limite
if (key.usageCount > key.rateLimit) {
  return reply.status(429).send({ 
    error: 'Rate limit excedido' 
  });
}
```

### CORS

**Configuração:**
```typescript
await server.register(require('@fastify/cors'), {
  origin: [
    'http://localhost:5173',  // PDV
    'http://localhost:5174',  // Site Público
    'https://aquaticket.com.br'
  ],
  credentials: true
});
```

### Sanitização de Dados

**Validação de entrada:**
```typescript
// Remover caracteres especiais
const sanitize = (input: string) => {
  return input
    .replace(/<script>/gi, '')
    .replace(/javascript:/gi, '')
    .trim();
};

// Validar email
const isValidEmail = (email: string) => {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
};

// Validar CPF
const isValidCPF = (cpf: string) => {
  cpf = cpf.replace(/\D/g, '');
  if (cpf.length !== 11) return false;
  // Validação completa do CPF
};
```

### Logs de Auditoria

**Registrar ações importantes:**
```typescript
await prisma.auditLog.create({
  data: {
    userId: request.user.id,
    action: 'ORDER_CANCELED',
    details: {
      orderId,
      reason,
      timestamp: new Date()
    }
  }
});
```

---

## Deploy em Produção

### Checklist Pré-Deploy

- [ ] Alterar `JWT_SECRET` para valor seguro
- [ ] Configurar certificado SSL/TLS
- [ ] Configurar backup automático do banco
- [ ] Configurar monitoramento (logs, métricas)
- [ ] Testar todos os fluxos em homologação
- [ ] Documentar credenciais em local seguro
- [ ] Configurar firewall e portas
- [ ] Configurar domínio e DNS

### Servidor Linux (Ubuntu)

#### 1. Preparar Servidor

```bash
# Atualizar sistema
sudo apt update && sudo apt upgrade -y

# Instalar Node.js 18
curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -
sudo apt-get install -y nodejs

# Instalar PostgreSQL
sudo apt install postgresql postgresql-contrib

# Instalar Redis
sudo apt install redis-server

# Instalar Nginx (proxy reverso)
sudo apt install nginx

# Instalar PM2 (gerenciador de processos)
sudo npm install -g pm2
```

#### 2. Configurar Banco de Dados

```bash
# Criar banco
sudo -u postgres psql
CREATE DATABASE aquariodb;
CREATE USER aquaticket WITH ENCRYPTED PASSWORD 'senha-segura';
GRANT ALL PRIVILEGES ON DATABASE aquariodb TO aquaticket;
\q

# Configurar acesso remoto (se necessário)
sudo nano /etc/postgresql/15/main/pg_hba.conf
# Adicionar: host all all 0.0.0.0/0 md5

sudo systemctl restart postgresql
```

#### 3. Clonar e Configurar Projeto

```bash
# Criar usuário
sudo adduser aquaticket
sudo usermod -aG sudo aquaticket
su - aquaticket

# Clonar repositório
git clone https://github.com/erickjsl/aquaticket.git
cd aquaticket

# Instalar dependências
npm install
cd pdv-frontend && npm install && npm run build
cd ../site-publico && npm install && npm run build
cd ..

# Configurar .env
cp .env.example .env
nano .env
# Configurar variáveis de produção

# Aplicar schema
npx prisma db push
node create-admin.js
```

#### 4. Configurar PM2

```bash
# Criar arquivo ecosystem
nano ecosystem.config.js
```

```javascript
module.exports = {
  apps: [
    {
      name: 'aquaticket-api',
      script: 'ts-node',
      args: 'src/server.ts',
      instances: 2,
      exec_mode: 'cluster',
      env: {
        NODE_ENV: 'production'
      }
    },
    {
      name: 'aquaticket-worker',
      script: 'ts-node',
      args: 'src/workers/fiscal.worker.ts',
      instances: 1,
      env: {
        NODE_ENV: 'production'
      }
    }
  ]
};
```

```bash
# Iniciar com PM2
pm2 start ecosystem.config.js

# Configurar auto-start
pm2 startup
pm2 save

# Monitorar
pm2 monit
pm2 logs
```

#### 5. Configurar Nginx

```bash
sudo nano /etc/nginx/sites-available/aquaticket
```

```nginx
# API Backend
server {
    listen 80;
    server_name api.aquaticket.com.br;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}

# PDV Frontend
server {
    listen 80;
    server_name admin.aquaticket.com.br;
    root /home/aquaticket/aquaticket/pdv-frontend/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }
}

# Site Público
server {
    listen 80;
    server_name aquaticket.com.br www.aquaticket.com.br;
    root /home/aquaticket/aquaticket/site-publico/dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location /api {
        proxy_pass http://localhost:3000;
    }
}
```

```bash
# Ativar site
sudo ln -s /etc/nginx/sites-available/aquaticket /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

#### 6. Configurar SSL (Let's Encrypt)

```bash
# Instalar Certbot
sudo apt install certbot python3-certbot-nginx

# Obter certificado
sudo certbot --nginx -d aquaticket.com.br -d www.aquaticket.com.br
sudo certbot --nginx -d api.aquaticket.com.br
sudo certbot --nginx -d admin.aquaticket.com.br

# Auto-renovação
sudo certbot renew --dry-run
```

#### 7. Configurar Backup

```bash
# Criar script de backup
nano ~/backup.sh
```

```bash
#!/bin/bash
BACKUP_DIR="/home/aquaticket/backups"
DATE=$(date +%Y%m%d_%H%M%S)

# Backup PostgreSQL
pg_dump -U aquaticket aquariodb > $BACKUP_DIR/db_$DATE.sql

# Comprimir
gzip $BACKUP_DIR/db_$DATE.sql

# Manter apenas últimos 7 dias
find $BACKUP_DIR -name "db_*.sql.gz" -mtime +7 -delete
```

```bash
# Tornar executável
chmod +x ~/backup.sh

# Agendar no cron (todo dia às 3h)
crontab -e
# Adicionar:
0 3 * * * /home/aquaticket/backup.sh
```

### Windows Server

#### 1. Instalar Dependências

- Node.js 18: https://nodejs.org
- PostgreSQL 15: https://www.postgresql.org/download/windows/
- Redis: https://github.com/microsoftarchive/redis/releases
- Git: https://git-scm.com/

#### 2. Configurar Serviços Windows

**Backend API como Serviço:**

```powershell
# Instalar NSSM (Non-Sucking Service Manager)
choco install nssm

# Criar serviço
nssm install AquaTicket-API "C:\Program Files\nodejs\node.exe"
nssm set AquaTicket-API AppDirectory "C:\aquaticket"
nssm set AquaTicket-API AppParameters "node_modules\ts-node\dist\bin.js src\server.ts"
nssm set AquaTicket-API AppEnvironmentExtra NODE_ENV=production

# Iniciar serviço
nssm start AquaTicket-API
```

**Worker Fiscal como Serviço:**

```powershell
nssm install AquaTicket-Worker "C:\Program Files\nodejs\node.exe"
nssm set AquaTicket-Worker AppDirectory "C:\aquaticket"
nssm set AquaTicket-Worker AppParameters "node_modules\ts-node\dist\bin.js src\workers\fiscal.worker.ts"
nssm start AquaTicket-Worker
```

#### 3. Configurar IIS (Opcional)

- Instalar IIS
- Instalar iisnode
- Configurar reverse proxy para Node.js

### Docker (Opcional)

**Dockerfile:**

```dockerfile
FROM node:18-alpine

WORKDIR /app

# Copiar arquivos
COPY package*.json ./
COPY prisma ./prisma/

# Instalar dependências
RUN npm ci --only=production

# Copiar código
COPY . .

# Gerar Prisma Client
RUN npx prisma generate

# Expor porta
EXPOSE 3000

# Iniciar
CMD ["npm", "start"]
```

**docker-compose.yml:**

```yaml
version: '3.8'

services:
  postgres:
    image: postgres:15-alpine
    environment:
      POSTGRES_DB: aquariodb
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: senha-segura
    volumes:
      - postgres-data:/var/lib/postgresql/data
    ports:
      - "5432:5432"

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"

  api:
    build: .
    depends_on:
      - postgres
      - redis
    environment:
      DATABASE_URL: postgresql://postgres:senha-segura@postgres:5432/aquariodb
      REDIS_HOST: redis
      NODE_ENV: production
    ports:
      - "3000:3000"
    volumes:
      - ./cert:/app/cert

  worker:
    build: .
    depends_on:
      - postgres
      - redis
    environment:
      DATABASE_URL: postgresql://postgres:senha-segura@postgres:5432/aquariodb
      REDIS_HOST: redis
    command: npm run dev-worker

volumes:
  postgres-data:
```

```bash
# Iniciar com Docker Compose
docker-compose up -d

# Ver logs
docker-compose logs -f

# Parar
docker-compose down
```

---

## Troubleshooting

### Problemas Comuns

#### 1. Erro de Conexão PostgreSQL

**Sintoma:**
```
Authentication failed against database server
```

**Soluções:**
```bash
# Verificar se PostgreSQL está rodando
sudo systemctl status postgresql  # Linux
# ou
services.msc  # Windows

# Testar conexão
psql -h localhost -U postgres -d aquariodb

# Verificar senha no .env
DATABASE_URL="postgresql://usuario:SENHA@localhost:5432/banco"

# Verificar permissões
# /etc/postgresql/15/main/pg_hba.conf
# Deve ter: host all all 127.0.0.1/32 md5
```

#### 2. Erro "EPERM" no Prisma

**Sintoma:**
```
EPERM: operation not permitted, rename query_engine-windows.dll.node
```

**Solução:**
```bash
# Windows
taskkill /F /IM node.exe
timeout /t 3
Remove-Item -Recurse -Force node_modules\.prisma
npx prisma generate

# Linux
pkill node
sleep 3
rm -rf node_modules/.prisma
npx prisma generate
```

#### 3. Porta já em Uso

**Sintoma:**
```
EADDRINUSE: address already in use ::1:3000
```

**Solução:**
```bash
# Windows
netstat -ano | findstr :3000
taskkill /F /PID <PID>

# Linux
lsof -ti:3000 | xargs kill -9
```

#### 4. Redis não Conecta

**Sintoma:**
```
Error: connect ECONNREFUSED 127.0.0.1:6379
```

**Solução:**
```bash
# Linux
sudo systemctl start redis-server
sudo systemctl enable redis-server

# Windows
# Instalar Redis for Windows ou Memurai
# Iniciar o serviço em services.msc

# Testar conexão
redis-cli ping
# Deve retornar: PONG
```

#### 5. Frontend não Carrega

**Sintoma:**
Tela branca ou erro 404

**Soluções:**
```bash
# Verificar se Vite está rodando
cd pdv-frontend
npm run dev

# Verificar console do navegador (F12)
# Geralmente é problema de CORS ou API offline

# Verificar arquivo .env do frontend
# Deve apontar para API correta:
VITE_API_URL=http://localhost:3000
```

#### 6. Worker Fiscal não Processa

**Sintoma:**
Vendas não geram nota fiscal

**Soluções:**
```bash
# Verificar se worker está rodando
pm2 list  # ou ps aux | grep fiscal

# Verificar logs
pm2 logs aquaticket-worker

# Verificar fila no Redis
redis-cli
KEYS fiscalQueue:*
LLEN fiscalQueue:wait

# Reiniciar worker
pm2 restart aquaticket-worker
```

#### 7. Certificado Digital Expirado

**Sintoma:**
```
Erro ao assinar XML: Certificado expirado
```

**Solução:**
```bash
# Verificar validade
openssl pkcs12 -info -in cert/certificado.pfx

# Renovar certificado
# 1. Solicitar novo certificado na AC (Autoridade Certificadora)
# 2. Substituir arquivo .pfx
# 3. Atualizar senha se necessário
```

#### 8. TEF não Responde

**Sintoma:**
PinPad não recebe comandos

**Soluções:**
```bash
# Verificar porta serial
mode COM4  # Windows
ls /dev/tty*  # Linux

# Testar comunicação
node test-pinpad.js

# Verificar cabo USB
# Testar em outra porta USB

# Verificar drivers
# Gertec: https://www.gertec.com.br/suporte
```

### Logs do Sistema

**Localização:**
```bash
# PM2
pm2 logs

# Logs específicos
~/.pm2/logs/aquaticket-api-error.log
~/.pm2/logs/aquaticket-api-out.log

# Nginx
/var/log/nginx/access.log
/var/log/nginx/error.log

# PostgreSQL
/var/log/postgresql/postgresql-15-main.log
```

**Habilitar logs detalhados:**
```typescript
// src/server.ts
const server = fastify({
  logger: {
    level: 'debug',  // trace, debug, info, warn, error
    file: './logs/app.log'
  }
});
```

### Monitoramento

**Ferramentas recomendadas:**

1. **PM2 Plus** (grátis até 4 apps)
   - Dashboard web
   - Alertas por email
   - Métricas em tempo real

2. **Prometheus + Grafana**
   - Métricas customizadas
   - Dashboards visuais
   - Alertas configuráveis

3. **Sentry** (monitoramento de erros)
   ```bash
   npm install @sentry/node
   ```

4. **LogRocket** (session replay)

---

## FAQ

### Perguntas Gerais

**Q: Quantos ingressos o sistema suporta?**
A: Ilimitado. O limite é a capacidade do servidor e banco de dados.

**Q: Funciona offline?**
A: O PDV precisa de internet para sincronizar, mas pode trabalhar com contingência local temporariamente.

**Q: Posso personalizar os ingressos?**
A: Sim, todo o design pode ser customizado em `src/services/ThermalPrinterService.ts`.

**Q: Suporta múltiplos PDVs?**
A: Sim, basta instalar o frontend em cada estação e apontar para a mesma API.

**Q: Como fazer backup?**
A: Backup diário automático via cron (Linux) ou Task Scheduler (Windows). Ver seção [Deploy em Produção](#deploy-em-produção).

### Perguntas Técnicas

**Q: Por que TypeScript?**
A: Type safety, melhor manutenibilidade, autocomplete, refatoração segura.

**Q: Por que Prisma em vez de TypeORM?**
A: Melhor DX (developer experience), type-safety, migrations automáticas, prisma studio.

**Q: Por que Fastify em vez de Express?**
A: Mais rápido (2-3x), validação built-in com JSON Schema, TypeScript first-class.

**Q: Redis é obrigatório?**
A: Sim, para cache de QR Codes e filas do BullMQ.

**Q: Posso usar MySQL em vez de PostgreSQL?**
A: Tecnicamente sim, mas requer ajustes no schema Prisma e queries.

**Q: Como escalar o sistema?**
A: 
- Backend: PM2 cluster mode (múltiplas instâncias)
- Banco: Read replicas (PostgreSQL)
- Cache: Redis cluster
- Load balancer: Nginx

**Q: Suporta multi-tenancy?**
A: Não nativamente. Requer adicionar campo `tenantId` em todas as tabelas.

**Q: Como integrar com outros sistemas?**
A: Via API REST com API Keys. Documentação completa na seção [API Reference](#api-reference).

### Perguntas de Segurança

**Q: As senhas são seguras?**
A: Sim, hasheadas com bcrypt (salt 10).

**Q: Como proteger contra SQL Injection?**
A: Prisma usa prepared statements automaticamente.

**Q: HTTPS é obrigatório?**
A: Em produção, sim. Use Let's Encrypt (grátis).

**Q: Como proteger a API?**
A: JWT para usuários internos, API Keys para integrações, rate limiting.

**Q: Logs de auditoria?**
A: Sistema registra todas ações importantes (vendas, cancelamentos, alterações).

### Perguntas de Suporte

**Q: Onde reportar bugs?**
A: GitHub Issues: https://github.com/erickjsl/aquaticket/issues

**Q: Como contribuir?**
A: Fork > Branch > Commit > Pull Request

**Q: Tem suporte comercial?**
A: Contato: dev@aquariodeubatuba.com.br

**Q: Documentação sempre atualizada?**
A: Verificar na branch `main` do repositório.

---

## Apêndice

### Comandos Úteis

```bash
# Git
git status
git add .
git commit -m "mensagem"
git push origin main
git pull

# NPM
npm install
npm start
npm run dev
npm run build
npm test

# Prisma
npx prisma studio              # GUI do banco
npx prisma db push             # Aplicar schema
npx prisma migrate dev         # Criar migração
npx prisma generate            # Gerar client
npx prisma db seed             # Popular banco

# PM2
pm2 start ecosystem.config.js
pm2 stop all
pm2 restart all
pm2 delete all
pm2 logs
pm2 monit
pm2 save
pm2 resurrect

# PostgreSQL
psql -U postgres
\l                    # Listar bancos
\c aquariodb          # Conectar banco
\dt                   # Listar tabelas
\d+ "Order"           # Descrever tabela
SELECT * FROM "User"; # Query

# Redis
redis-cli
KEYS *
GET key
SET key value
DEL key
FLUSHALL              # Limpar tudo
```

### Variáveis de Ambiente

| Variável | Descrição | Padrão | Obrigatório |
|----------|-----------|--------|-------------|
| `DATABASE_URL` | URL conexão PostgreSQL | - | Sim |
| `REDIS_HOST` | Host Redis | localhost | Sim |
| `REDIS_PORT` | Porta Redis | 6379 | Sim |
| `JWT_SECRET` | Chave secreta JWT | - | Sim |
| `TEF_MODE` | Modo TEF (mock/real) | mock | Não |
| `PIX_MODE` | Modo PIX (mock/real) | mock | Não |
| `EMAIL_HOST` | SMTP host | - | Não |
| `PORT` | Porta API | 3000 | Não |

### Estrutura de Pastas

```
aquaticket/
├── src/
│   ├── server.ts                    # Servidor principal
│   ├── lib/
│   │   ├── prisma.ts                # Cliente Prisma
│   │   └── queue.ts                 # Configuração BullMQ
│   ├── middleware/
│   │   ├── auth.ts                  # Autenticação JWT
│   │   └── customerAuth.ts          # Auth clientes
│   ├── services/
│   │   ├── auth/
│   │   │   └── AuthService.ts
│   │   ├── fiscal/
│   │   │   └── FiscalEngine.ts
│   │   ├── payment/
│   │   │   ├── PaymentService.ts
│   │   │   ├── GertecTefProvider.ts
│   │   │   └── MockPixProvider.ts
│   │   ├── CustomerAuthService.ts
│   │   ├── EcommerceService.ts
│   │   ├── EmailService.ts
│   │   ├── ReprintService.ts
│   │   └── ReportsService.ts
│   └── workers/
│       └── fiscal.worker.ts         # Worker assíncrono
├── prisma/
│   ├── schema.prisma                # Schema do banco
│   └── seed.ts                      # Dados iniciais
├── pdv-frontend/                    # Frontend PDV
│   ├── src/
│   │   ├── pages/
│   │   ├── components/
│   │   ├── contexts/
│   │   └── App.tsx
│   └── package.json
├── site-publico/                    # Frontend E-commerce
│   ├── src/
│   │   ├── pages/
│   │   ├── contexts/
│   │   └── App.tsx
│   └── package.json
├── cert/                            # Certificados (não commitado)
├── .env                             # Variáveis (não commitado)
├── .env.example                     # Template .env
├── .gitignore
├── package.json
├── tsconfig.json
├── README.md
└── DOCUMENTACAO.md                  # Este arquivo
```

### Glossário

| Termo | Descrição |
|-------|-----------|
| **API** | Application Programming Interface |
| **ERP** | Enterprise Resource Planning |
| **JWT** | JSON Web Token (autenticação) |
| **NFC-e** | Nota Fiscal de Consumidor Eletrônica |
| **NFS-e** | Nota Fiscal de Serviços Eletrônica |
| **ORM** | Object-Relational Mapping (Prisma) |
| **PDV** | Ponto de Venda |
| **QR Code** | Quick Response Code |
| **TEF** | Transferência Eletrônica de Fundos |
| **SEFAZ** | Secretaria da Fazenda |
| **Worker** | Processo assíncrono em background |
| **Redis** | Banco de dados em memória (cache) |
| **BullMQ** | Sistema de filas com Redis |

### Links Úteis

- **Repositório:** https://github.com/erickjsl/aquaticket
- **Prisma Docs:** https://www.prisma.io/docs
- **Fastify Docs:** https://www.fastify.io/docs
- **React Docs:** https://react.dev
- **Vite Docs:** https://vitejs.dev
- **PostgreSQL Docs:** https://www.postgresql.org/docs
- **Redis Docs:** https://redis.io/docs
- **BullMQ Docs:** https://docs.bullmq.io

---

**Documentação gerada em:** 16/02/2026
**Versão:** 1.0.0
**Autor:** Equipe Aquário de Ubatuba

---

## Atualizacao Geral do Sistema (v1.0.2)

### Resumo
- Dashboard Admin atualizado com foco executivo e comparativo operacional.
- Exportacao XLSX evoluida para multiabas e resumo gerencial.
- Fluxo de release automatizado para versionamento e tag no GitHub.

### Dashboard Admin (PDV)
- Ranking de operadores com filtros de periodo: `Hoje`, `7 dias`, `30 dias`.
- Comparacao de periodo atual vs periodo anterior por operador.
- Colunas de analise:
  - `delta_vendas`
  - `delta_total`

### Exportacao XLSX
- Endpoint de exportacao customizada suporta multiplas abas em um unico arquivo:
  - `RankingOperadores`
  - `ResumoExecutivo`
- Aba `ResumoExecutivo` inclui:
  - Periodo
  - Totais
  - Destaques
  - Top 3 por faturamento
  - Top 3 por quantidade de vendas
- Melhorias de apresentacao no XLSX:
  - formatacao monetaria
  - destaque visual de deltas (positivo/negativo)
  - autofiltro e ajuste de colunas

### Release e Versionamento
- Versao atual: `1.0.2`
- Script PowerShell para release:
  - `scripts/release.ps1`
- Exemplo de uso:

```powershell
.\scripts\release.ps1 -Version 1.0.3
```

- Para forcar atualizacao de tag existente:

```powershell
.\scripts\release.ps1 -Version 1.0.3 -ForceTag
```

### Referencias rapidas
- `src/server.ts` (exportacao XLSX multiabas)
- `pdv-frontend/src/pages/Admin.tsx` (ranking, comparativo e exportacao)
- `scripts/release.ps1` (automacao de release)
