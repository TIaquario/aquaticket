# 🚀 Setup Rápido - Site Público de Vendas

## 📋 Pré-requisitos
- Backend rodando (porta 3000)
- PostgreSQL rodando
- Redis rodando
- Ingressos cadastrados no sistema

---

## ⚡ Início Rápido (5 minutos)

### 1. Iniciar Backend
```bash
# Terminal 1
cd c:\Projetos-Aquario\AquaTicket
npm start
```

### 2. Iniciar Site Público
```bash
# Terminal 2
cd c:\Projetos-Aquario\AquaTicket\site-publico
npm run dev
```

### 3. Gerar API Key
1. Acesse: http://localhost:5173/api-keys
2. Login: `test@user.com` / `123456`
3. Clique em **"➕ Nova API Key"**
4. Nome: `Site Público`
5. **COPIE A CHAVE AGORA** (só aparece uma vez!)

### 4. Configurar API Key no Site
Edite: `site-publico/src/pages/CheckoutPage.tsx`

Linha 33, substitua:
```typescript
apiKey: 'COLOQUE_SUA_CHAVE_AQUI',
```

Por:
```typescript
apiKey: 'aqua_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
```

### 5. Testar Compra
1. Acesse: http://localhost:5174
2. Adicione ingressos ao carrinho
3. Clique em **"Finalizar Compra"**
4. Preencha os dados
5. Clique em **"Pagar"**
6. ✅ Sucesso! Verifique os QR Codes

---

## 📧 Configurar Email (Opcional)

### Opção 1: Gmail
Edite `.env` do backend:
```bash
EMAIL_USER=seu-email@gmail.com
EMAIL_PASS=xxxx-xxxx-xxxx-xxxx  # Senha de app
```

**Gerar senha de app:**
1. https://myaccount.google.com/apppasswords
2. App: "Mail"
3. Gerar
4. Copiar senha

### Opção 2: SendGrid (Produção)
```bash
npm install @sendgrid/mail
```

Crie arquivo `src/services/SendGridService.ts` (similar ao EmailService)

---

## 💳 Configurar Mercado Pago (Opcional)

### Obter Access Token
1. Crie conta: https://www.mercadopago.com.br/developers
2. Vá em **Credenciais**
3. Copie **Access Token** (teste ou produção)

### Configurar no Backend
Edite `.env`:
```bash
MERCADO_PAGO_ACCESS_TOKEN=APP_USR-xxxxxxxxxxxxxxxxxxxxxxxx
BASE_URL=http://localhost:3000
```

**Reinicie o backend** para aplicar.

---

## 🧪 Testar Fluxo Completo

### Teste 1: Compra Básica
```
1. Site → Adicionar ingresso
2. Checkout → Preencher dados
3. Pagar → Receber confirmação
4. ✅ QR Code gerado
```

### Teste 2: Email
```
1. Configure EMAIL_USER e EMAIL_PASS
2. Faça uma compra
3. Verifique inbox (ou spam)
4. ✅ Email com QR Codes recebido
```

### Teste 3: Portaria
```
1. Copie um QR Code da compra
2. Acesse: http://localhost:5173/portaria
3. Cole o QR Code
4. ✅ Validação instantânea
```

---

## 🐛 Problemas Comuns

### "API Key inválida"
**Causa:** Chave não configurada ou incorreta  
**Solução:**
1. Gere nova chave no dashboard
2. Atualize `CheckoutPage.tsx`
3. Recarregue o site (F5)

### "Erro ao carregar ingressos"
**Causa:** Nenhum ingresso com estoque  
**Solução:**
1. Acesse: http://localhost:5173/gerenciar-ingressos
2. Crie ou aumente estoque de ingressos

### "Erro ao processar pedido"
**Causa:** Backend não está rodando  
**Solução:**
```bash
cd c:\Projetos-Aquario\AquaTicket
npm start
```

### Emails não chegam
**Causa:** Credenciais incorretas  
**Solução:**
1. Verifique `EMAIL_USER` e `EMAIL_PASS` no `.env`
2. Use senha de APP (não a senha normal)
3. Reinicie backend
4. Veja logs do backend para erros

---

## 📊 Arquitetura do Fluxo

```
┌──────────────┐
│ Site Público │ (porta 5174)
│  localhost   │
└──────┬───────┘
       │ HTTP POST /api/public/tickets/purchase
       │ (API Key Header)
       ▼
┌──────────────┐
│   Backend    │ (porta 3000)
│   Fastify    │
└──────┬───────┘
       │
       ├─► 1. Valida API Key
       ├─► 2. Valida Estoque
       ├─► 3. Cria Pedido (PostgreSQL)
       ├─► 4. Gera QR Codes
       ├─► 5. Injeta no Redis (30 dias TTL)
       └─► 6. Envia Email com Ingressos
              │
              ▼
       ┌─────────────┐
       │   Cliente   │
       │ Recebe QR   │
       └─────┬───────┘
             │
             ▼
       ┌─────────────┐
       │  Portaria   │ (porta 5173/portaria)
       │ Valida QR   │
       └─────────────┘
          Redis Check ✅
```

---

## 🎯 Próximos Passos

Após setup básico funcionar:

1. ✅ **Adicionar validação CPF** (meia-entrada)
2. ✅ **Integrar PIX real** (Mercado Pago)
3. ✅ **Adicionar cancelamento** (até 48h antes)
4. ✅ **Criar slots de horário** (capacidade por período)
5. ✅ **Deploy em produção** (Vercel + Railway)

---

## 📞 Suporte

- **Backend:** http://localhost:3000
- **Dashboard:** http://localhost:5173
- **Site Público:** http://localhost:5174

**Status:** ✅ MVP Pronto para Testes!
