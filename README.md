# AquaTicket - Sistema Completo de Vendas de Ingressos

Sistema ERP completo para venda de ingressos do Aquário de Ubatuba, com PDV físico, e-commerce, gestão fiscal e controle de acesso.

## 🚀 Funcionalidades

### 📦 Backend (API REST)
- ✅ Autenticação JWT (Admin/Caixa)
- ✅ CRUD completo de ingressos
- ✅ Sistema de vendas com múltiplos métodos de pagamento
- ✅ Integração TEF (Gertec PPC 930)
- ✅ PIX com QR Code
- ✅ Geração automática de QR Codes para ingressos
- ✅ API E-commerce para vendas online
- ✅ Sistema de cortesias
- ✅ Relatórios avançados
- ✅ Monitoramento de filas BullMQ

### 🏪 PDV Frontend
- ✅ Interface moderna e responsiva
- ✅ Dashboard com métricas em tempo real
- ✅ Venda rápida de ingressos
- ✅ Histórico de vendas
- ✅ Reimprimir ingressos
- ✅ Fechamento de caixa
- ✅ Gestão de API Keys
- ✅ Badges para identificar vendas online vs física

### 🌐 Site Público (E-commerce)
- ✅ Catálogo de ingressos
- ✅ Carrinho de compras
- ✅ Checkout completo
- ✅ Sistema de autenticação de clientes
- ✅ Recuperação de senha
- ✅ Área do cliente (Minha Conta)
- ✅ Histórico de compras
- ✅ Reimpressão de ingressos
- ✅ Persistência de sessão (localStorage)

### 🎫 Controle de Acesso
- ✅ Validação de QR Codes
- ✅ Cache Redis para performance
- ✅ Controle de usos múltiplos
- ✅ Registro de entradas

### 📊 Sistema Fiscal
- ✅ Worker assíncrono para emissão de NFC-e
- ✅ Geração de XML fiscal
- ✅ Assinatura digital com certificado A1
- ✅ Contingência automática
- ✅ Diferenciação NFC-e (produtos) e NFS-e (serviços)

### 🔐 Autenticação de Clientes
- ✅ Registro de novos clientes
- ✅ Login com JWT (7 dias de validade para clientes)
- ✅ Recuperação de senha com token temporário
- ✅ Atualização de perfil
- ✅ Histórico de pedidos
- ✅ Endereços salvos
- ✅ Lista de desejos
- ✅ Sistema de avaliações
- ✅ Cupons de desconto

## 🛠️ Tecnologias

### Backend
- **Node.js + TypeScript**
- **Fastify** (framework web)
- **Prisma ORM** (PostgreSQL)
- **Redis** (cache)
- **BullMQ** (filas)
- **bcrypt** (hashing de senhas)
- **jsonwebtoken** (autenticação)
- **SerialPort** (comunicação com PinPad)

### Frontend
- **React 18 + TypeScript**
- **Vite** (build tool)
- **React Router** (navegação)
- **Tailwind CSS** (estilização)
- **Context API** (gerenciamento de estado)

### Banco de Dados
- **PostgreSQL 15**
- **Redis 7**

## 📋 Pré-requisitos

- Node.js 18+
- PostgreSQL 15+
- Redis 7+
- npm ou yarn

## 🔧 Instalação

### 1. Clone o repositório
```bash
git clone https://github.com/seu-usuario/AquaTicket.git
cd AquaTicket
```

### 2. Instale as dependências do backend
```bash
npm install
```

### 3. Instale as dependências do frontend
```bash
cd pdv-frontend
npm install
cd ../site-publico
npm install
cd ..
```

### 4. Configure as variáveis de ambiente
```bash
cp .env.example .env
```

Edite o arquivo `.env` com suas configurações:
```env
DATABASE_URL="postgresql://postgres:senha@localhost:5432/aquariodb?schema=public"
REDIS_HOST=localhost
REDIS_PORT=6379

# Configurações de pagamento
TEF_MODE=mock  # ou 'real' para usar PinPad físico
PIX_MODE=mock  # ou 'real' para usar provedor real

# Email (opcional)
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_USER=seu@email.com
EMAIL_PASS=sua-senha
```

### 5. Configure o banco de dados
```bash
# Criar banco de dados
node create-database.js

# Aplicar schema
npx prisma db push

# Criar usuário admin
node create-admin.js
```

## 🚀 Executar o Sistema

### Desenvolvimento (4 terminais)

**Terminal 1 - Backend API:**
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

### Acessar o sistema

- **PDV/Admin**: http://localhost:5173
- **Site Público**: http://localhost:5174
- **API Backend**: http://localhost:3000

### Credenciais padrão
- **Email**: admin@aquaticket.com
- **Senha**: admin123

## 📁 Estrutura do Projeto

```
AquaTicket/
├── src/
│   ├── server.ts              # Servidor principal
│   ├── services/              # Lógica de negócio
│   │   ├── auth/              # Autenticação
│   │   ├── fiscal/            # Sistema fiscal
│   │   ├── payment/           # Pagamentos
│   │   ├── CustomerAuthService.ts
│   │   ├── EcommerceService.ts
│   │   └── ...
│   ├── workers/               # Processamento assíncrono
│   │   └── fiscal.worker.ts
│   ├── middleware/            # Middlewares
│   └── lib/                   # Utilitários
├── pdv-frontend/              # Interface PDV/Admin
│   └── src/
│       ├── components/        # Componentes React
│       ├── pages/             # Páginas
│       └── styles/            # CSS
├── site-publico/              # E-commerce
│   └── src/
│       ├── pages/             # Páginas públicas
│       ├── contexts/          # Context API
│       └── App.tsx
├── prisma/
│   └── schema.prisma          # Schema do banco
└── README.md
```

## 🔑 API Endpoints Principais

### Autenticação
- `POST /login` - Login de usuário interno
- `POST /api/public/auth/register` - Registro de cliente
- `POST /api/public/auth/login` - Login de cliente
- `POST /api/public/auth/forgot-password` - Recuperar senha
- `POST /api/public/auth/reset-password` - Resetar senha

### Ingressos
- `GET /tickets/config` - Listar ingressos (admin)
- `POST /tickets/config` - Criar ingresso (admin)
- `PUT /tickets/config/:id` - Atualizar ingresso (admin)
- `DELETE /tickets/config/:id` - Deletar ingresso (admin)

### Vendas
- `POST /orders` - Criar venda
- `GET /orders/recent` - Últimas vendas
- `POST /orders/:id/cancel` - Cancelar venda

### E-commerce
- `GET /api/public/tickets` - Listar ingressos públicos
- `POST /api/public/purchase` - Comprar ingressos (cliente autenticado)

### Controle de Acesso
- `POST /check-in` - Validar QR Code e registrar entrada

## 🔒 Segurança

- ✅ Senhas hasheadas com bcrypt (salt 10)
- ✅ Autenticação JWT com expiração
- ✅ API Keys para integração externa
- ✅ Rate limiting
- ✅ Validação de dados com TypeScript
- ✅ .env não commitado
- ✅ Certificados digitais protegidos

## 📊 Banco de Dados

### Models Principais
- **User** - Usuários internos (Admin/Caixa)
- **Customer** - Clientes do e-commerce
- **Ticket** - Tipos de ingressos
- **Order** - Pedidos/Vendas
- **OrderItem** - Itens do pedido
- **TicketInstance** - Ingressos individuais com QR Code
- **Transaction** - Transações de pagamento
- **MovimentacaoFiscal** - Controle fiscal
- **FechamentoCaixa** - Fechamento de caixa
- **CustomerOrder** - Pedidos de clientes
- **Coupon** - Cupons de desconto
- **Review** - Avaliações

## 🐛 Troubleshooting

### Erro de conexão PostgreSQL
```bash
# Verificar se PostgreSQL está rodando
# Windows: services.msc -> PostgreSQL

# Testar conexão
node test-db.js
```

### Erro de permissão Prisma
```bash
# Matar processos Node
taskkill /F /IM node.exe

# Limpar cache
Remove-Item -Recurse -Force node_modules\.prisma

# Regenerar
npx prisma generate
```

### Porta já em uso
```bash
# Verificar processo
netstat -ano | findstr :3000

# Matar processo
taskkill /F /PID <PID>
```

## 📝 Scripts Úteis

```json
{
  "start": "ts-node src/server.ts",
  "dev-worker": "ts-node src/workers/fiscal.worker.ts",
  "db:push": "prisma db push",
  "db:studio": "prisma studio"
}
```

## 🤝 Contribuindo

1. Fork o projeto
2. Crie uma branch (`git checkout -b feature/nova-funcionalidade`)
3. Commit suas mudanças (`git commit -am 'Adiciona nova funcionalidade'`)
4. Push para a branch (`git push origin feature/nova-funcionalidade`)
5. Abra um Pull Request

## 📄 Licença

Este projeto é proprietário do Aquário de Ubatuba.

## 👥 Autores

- **Equipe de Desenvolvimento** - Aquário de Ubatuba

## 📞 Suporte

Para suporte, entre em contato com a equipe de TI do Aquário de Ubatuba.

---

**Desenvolvido com ❤️ para o Aquário de Ubatuba**

## Release automatizada (PowerShell)

```powershell
# Exemplo: gerar release 1.0.3 na branch homologacao
.\scripts\release.ps1 -Version 1.0.3

# Se a tag ja existir e precisar atualizar:
.\scripts\release.ps1 -Version 1.0.3 -ForceTag
```

## Atualizacao Geral (v1.0.2)

Principais entregas da versao atual:
- Dashboard Admin com ranking de operadores por periodo e deltas comparativos.
- Exportacao XLSX com multiabas (`RankingOperadores` e `ResumoExecutivo`).
- Resumo executivo com totais, destaques e top 3 operadores.
- Script de release automatizada (`scripts/release.ps1`).

Exemplo de release:
```powershell
.\scripts\release.ps1 -Version 1.0.3
```
