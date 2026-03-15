# 📘 API Pública - Site do Cliente

API REST para o site público de vendas de ingressos do Aquário de Ubatuba.

## 🌐 Base URL

```
http://localhost:3000/api/public
```

## 📋 Índice

1. [Autenticação](#autenticação)
2. [Ingressos](#ingressos)
3. [Perfil do Cliente](#perfil-do-cliente)
4. [Compras](#compras)
5. [Pedidos](#pedidos)
6. [Informações Gerais](#informações-gerais)

---

## Autenticação

### Registro de Cliente

**POST** `/api/public/auth/register`

Cria uma nova conta de cliente.

**Body:**
```json
{
  "name": "João Silva",
  "email": "joao@email.com",
  "password": "senha123",
  "phone": "11999999999",
  "document": "12345678900"
}
```

**Response 201:**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "customer": {
    "id": "uuid",
    "name": "João Silva",
    "email": "joao@email.com"
  }
}
```

**Erros:**
- `400` - Campos obrigatórios faltando
- `400` - Senha deve ter no mínimo 6 caracteres
- `400` - Email inválido
- `409` - Email já cadastrado

---

### Login

**POST** `/api/public/auth/login`

Autentica um cliente existente.

**Body:**
```json
{
  "email": "joao@email.com",
  "password": "senha123"
}
```

**Response 200:**
```json
{
  "token": "eyJhbGciOiJIUzI1NiIs...",
  "customer": {
    "id": "uuid",
    "name": "João Silva",
    "email": "joao@email.com",
    "phone": "11999999999"
  }
}
```

**Erros:**
- `401` - Email ou senha incorretos
- `403` - Conta inativa

---

### Esqueci Minha Senha

**POST** `/api/public/auth/forgot-password`

Solicita recuperação de senha.

**Body:**
```json
{
  "email": "joao@email.com"
}
```

**Response 200:**
```json
{
  "message": "Se o email existir, você receberá instruções para redefinir sua senha"
}
```

💡 **Nota:** Sempre retorna sucesso para não expor se o email existe no sistema.

---

### Redefinir Senha

**POST** `/api/public/auth/reset-password`

Redefine a senha usando o token recebido por email.

**Body:**
```json
{
  "token": "abc123def456",
  "newPassword": "novaSenha123"
}
```

**Response 200:**
```json
{
  "message": "Senha redefinida com sucesso"
}
```

**Erros:**
- `400` - Token inválido ou expirado
- `400` - Senha deve ter no mínimo 6 caracteres

---

## Ingressos

### Listar Ingressos Disponíveis

**GET** `/api/public/tickets`

Lista todos os ingressos disponíveis para compra.

**Headers:** Nenhum (rota pública)

**Response 200:**
```json
[
  {
    "id": "uuid",
    "name": "Adulto",
    "description": "Entrada adulto acima de 12 anos",
    "price": 50.00,
    "stock": 100,
    "ticketsPerUnit": 1,
    "available": true
  },
  {
    "id": "uuid",
    "name": "Infantil",
    "description": "Crianças de 6 a 12 anos",
    "price": 25.00,
    "stock": 150,
    "ticketsPerUnit": 1,
    "available": true
  },
  {
    "id": "uuid",
    "name": "Combo Família",
    "description": "2 adultos + 2 crianças",
    "price": 120.00,
    "stock": 50,
    "ticketsPerUnit": 4,
    "available": true
  }
]
```

---

### Detalhes de um Ingresso

**GET** `/api/public/tickets/:id`

Busca informações detalhadas de um ingresso específico.

**Headers:** Nenhum (rota pública)

**Response 200:**
```json
{
  "id": "uuid",
  "name": "Adulto",
  "description": "Entrada adulto acima de 12 anos",
  "price": 50.00,
  "stock": 100,
  "ticketsPerUnit": 1,
  "available": true,
  "details": {
    "validade": "Válido por 1 dia",
    "restricoes": "Proibido reentrada",
    "inclui": [
      "Acesso a todas as áreas",
      "Guia digital gratuito"
    ]
  }
}
```

**Erros:**
- `404` - Ingresso não encontrado

---

## Perfil do Cliente

🔒 **Rotas protegidas** - Requerem token JWT no header `Authorization: Bearer {token}`

### Buscar Perfil

**GET** `/api/public/profile`

Retorna os dados do cliente autenticado.

**Headers:**
```
Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
```

**Response 200:**
```json
{
  "id": "uuid",
  "name": "João Silva",
  "email": "joao@email.com",
  "phone": "11999999999",
  "document": "12345678900",
  "emailVerified": false,
  "isActive": true,
  "createdAt": "2026-02-16T10:00:00Z"
}
```

**Erros:**
- `401` - Token inválido ou expirado

---

### Atualizar Perfil

**PUT** `/api/public/profile`

Atualiza dados do perfil do cliente.

**Headers:**
```
Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
```

**Body:**
```json
{
  "name": "João Pedro Silva",
  "phone": "11988887777",
  "document": "12345678900"
}
```

**Response 200:**
```json
{
  "id": "uuid",
  "name": "João Pedro Silva",
  "email": "joao@email.com",
  "phone": "11988887777",
  "document": "12345678900",
  "updatedAt": "2026-02-16T12:00:00Z"
}
```

**Erros:**
- `401` - Token inválido
- `400` - Dados inválidos

---

## Compras

### Realizar Compra

**POST** `/api/public/purchase`

Realiza a compra de ingressos.

**Headers:**
```
Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
```

**Body:**
```json
{
  "tickets": [
    {
      "ticketId": "uuid-adulto",
      "quantity": 2
    },
    {
      "ticketId": "uuid-infantil",
      "quantity": 1
    }
  ],
  "paymentMethod": "PIX",
  "customerData": {
    "name": "João Silva",
    "email": "joao@email.com",
    "phone": "11999999999",
    "document": "12345678900"
  }
}
```

💡 **Nota:** Se `customerData` não for fornecido, usa os dados do perfil do cliente autenticado.

**Métodos de pagamento:**
- `PIX` - Pagamento via PIX
- `CREDIT_CARD` - Cartão de crédito (em desenvolvimento)

**Response 201:**
```json
{
  "orderId": "uuid",
  "total": 125.00,
  "paymentMethod": "PIX",
  "status": "PENDING",
  "payment": {
    "qrCode": "00020126580014BR.GOV.BCB.PIX...",
    "qrCodeBase64": "data:image/png;base64,iVBORw0KG...",
    "txid": "abc123",
    "expiresAt": "2026-02-16T13:00:00Z"
  },
  "tickets": [
    {
      "name": "Adulto",
      "quantity": 2,
      "qrTokens": ["token1", "token2"]
    },
    {
      "name": "Infantil",
      "quantity": 1,
      "qrTokens": ["token3"]
    }
  ]
}
```

**Erros:**
- `400` - Nenhum ingresso selecionado
- `400` - Método de pagamento inválido
- `400` - Estoque insuficiente
- `401` - Token inválido

---

## Pedidos

### Listar Meus Pedidos

**GET** `/api/public/orders`

Lista todos os pedidos do cliente autenticado.

**Headers:**
```
Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
```

**Response 200:**
```json
[
  {
    "id": "uuid",
    "orderId": "uuid-order",
    "total": 125.00,
    "status": "PAID",
    "createdAt": "2026-02-16T10:00:00Z",
    "Order": {
      "id": "uuid-order",
      "total": 125.00,
      "status": "PAID",
      "OrderItem": [
        {
          "id": "uuid-item",
          "quantity": 2,
          "price": 50.00,
          "Ticket": {
            "name": "Adulto",
            "description": "Entrada adulto"
          },
          "TicketInstance": [
            {
              "id": "uuid-ticket-1",
              "qrCode": "encrypted-qr-code-1",
              "status": "VALID"
            },
            {
              "id": "uuid-ticket-2",
              "qrCode": "encrypted-qr-code-2",
              "status": "USED"
            }
          ]
        }
      ],
      "Transaction": [
        {
          "paymentMethod": "PIX",
          "amount": 125.00,
          "status": "approved"
        }
      ]
    }
  }
]
```

---

### Detalhes de um Pedido

**GET** `/api/public/orders/:id`

Busca detalhes de um pedido específico do cliente.

**Headers:**
```
Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
```

**Response 200:**
```json
{
  "id": "uuid",
  "orderId": "uuid-order",
  "total": 125.00,
  "status": "PAID",
  "createdAt": "2026-02-16T10:00:00Z",
  "Order": {
    "id": "uuid-order",
    "total": 125.00,
    "status": "PAID",
    "OrderItem": [...],
    "Transaction": [...]
  }
}
```

**Erros:**
- `404` - Pedido não encontrado ou não pertence ao cliente

---

### Baixar Ingressos

**GET** `/api/public/orders/:id/tickets`

Retorna os ingressos de um pedido para impressão/download.

**Headers:**
```
Authorization: Bearer eyJhbGciOiJIUzI1NiIs...
```

**Response 200:**
```json
{
  "tickets": [
    {
      "name": "Adulto",
      "qrCode": "encrypted-qr-code-1",
      "status": "VALID"
    },
    {
      "name": "Adulto",
      "qrCode": "encrypted-qr-code-2",
      "status": "USED"
    },
    {
      "name": "Infantil",
      "qrCode": "encrypted-qr-code-3",
      "status": "VALID"
    }
  ]
}
```

**Erros:**
- `404` - Pedido não encontrado

---

## Informações Gerais

### Informações do Aquário

**GET** `/api/public/info`

Retorna informações gerais sobre o Aquário de Ubatuba.

**Headers:** Nenhum (rota pública)

**Response 200:**
```json
{
  "name": "Aquário de Ubatuba",
  "description": "O maior aquário da América Latina",
  "address": {
    "street": "Rua Guarani, 859",
    "city": "Ubatuba",
    "state": "SP",
    "zipCode": "11680-000"
  },
  "contact": {
    "phone": "(12) 3833-5000",
    "email": "contato@aquariodeubatuba.com.br",
    "website": "https://aquariodeubatuba.com.br"
  },
  "hours": {
    "weekdays": "10:00 - 18:00",
    "weekends": "09:00 - 19:00"
  },
  "social": {
    "facebook": "aquariodeubatuba",
    "instagram": "@aquariodeubatuba",
    "youtube": "aquariodeubatuba"
  }
}
```

---

### Health Check

**GET** `/api/public/health`

Verifica se a API está funcionando.

**Headers:** Nenhum (rota pública)

**Response 200:**
```json
{
  "status": "ok",
  "timestamp": "2026-02-16T12:00:00Z",
  "service": "aquaticket-public-api",
  "version": "1.0.0"
}
```

---

## 🔒 Autenticação

### Token JWT

Após login ou registro bem-sucedido, você receberá um token JWT:

```json
{
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

Use este token em todas as rotas protegidas:

```http
GET /api/public/profile
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

### Validade do Token

- **Expiração:** 7 dias
- **Renovação:** Faça login novamente para obter novo token

---

## 📝 Códigos de Status

| Código | Descrição |
|--------|-----------|
| `200` | Sucesso |
| `201` | Criado com sucesso |
| `400` | Requisição inválida |
| `401` | Não autenticado |
| `403` | Não autorizado |
| `404` | Não encontrado |
| `409` | Conflito (recurso já existe) |
| `500` | Erro interno do servidor |

---

## 🌐 CORS

A API aceita requisições de qualquer origem em desenvolvimento.

Em produção, configure apenas origens confiáveis:

```typescript
server.register(cors, {
  origin: ['https://aquaticket.com.br'],
  credentials: true
});
```

---

## 🧪 Exemplos de Uso

### JavaScript (Fetch API)

```javascript
// Registro
const response = await fetch('http://localhost:3000/api/public/auth/register', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    name: 'João Silva',
    email: 'joao@email.com',
    password: 'senha123'
  })
});

const { token, customer } = await response.json();

// Salvar token
localStorage.setItem('token', token);

// Buscar ingressos
const ticketsResponse = await fetch('http://localhost:3000/api/public/tickets');
const tickets = await ticketsResponse.json();

// Comprar (com autenticação)
const purchaseResponse = await fetch('http://localhost:3000/api/public/purchase', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  },
  body: JSON.stringify({
    tickets: [
      { ticketId: tickets[0].id, quantity: 2 }
    ],
    paymentMethod: 'PIX'
  })
});

const purchase = await purchaseResponse.json();
console.log('QR Code PIX:', purchase.payment.qrCodeBase64);
```

### React + Context API

```typescript
// AuthContext.tsx
const login = async (email: string, password: string) => {
  const response = await fetch('http://localhost:3000/api/public/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  
  const { token, customer } = await response.json();
  
  localStorage.setItem('token', token);
  setCustomer(customer);
  setToken(token);
};

// Component
const { token } = useAuth();

const fetchOrders = async () => {
  const response = await fetch('http://localhost:3000/api/public/orders', {
    headers: {
      'Authorization': `Bearer ${token}`
    }
  });
  
  const orders = await response.json();
  setOrders(orders);
};
```

---

## 📚 Recursos Adicionais

- [Documentação Completa](../DOCUMENTACAO.md)
- [Guia de Início Rápido](../QUICKSTART.md)
- [Contribuindo](../CONTRIBUTING.md)

---

**Versão:** 1.0.0  
**Atualizado em:** 16/02/2026
