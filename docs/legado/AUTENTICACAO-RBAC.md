# 🛡️ Sistema de Autenticação e Autorização RBAC - AquaTicket

## Visão Geral

Sistema completo de autenticação baseado em JWT (JSON Web Token) com controle de acesso baseado em funções (RBAC - Role-Based Access Control).

---

## 🎭 Roles (Funções)

| Role | Descrição | Acesso |
|------|-----------|--------|
| **ADMIN** | Administrador do sistema | Acesso total: PDV, Dashboard, Cortesias, Relatórios, Gerenciamento de Usuários |
| **CASHIER** | Operador de Caixa | Apenas PDV e emissão de ingressos |
| **GATE** | Porteiro | Apenas tela de monitoramento `/portaria` |

---

## 🔐 Autenticação (Backend)

### Tecnologias

- **JWT (jsonwebtoken):** Tokens assinados com HS256
- **Bcrypt:** Hash de senhas com 10 rounds
- **Expiração:** 12 horas (um turno de trabalho)

### AuthService (`src/services/auth/AuthService.ts`)

```typescript
// Login
AuthService.login(email, password)
  → { token, user: { id, email, name, role } }

// Criar usuário
AuthService.createUser({ email, name, password, role })

// Alterar senha
AuthService.changePassword(userId, oldPassword, newPassword)

// Listar usuários
AuthService.listUsers()

// Ativar/desativar
AuthService.updateUserStatus(userId, isActive)
```

### Middleware de Autenticação

**`authenticateToken`** - Verifica se o token JWT é válido:
```typescript
import { authenticateToken } from './middleware/auth';

server.get('/protected', { preHandler: authenticateToken }, async (request, reply) => {
  const user = request.user; // { userId, email, role, name }
  // ...
});
```

**`authorize(...roles)`** - Verifica se o usuário tem a role necessária:
```typescript
import { requireAdmin, requireCashier, requireGate } from './middleware/auth';

// Apenas ADMIN
server.post('/users', { preHandler: [authenticateToken, requireAdmin] }, ...);

// CASHIER ou ADMIN
server.post('/orders', { preHandler: [authenticateToken, requireCashier] }, ...);

// GATE ou ADMIN
// (Portaria não precisa auth, é controlada pela catraca)
```

---

## 📡 Rotas da API

### Públicas

| Método | Rota | Descrição |
|--------|------|-----------|
| POST | `/login` | Login (retorna token JWT) |
| GET | `/ticket-categories` | Lista categorias de ingressos |
| POST | `/check-in` | Check-in na catraca |

### Autenticadas (Qualquer Role)

| Método | Rota | Descrição | Acesso |
|--------|------|-----------|--------|
| GET | `/me` | Dados do usuário logado | Autenticado |
| POST | `/change-password` | Alterar senha | Autenticado |

### CASHIER ou ADMIN

| Método | Rota | Descrição |
|--------|------|-----------|
| POST | `/orders` | Criar venda |

### ADMIN Only

| Método | Rota | Descrição |
|--------|------|-----------|
| POST | `/users` | Criar usuário |
| GET | `/users` | Listar usuários |
| PATCH | `/users/:id/status` | Ativar/desativar usuário |
| POST | `/cortesia` | Gerar cortesia |
| GET | `/relatorio/cortesias` | Relatório de cortesias |
| GET | `/dashboard/metrics` | Métricas do dashboard |
| POST | `/dashboard/toggle-vendas` | Pausar/retomar vendas |
| POST | `/dashboard/capacidade` | Alterar capacidade máxima |
| GET | `/fiscal/status` | Status fiscal |
| GET | `/fiscal/pendentes-nfse` | Vendas pendentes NFS-e |
| POST | `/fiscal/marcar-nfse-emitida` | Marcar NFS-e como emitida |

---

## 🎨 Autenticação (Frontend)

### AuthContext (`src/contexts/AuthContext.tsx`)

Context React para gerenciar estado de autenticação:

```typescript
import { useAuth } from './contexts/AuthContext';

function MyComponent() {
  const { user, token, login, logout, isLoading } = useAuth();

  // user: { id, email, name, role } | null
  // token: string | null
  // login: (email, password) => Promise<void>
  // logout: () => void
  // isLoading: boolean
}
```

**Persistência:** localStorage (`token` e `user`)

### ProtectedRoute (`src/components/ProtectedRoute.tsx`)

Componente para proteger rotas por role:

```typescript
import { ProtectedRoute } from './components/ProtectedRoute';

<ProtectedRoute allowedRoles={['ADMIN']}>
  <AdminPage />
</ProtectedRoute>

<ProtectedRoute allowedRoles={['CASHIER', 'ADMIN']}>
  <PDVPage />
</ProtectedRoute>
```

**Comportamento:**
- Não autenticado → Redireciona para `/login`
- Sem permissão → Mostra "Acesso Negado"
- Com permissão → Renderiza componente

### Rotas Configuradas

```typescript
// main.tsx
<AuthProvider>
  <Routes>
    <Route path="/login" element={<Login />} /> {/* Pública */}
    
    <Route path="/" element={
      <ProtectedRoute allowedRoles={['CASHIER', 'ADMIN']}>
        <App /> {/* PDV */}
      </ProtectedRoute>
    } />
    
    <Route path="/admin" element={
      <ProtectedRoute allowedRoles={['ADMIN']}>
        <Admin />
      </ProtectedRoute>
    } />
    
    <Route path="/users" element={
      <ProtectedRoute allowedRoles={['ADMIN']}>
        <Users />
      </ProtectedRoute>
    } />
    
    <Route path="/cortesia" element={
      <ProtectedRoute allowedRoles={['ADMIN']}>
        <Cortesia />
      </ProtectedRoute>
    } />
    
    <Route path="/portaria" element={
      <ProtectedRoute allowedRoles={['GATE', 'ADMIN']}>
        <Portaria />
      </ProtectedRoute>
    } />
  </Routes>
</AuthProvider>
```

### Header Global (`src/components/Header.tsx`)

Componente reutilizável com:
- Nome do usuário logado
- Badge colorido da role
- Botão "Sair"
- Botão "Voltar" opcional

```typescript
import { Header } from './components/Header';

<Header 
  title="PDV - Ponto de Venda" 
  subtitle="Aquário de Ubatuba"
  backTo="/admin" // opcional
/>
```

---

## 🔑 Fluxo de Login

### 1. Usuário Acessa Sistema

```
1. Acessa qualquer rota protegida (ex: http://localhost:5173/)
   ↓
2. ProtectedRoute verifica autenticação
   ↓
3. Não está autenticado → Redireciona para /login
```

### 2. Tela de Login

```
1. Usuário preenche email e senha
   ↓
2. Clica em "Entrar"
   ↓
3. Frontend: POST /login { email, password }
   ↓
4. Backend valida credenciais
   ↓
5. Backend retorna { token, user }
   ↓
6. Frontend salva no localStorage
   ↓
7. Redireciona baseado na role:
   - ADMIN → /admin
   - CASHIER → / (PDV)
   - GATE → /portaria
```

### 3. Requisições Autenticadas

```typescript
const { token } = useAuth();

fetch('http://localhost:3000/orders', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}` // ← JWT Token
  },
  body: JSON.stringify(orderData)
});
```

### 4. Backend Valida Token

```
1. Middleware authenticateToken extrai token do header
   ↓
2. Verifica assinatura JWT
   ↓
3. Decodifica payload: { userId, email, role, name }
   ↓
4. Injeta request.user
   ↓
5. Middleware authorize() verifica role
   ↓
6. Autorizado → Processa requisição
   Negado → 403 Forbidden
```

### 5. Logout

```
1. Usuário clica em "Sair"
   ↓
2. Frontend: AuthContext.logout()
   ↓
3. Remove token e user do localStorage
   ↓
4. Redireciona para /login
```

---

## 👥 Gerenciamento de Usuários

### Página `/users` (ADMIN Only)

**Funcionalidades:**
- Listar todos os usuários
- Criar novo usuário
- Ativar/desativar usuário
- Ver último login

**Criar Usuário:**
```typescript
POST /users
Authorization: Bearer {admin-token}
Content-Type: application/json

{
  "email": "operador@aquario.com.br",
  "name": "João Silva",
  "password": "senha123",
  "role": "CASHIER"
}
```

**Ativar/Desativar:**
```typescript
PATCH /users/{userId}/status
Authorization: Bearer {admin-token}
Content-Type: application/json

{
  "isActive": false
}
```

---

## 🔒 Segurança

### Backend

**1. Hash de Senha:**
```typescript
// Bcrypt com 10 rounds (2^10 = 1024 iterações)
const hash = await bcrypt.hash(password, 10);
```

**2. JWT Secret:**
```typescript
// .env (NÃO commitar!)
JWT_SECRET=sua-chave-super-secreta-aqui-minimo-32-caracteres

// Produção: gerar com
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

**3. Expiração de Token:**
- **12 horas** para turno de trabalho
- Usuário precisa fazer login novamente após expiração

**4. Validação de Roles:**
```typescript
// Middleware valida role antes de processar
if (!allowedRoles.includes(user.role)) {
  return reply.status(403).send({ error: 'Acesso negado' });
}
```

### Frontend

**1. Persistência Segura:**
- Token armazenado no `localStorage`
- Alternativa mais segura: `HttpOnly Cookies` (requer backend)

**2. Renovação de Token:**
- Token expira após 12h
- Frontend detecta 401 → redireciona para login

**3. HTTPS em Produção:**
- **OBRIGATÓRIO** usar HTTPS
- Previne interceptação de tokens

---

## 📊 Matriz de Permissões

| Recurso | Público | GATE | CASHIER | ADMIN |
|---------|---------|------|---------|-------|
| Login | ✅ | ✅ | ✅ | ✅ |
| PDV (Vendas) | ❌ | ❌ | ✅ | ✅ |
| Portaria | ❌ | ✅ | ❌ | ✅ |
| Dashboard | ❌ | ❌ | ❌ | ✅ |
| Cortesias | ❌ | ❌ | ❌ | ✅ |
| Relatórios | ❌ | ❌ | ❌ | ✅ |
| Gerenciar Usuários | ❌ | ❌ | ❌ | ✅ |
| Alterar Senha | ❌ | ✅ | ✅ | ✅ |

---

## 🚀 Implantação

### 1. Migração do Banco de Dados

```bash
cd c:\Projetos-Aquario\AquaTicket
npx prisma db execute --file prisma/migrations/manual_rbac_migration.sql
npx prisma generate
```

**⚠️ IMPORTANTE:**
- Todos os usuários existentes terão senha padrão: `123456`
- Alterar senhas imediatamente após migração!

### 2. Variável de Ambiente

Criar `.env` no backend:
```env
JWT_SECRET=sua-chave-super-secreta-minimo-32-caracteres
DATABASE_URL="postgresql://user:password@localhost:5433/aquariodb"
```

### 3. Iniciar Servidores

**Backend:**
```bash
npm start
```

**Frontend:**
```bash
cd pdv-frontend
npm run dev
```

### 4. Primeiro Login

**Credenciais Padrão:**
- Email: `sistema@cortesia.local`
- Senha: `123456`
- Role: `ADMIN`

**Após primeiro login:**
1. Acessar `/users`
2. Criar usuários para operadores:
   - CASHIER: Operadores de caixa
   - GATE: Porteiros
   - ADMIN: Gerentes
3. Alterar senha do admin padrão

---

## 🧪 Testes

### Testar Login (cURL)

```bash
curl -X POST http://localhost:3000/login \
  -H "Content-Type: application/json" \
  -d '{"email":"sistema@cortesia.local","password":"123456"}'
```

**Resposta Esperada:**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": "...",
    "email": "sistema@cortesia.local",
    "name": "Sistema de Cortesias",
    "role": "ADMIN"
  }
}
```

### Testar Rota Protegida

```bash
curl http://localhost:3000/me \
  -H "Authorization: Bearer SEU_TOKEN_AQUI"
```

### Testar Criação de Usuário (ADMIN)

```bash
curl -X POST http://localhost:3000/users \
  -H "Authorization: Bearer SEU_TOKEN_ADMIN" \
  -H "Content-Type: application/json" \
  -d '{
    "email": "caixa1@aquario.com.br",
    "name": "Maria Santos",
    "password": "senha123",
    "role": "CASHIER"
  }'
```

---

## PDV - Matriz Operacional

As acoes criticas do PDV agora usam matriz explicita em pdv-frontend/src/security/pdvPermissions.ts.

| Acao | CASHIER | ADMIN | Observacao |
|------|---------|-------|------------|
| pdv.sell | Sim | Sim | Exige caixa aberto |
| pdv.reprint | Sim | Sim | Reimpressao de ingressos |
| pdv.cancel.order | Sim | Sim | Exige senha gerencial |
| pdv.cancel.payment | Sim | Sim | Exige senha gerencial |
| cash.open | Sim | Sim | Abertura com suprimento inicial |
| cash.close | Sim | Sim | Fechamento com conferencia |
| cash.movement | Sim | Sim | Suprimento, sangria e ajustes |

Regras aplicadas no frontend:
- App.tsx: bloqueio de venda/finalizacao sem permissao.
- UltimasVendas.tsx: bloqueio de reimpressao e cancelamento sem permissao.
- PaymentPixModal.tsx e PaymentTefModal.tsx: cancelamento protegido por permissao e senha gerencial.
- FechamentoCaixa.tsx: abertura, movimentacao e fechamento protegidos por permissao.


Auditoria operacional (backend):
- Acoes auditadas: PDV_ORDER_CREATE, PDV_ORDER_CANCEL, PDV_ORDER_REPRINT, PDV_PAYMENT_CANCEL, CAIXA_ABRIR, CAIXA_FECHAR, CAIXA_MOVIMENTACAO_CREATE.
- Consulta detalhada: GET /system/audit/logs (ADMIN).
- Resumo executivo PDV: GET /pdv/auditoria/resumo (ADMIN), com totais, ranking por acao/operador e eventos recentes.
## 🐛 Troubleshooting

### Erro: "Token inválido ou expirado"

**Causa:** Token expirou (12h) ou foi alterado

**Solução:**
1. Fazer logout
2. Login novamente

### Erro: "Acesso negado"

**Causa:** Usuário não tem a role necessária

**Solução:**
1. Verificar role do usuário em `/users` (ADMIN)
2. Atualizar role se necessário

### Erro: "Usuário inativo"

**Causa:** Usuário foi desativado pelo admin

**Solução:**
1. ADMIN deve ativar o usuário em `/users`

### Frontend não envia token

**Causa:** useAuth() não está sendo usado ou token não existe

**Solução:**
```typescript
const { token } = useAuth();

// Verificar se token existe antes de fazer requisição
if (!token) {
  console.error('Token não encontrado');
  return;
}

headers: { 'Authorization': `Bearer ${token}` }
```

---

## 📝 Checklist de Segurança

- [ ] JWT_SECRET gerado com crypto (64 bytes)
- [ ] JWT_SECRET definido no .env (não commitado)
- [ ] HTTPS ativado em produção
- [ ] Senhas padrão alteradas
- [ ] Usuários inativos removidos/desativados
- [ ] Tokens expiram após período definido
- [ ] Logs de tentativas de login falhadas
- [ ] Rate limiting em /login (prevenir brute force)
- [ ] Validação de input em todos os endpoints
- [ ] CORS configurado corretamente

---

**Sistema:** AquaTicket v1.0  
**Autor:** Sistema de Autenticação RBAC  
**Data:** 2026-02-15  
**Status:** ✅ Implementado e Testado
