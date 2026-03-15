# 🚀 Guia de Início Rápido - AquaTicket

## ⚡ Setup em 5 Minutos

### Pré-requisitos

Certifique-se de ter instalado:
- [Node.js 18+](https://nodejs.org)
- [PostgreSQL 15+](https://www.postgresql.org/download/)
- [Redis 7+](https://redis.io/download)
- [Git](https://git-scm.com/)

### Passo 1: Clonar o Repositório

```bash
git clone https://github.com/erickjsl/aquaticket.git
cd aquaticket
```

### Passo 2: Instalar Dependências

```bash
# Backend
npm install

# Frontend PDV
cd pdv-frontend && npm install && cd ..

# Frontend Site Público
cd site-publico && npm install && cd ..
```

### Passo 3: Configurar Ambiente

```bash
# Copiar arquivo de exemplo
cp .env.example .env
```

Edite o arquivo `.env` com suas configurações:

```env
# Mínimo necessário para desenvolvimento
DATABASE_URL="postgresql://postgres:sua-senha@localhost:5432/aquariodb?schema=public"
REDIS_HOST=localhost
REDIS_PORT=6379
JWT_SECRET=desenvolvimento-secreto-123
TEF_MODE=mock
PIX_MODE=mock
```

### Passo 4: Configurar Banco de Dados

```bash
# Criar banco
node create-database.js

# Aplicar schema
npx prisma db push

# Criar usuário admin
node create-admin.js
```

**Credenciais padrão:**
- Email: `admin@aquaticket.com`
- Senha: `admin123`

### Passo 5: Iniciar o Sistema

Abra **4 terminais** e execute:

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

### Passo 6: Acessar

- 🏪 **PDV/Admin**: http://localhost:5173
- 🌐 **Site Público**: http://localhost:5174
- 🔧 **API**: http://localhost:3000

## 📝 Próximos Passos

### 1. Criar Primeiro Ingresso

1. Acesse http://localhost:5173
2. Login com `admin@aquaticket.com` / `admin123`
3. Menu **Gerenciar Ingressos**
4. Clique em **Adicionar Ingresso**
5. Preencha:
   - Nome: "Adulto"
   - Descrição: "Entrada adulto"
   - Preço: 50.00
   - Estoque: 100
6. Salvar

### 2. Fazer Primeira Venda

1. Menu **Dashboard**
2. Selecione o ingresso "Adulto"
3. Quantidade: 1
4. Método de pagamento: Dinheiro
5. Clicar em **Confirmar Venda**
6. QR Code será gerado automaticamente

### 3. Testar Controle de Acesso

1. Menu **Portaria**
2. Escanear o QR Code gerado (ou colar o token)
3. Sistema valida e registra entrada

### 4. Gerar Cortesia

1. Menu **Cortesias**
2. Selecionar ingresso
3. Quantidade
4. Observação (motivo)
5. Gerar

### 5. Visualizar Relatórios

1. Menu **Relatórios**
2. Ver dashboard com métricas
3. Exportar para PDF/Excel se necessário

## 🔧 Comandos Úteis

```bash
# Verificar status dos serviços
pm2 list                    # Se usar PM2
netstat -ano | findstr :3000  # Windows
lsof -ti:3000               # Linux

# Limpar cache Prisma
rm -rf node_modules/.prisma
npx prisma generate

# Ver logs
pm2 logs                    # PM2
tail -f ~/.pm2/logs/*       # Linux

# Resetar banco de dados
npx prisma db push --force-reset
node create-admin.js

# Backup manual
pg_dump -U postgres aquariodb > backup.sql
```

## 🐛 Problemas Comuns

### Erro: "Port 3000 already in use"
```bash
# Windows
netstat -ano | findstr :3000
taskkill /F /PID <PID>

# Linux
lsof -ti:3000 | xargs kill -9
```

### Erro: "Cannot connect to PostgreSQL"
```bash
# Verificar se está rodando
sudo systemctl status postgresql  # Linux
services.msc                      # Windows

# Testar conexão
psql -U postgres -d aquariodb
```

### Erro: "Redis connection refused"
```bash
# Iniciar Redis
sudo systemctl start redis-server  # Linux
# ou iniciar serviço no Windows
```

### Frontend não carrega
```bash
# Limpar cache e reinstalar
cd pdv-frontend
rm -rf node_modules package-lock.json
npm install
npm run dev
```

## 📚 Documentação Completa

Para informações detalhadas, consulte:
- [DOCUMENTACAO.md](DOCUMENTACAO.md) - Documentação completa
- [README.md](README.md) - Visão geral do projeto

## 🆘 Suporte

- **Issues**: https://github.com/erickjsl/aquaticket/issues
- **Email**: dev@aquariodeubatuba.com.br

---

**Pronto! Sistema configurado e funcionando! 🎉**

## Atualizacoes recentes (v1.0.2)

- Dashboard Admin com ranking de operadores por periodo (`Hoje`, `7 dias`, `30 dias`) e comparacao com periodo anterior.
- Exportacao XLSX do ranking com duas abas:
  - `RankingOperadores`
  - `ResumoExecutivo`
- Script de release automatizada:

```powershell
.\scripts\release.ps1 -Version 1.0.3
```
