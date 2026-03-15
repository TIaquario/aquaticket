# API E-commerce - AquaTicket

## 🎯 Módulo de Venda Externa para Integrações

Sistema completo de vendas externas que permite hotéis, agências de turismo e sites parceiros venderem ingressos do Aquário de Ubatuba.

---

## 📋 Visão Geral

**Fluxo Completo:**
1. Parceiro cria venda no site dele
2. Site do parceiro chama API pública com API Key
3. Sistema gera pedido + ingressos + QR Codes
4. QR Codes são injetados no Redis automaticamente
5. Turista chega na catraca e valida QR Code sem passar pela bilheteria

---

## 🔑 Autenticação

No fluxo atual do site público, a compra exige **JWT de cliente** (Bearer token).
A `SITE_PUBLIC_API_KEY` é usada internamente pelo backend (não deve ir do frontend para a API).

### Como obter uma API Key:

1. Acesse o **Dashboard Admin** → **🔑 API Keys E-commerce**
2. Clique em **"➕ Nova API Key"**
3. Preencha nome e descrição do parceiro
4. **COPIE A CHAVE IMEDIATAMENTE** (só é exibida uma vez)

### Rate Limiting:
- **Padrão:** 100 requisições por minuto
- **Ajustável** por chave no painel admin

---

## 🛒 Endpoint de Compra

### `POST /api/public/purchase`

**Request:**
```json
{
  "tickets": [
    {
      "ticketId": "cmlxxxxxxxxxxxxx",
      "quantity": 2
    }
  ],
  "paymentMethod": "PIX"
}
```

**Response (201 Created):**
```json
{
  "success": true,
  "orderId": "cmlxxxxxxxxxxxxx",
  "total": 150.00,
  "tickets": [
    {
      "id": "ticket_id_1",
      "qrCode": "AQUA-ORDER-ITEM-0-1234567890",
      "ticketType": "Ingresso Inteira",
      "status": "VALID"
    },
    {
      "id": "ticket_id_2",
      "qrCode": "AQUA-ORDER-ITEM-1-1234567890",
      "ticketType": "Ingresso Inteira",
      "status": "VALID"
    }
  ],
  "message": "Pedido criado com sucesso! 2 ingresso(s) gerado(s)."
}
```

**Erros Possíveis:**

| Código | Mensagem | Causa |
|--------|----------|-------|
| 401 | Não autenticado | Token JWT ausente ou inválido |
| 400 | Rate limit excedido | Muitas requisições em 1 minuto |
| 400 | Estoque insuficiente | Não há ingressos disponíveis |
| 400 | Ingresso não encontrado | ticketId inválido |
| 500 | Erro interno | Problema no servidor |

---

## 🔔 Webhook de Pagamento

### `POST /payment/pix/webhook`

Use este endpoint para **confirmar pagamentos assíncronos** (PIX, boleto, etc).

**Request:**
```json
{
  "orderId": "cmlxxxxxxxxxxxxx",
  "status": "approved",
  "transactionId": "TXN_987654321",
  "paymentMethod": "PIX",
  "amount": 150.00,
  "metadata": {
    "gateway": "MercadoPago",
    "payment_id": "12345678"
  }
}
```

**Status possíveis:**
- `approved` - Pagamento confirmado
- `rejected` - Pagamento rejeitado (pedido será cancelado)
- `pending` - Aguardando confirmação

---

## 📊 Gerenciamento de API Keys

### Listar Chaves
`GET /api/keys` (requer autenticação ADMIN)

### Criar Nova Chave
`POST /api/keys` (requer autenticação ADMIN)
```json
{
  "name": "Hotel Paradise",
  "description": "Integração com site do hotel"
}
```

### Revogar Chave
`PATCH /api/keys/:id/revoke`

### Ativar Chave
`PATCH /api/keys/:id/activate`

### Atualizar Rate Limit
`PATCH /api/keys/:id/rate-limit`
```json
{
  "rateLimit": 200
}
```

---

## 🎟️ Como Obter IDs de Ingressos

Você precisa do `ticketId` para fazer vendas. Para obter:

1. **Via API:** `GET /tickets/config` (requer autenticação ADMIN)
2. **Via Dashboard:** Menu **🎟️ Gerenciar Ingressos**

**Exemplo de resposta:**
```json
[
  {
    "id": "cmlxxxxxxxxxxxxx",
    "name": "Ingresso Inteira",
    "price": 75.00,
    "stock": 500,
    "ticketsPerUnit": 1
  },
  {
    "id": "cmlyyyyyyyyyyyyyy",
    "name": "Ingresso Meia",
    "price": 37.50,
    "stock": 300,
    "ticketsPerUnit": 1
  }
]
```

---

## 🔒 Segurança

✅ **Validações Implementadas:**
- JWT de cliente obrigatório no endpoint de compra
- API Key do site público validada internamente no backend
- Rate limiting por chave (padrão: 100 req/min)
- Validação de estoque em tempo real
- Verificação de preços no servidor (não confia no cliente)
- QR Codes únicos e criptograficamente seguros
- Expiração automática de tickets (30 dias no Redis)

⚠️ **Boas Práticas:**
- **NUNCA** exponha sua API Key no frontend
- Use HTTPS em produção
- Armazene chaves em variáveis de ambiente
- Monitore uso das chaves no dashboard admin
- Revogue chaves comprometidas imediatamente

---

## 🚀 Exemplo de Integração (JavaScript)

```javascript
async function comprarIngressos() {
  const response = await fetch('http://localhost:3000/api/public/purchase', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${customerToken}`
    },
    body: JSON.stringify({
      tickets: [
        { ticketId: 'cmlxxxxxxxxxxxxx', quantity: 2 }
      ],
      paymentMethod: 'PIX'
    })
  });

  const data = await response.json();

  if (data.success) {
    console.log('Ingressos gerados:', data.tickets);
    // Enviar QR Codes por email para o cliente
    enviarEmailComIngressos(data.tickets);
  } else {
    console.error('Erro:', data.error);
  }
}
```

---

## 📱 Integração com Portaria

Os QR Codes gerados são **automaticamente** disponibilizados na portaria via Redis:

- **Chave Redis:** `ticket:{qrCode}`
- **Expiração:** 30 dias
- **Validação:** Instantânea na catraca

O turista pode ir direto para a portaria sem passar pela bilheteria física!

---

## 🆘 Suporte

- **Dashboard Admin:** `/api-keys`
- **Documentação Completa:** `/api-keys` (seção de documentação)
- **Logs:** Verifique logs do servidor para debugging

---

**Desenvolvido para o Aquário de Ubatuba** 🐠
