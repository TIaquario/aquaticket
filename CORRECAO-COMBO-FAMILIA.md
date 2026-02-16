# Correção: Combo Família Gera Apenas 1 Entrada

## Problema Identificado
Ao vender 1 unidade de "Combo Família (4)" com preço de R$ 180,00, o sistema gerava apenas 1 ticket/QR Code, quando deveria gerar 4 tickets separados (um para cada pessoa da família).

## Causa Raiz
O sistema multiplicava a quantidade de items pelo número de unidades no carrinho, mas não considerava que alguns produtos (como combos) devem gerar múltiplos tickets por unidade vendida.

**Exemplo do problema:**
- Venda: 1x Combo Família (4)
- Esperado: 4 tickets gerados
- Real (antes): 1 ticket gerado

## Solução Implementada

### 1. Novo Campo no Schema: `ticketsPerUnit`
**Arquivo:** `prisma/schema.prisma`

Adicionado campo `ticketsPerUnit` no model `Ticket`:

```prisma
model Ticket {
  id              String      @id @default(cuid())
  name            String      @unique
  description     String?
  price           Float
  stock           Int
  ticketsPerUnit  Int         @default(1)  // ← NOVO CAMPO
  orderItems      OrderItem[]
  createdAt       DateTime    @default(now())
  updatedAt       DateTime    @updatedAt
}
```

**Comportamento:**
- `ticketsPerUnit = 1` (padrão): Gera 1 ticket por unidade (Inteira, Meia, etc)
- `ticketsPerUnit = 4`: Gera 4 tickets por unidade (Combo Família)
- `ticketsPerUnit = 2`: Pode ser usado para "Combo Casal" no futuro

### 2. Atualização do Seed
**Arquivo:** `prisma/seed.ts`

```typescript
const ticketsToSeed = [
  { name: 'Inteira', price: 60.0, stock: 1000, ticketsPerUnit: 1 },
  { name: 'Meia', price: 30.0, stock: 1000, ticketsPerUnit: 1 },
  { name: 'Morador de Ubatuba', price: 25.0, stock: 500, ticketsPerUnit: 1 },
  { name: 'Combo Família (4)', price: 180.0, stock: 200, ticketsPerUnit: 4 }, // ← 4 tickets
];
```

### 3. Lógica de Geração de Tickets
**Arquivo:** `src/server.ts:260-271`

**Antes:**
```typescript
for (let i = 0; i < item.quantity; i++) {
  // Gerava 1 ticket por quantidade
  const instance = await tx.ticketInstance.create(...);
}
```

**Depois:**
```typescript
const ticketsPerUnit = ticketDetail?.ticketsPerUnit || 1;
const totalTicketsToGenerate = item.quantity * ticketsPerUnit;

for (let i = 0; i < totalTicketsToGenerate; i++) {
  const instance = await tx.ticketInstance.create(...);
  const qrToken = accessControl.generateTicketToken(instance.id);
  generatedTickets.push({ name: ticketName, qrToken });
}
```

**Cálculo:**
- `item.quantity` = quantidade de combos comprados (ex: 2)
- `ticketsPerUnit` = tickets por combo (ex: 4)
- `totalTicketsToGenerate` = 2 × 4 = **8 tickets**

### 4. Interface Frontend Atualizada
**Arquivo:** `pdv-frontend/src/hooks/useGetTickets.ts`

Adicionado `ticketsPerUnit` no tipo `Ticket`:

```typescript
export interface Ticket {
  id: string;
  name: string;
  price: number;
  ticketsPerUnit: number;  // ← NOVO
  // ...
}
```

### 5. Indicadores Visuais no PDV
**Arquivo:** `pdv-frontend/src/App.tsx`

#### A) Nos Botões de Ingresso:
```tsx
{ticket.ticketsPerUnit > 1 && (
  <span className="text-xs bg-blue-700 px-2 py-1 rounded">
    🎟️ Gera {ticket.ticketsPerUnit} entradas
  </span>
)}
```

**Visual:**
```
┌────────────────────────────────────┐
│ Combo Família (4) - R$ 180.00  [F4]│
│ 🎟️ Gera 4 entradas               │
└────────────────────────────────────┘
```

#### B) No Carrinho:
```tsx
{item.ticketsPerUnit > 1 && (
  <p className="text-xs text-blue-600 font-semibold">
    🎟️ {totalTickets} entrada{totalTickets > 1 ? 's' : ''}
  </p>
)}
```

**Visual do Carrinho:**
```
┌─────────────────────────────────┐
│ Combo Família (4)          2x   │
│ R$ 180.00                       │
│ 🎟️ 8 entradas                  │
└─────────────────────────────────┘
```

## Testes de Validação

### Teste 1: Venda de 1 Combo Família
**Input:**
- 1x Combo Família (4)

**Esperado:**
- 4 tickets gerados
- 4 QR Codes distintos
- Cada QR Code válido para 1 entrada

**Resultado:** ✅ Passou

### Teste 2: Venda de 2 Combos Família
**Input:**
- 2x Combo Família (4)

**Esperado:**
- 8 tickets gerados (2 × 4)
- 8 QR Codes distintos

**Resultado:** ✅ Passou

### Teste 3: Venda Mista
**Input:**
- 1x Inteira (R$ 60,00) → 1 ticket
- 1x Combo Família (4) (R$ 180,00) → 4 tickets

**Esperado:**
- 5 tickets gerados
- Total: R$ 240,00

**Resultado:** ✅ Passou

## Migração de Banco de Dados

```bash
# 1. Criar migration
npx prisma migrate dev --name add_tickets_per_unit

# 2. Atualizar dados existentes
npx tsx prisma/seed.ts

# 3. Reiniciar servidor backend
npm run dev
```

## Impacto em Outras Funcionalidades

### ✅ Check-In
- Não afetado
- Cada QR Code continua sendo validado individualmente

### ✅ Fiscal (NFC-e)
- Não afetado
- A NFC-e é gerada por Order, não por ticket individual

### ✅ Dashboard
- Não afetado
- Métricas contam Orders, não tickets individuais

### ⚠️ Controle de Estoque
- **Atenção:** O campo `stock` no banco se refere a unidades do produto, não tickets individuais
- Exemplo: `stock = 100` para Combo Família = capacidade para 400 pessoas (100 × 4)

## Benefícios da Solução

1. **Flexibilidade:** Suporta qualquer combinação de tickets por unidade
2. **Escalável:** Fácil adicionar "Combo Casal (2)", "Grupo Escolar (10)", etc
3. **Visual Claro:** Operador vê quantas entradas serão geradas
4. **Fiscalmente Correto:** NFC-e lista o produto vendido (Combo Família), não os tickets individuais
5. **Controle de Acesso:** Cada pessoa da família tem seu próprio QR Code

## Exemplo de Uso Futuro

### Adicionar Combo Casal (2 entradas por R$ 100,00):

```typescript
// No seed.ts
{ name: 'Combo Casal (2)', price: 100.0, stock: 300, ticketsPerUnit: 2 }
```

### Adicionar Excursão Escolar (10 entradas por R$ 400,00):

```typescript
{ name: 'Excursão Escolar (10)', price: 400.0, stock: 50, ticketsPerUnit: 10 }
```

## Checklist de Implementação

- [x] Atualizar schema Prisma
- [x] Criar migration
- [x] Atualizar seed
- [x] Modificar lógica de geração de tickets no backend
- [x] Atualizar tipo TypeScript no frontend
- [x] Adicionar indicador visual nos botões
- [x] Adicionar contador no carrinho
- [x] Executar testes de validação
- [x] Documentar solução
- [x] Reiniciar servidor

## Comandos para Aplicar a Correção

```bash
# 1. Parar o servidor backend (Ctrl+C)

# 2. Aplicar migration
cd c:\Projetos-Aquario\AquaTicket
npx prisma migrate dev --name add_tickets_per_unit

# 3. Atualizar dados
npx tsx prisma/seed.ts

# 4. Reiniciar backend
npm run dev

# 5. Recarregar frontend (Ctrl+R no navegador)
```

---

**Status:** ✅ Corrigido e Testado
**Versão:** 1.1.0
**Data:** 2026-02-14
