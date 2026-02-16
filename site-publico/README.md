# 🌐 Site Público - Aquário de Ubatuba

Site de vendas online de ingressos para o Aquário de Ubatuba.

## 🚀 Como Executar

```bash
# 1. Instalar dependências
npm install

# 2. Iniciar servidor de desenvolvimento
npm run dev
```

O site estará disponível em: **http://localhost:5174**

---

## ⚙️ Configuração

### 1. API Key

Antes de usar, você precisa gerar uma API Key no dashboard admin:

1. Acesse: **http://localhost:5173/api-keys** (login como ADMIN)
2. Clique em **"➕ Nova API Key"**
3. Nome: `Site Público`
4. Copie a chave gerada
5. Cole a chave em `src/pages/CheckoutPage.tsx` na linha 33:

```typescript
apiKey: 'COLOQUE_SUA_CHAVE_AQUI', // ← Substituir aqui
```

### 2. Email (Opcional)

Para enviar emails com QR Codes, configure no `.env` do backend:

```bash
EMAIL_USER=seu-email@gmail.com
EMAIL_PASS=sua-senha-app
```

**Como gerar senha de app do Gmail:**
1. Acesse: https://myaccount.google.com/apppasswords
2. Crie uma senha para "Mail"
3. Use essa senha no `EMAIL_PASS`

### 3. Mercado Pago (Opcional - para PIX real)

```bash
MERCADO_PAGO_ACCESS_TOKEN=seu-access-token
BASE_URL=http://localhost:3000
```

---

## 📁 Estrutura

```
site-publico/
├── src/
│   ├── pages/
│   │   ├── HomePage.tsx         # Lista de ingressos + carrinho
│   │   ├── CheckoutPage.tsx     # Formulário de compra
│   │   └── SuccessPage.tsx      # Confirmação + QR Codes
│   ├── App.tsx                  # Rotas e estado do carrinho
│   └── main.tsx                 # Entry point
└── vite.config.ts               # Config (porta 5174)
```

---

## 🎯 Funcionalidades

✅ **Página Inicial:**
- Lista de ingressos disponíveis
- Carrinho de compras
- Cálculo automático do total

✅ **Checkout:**
- Formulário de dados do cliente
- Validação de campos
- Integração com API backend

✅ **Confirmação:**
- Exibição dos ingressos gerados
- QR Codes
- Instruções de uso
- Email automático

---

## 🔗 Integração Backend

O site se conecta aos seguintes endpoints:

- `GET /api/public/tickets` - Lista ingressos disponíveis
- `POST /api/public/tickets/purchase` - Cria pedido (requer API Key)

---

## 🎨 Personalização

### Cores
Edite `src/App.css` para mudar o tema visual.

### Textos
Edite diretamente nos arquivos `.tsx` em `src/pages/`.

### Logo
Substitua o emoji 🐠 por uma imagem:
```tsx
<img src="/logo.png" alt="Logo" />
```

---

## 📦 Build para Produção

```bash
npm run build
```

Os arquivos otimizados estarão em `dist/`.

Deploy sugerido:
- **Vercel** (recomendado)
- **Netlify**
- **AWS S3 + CloudFront**

---

## 🐛 Troubleshooting

### Erro: "API Key inválida"
- Certifique-se de criar a chave no dashboard admin
- Verifique se colou corretamente no código

### Erro: "Erro ao carregar ingressos"
- Verifique se o backend está rodando (porta 3000)
- Verifique se há ingressos cadastrados com estoque > 0

### Emails não chegam
- Verifique configuração `EMAIL_USER` e `EMAIL_PASS` no `.env`
- Verifique pasta de spam
- Veja logs do backend para erros de envio

---

## 📞 Suporte

- **Backend:** `http://localhost:3000`
- **Dashboard Admin:** `http://localhost:5173`
- **Site Público:** `http://localhost:5174`

**Desenvolvido para o Aquário de Ubatuba** 🐠
