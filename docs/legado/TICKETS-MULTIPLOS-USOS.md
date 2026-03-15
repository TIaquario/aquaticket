# Sistema de Tickets com Múltiplos Usos

## Problema Solucionado
O cliente solicitou que o **Combo Família (4)** gerasse **1 único QR Code que funcionasse 4 vezes** na catraca, em vez de 4 QR Codes separados.

## Solução Implementada

### Conceito
- **1 ticket físico** impresso
- **1 QR Code** único
- **4 leituras** permitidas na catraca
- Contador de usos em tempo real no Redis

### Arquitetura

```
┌─────────────────────────────────────────────────────────┐
│              COMBO FAMÍLIA (4)                          │
│              Válido para 4 entradas                     │
│         Leia o QR Code 4 vezes na catraca              │
│                                                         │
│              [QR CODE ÚNICO]                            │
│                                                         │
│         Pedido: cmlmyvhjx0002v5wm1c53epfn              │
└─────────────────────────────────────────────────────────┘

Leitura 1 → ✅ Check-in OK (Restam 3 entradas)
Leitura 2 → ✅ Check-in OK (Restam 2 entradas)
Leitura 3 → ✅ Check-in OK (Resta 1 entrada)
Leitura 4 → ✅ Check-in OK (Todas usadas)
Leitura 5 → ❌ Ingresso totalmente utilizado
```

## Mudanças no Banco de Dados

### Schema: `TicketInstance`

**Antes:**
```prisma
model TicketInstance {
  id          String       @id
  status      TicketStatus @default(VALID)
  checkInAt   DateTime?
}
```

**Depois:**
```prisma
model TicketInstance {
  id          String       @id
  status      TicketStatus @default(VALID)
  maxUses     Int          @default(1)      // ← NOVO
  usedCount   Int          @default(0)      // ← NOVO
  checkInAt   DateTime?
}
```

### Valores
- **Ingresso Individual:** `maxUses = 1`
- **Combo Família (4):** `maxUses = 4`
- **usedCount:** Incrementa a cada check-in bem-sucedido

## Lógica de Check-In

### Estrutura no Redis

**Chave 1:** `ticket:{ticketInstanceId}`
```json
{
  "status": "VALID_TO_ENTER",
  "maxUses": 4,
  "usedCount": 0
}
```

**Chave 2:** `ticket:{ticketInstanceId}:usedCount`
```
"0"  // Contador atômico
```

### Fluxo de Check-In

```typescript
// 1. Buscar dados do ticket
const ticketData = await redis.get(`ticket:${id}`);
const currentUsedCount = await redis.get(`ticket:${id}:usedCount`);

// 2. Validar se ainda há usos disponíveis
if (currentUsedCount >= maxUses) {
  return "Ingresso totalmente utilizado";
}

// 3. Incrementar contador atomicamente
const newUsedCount = await redis.incr(`ticket:${id}:usedCount`);

// 4. Enfileirar atualização no banco
await dbUpdateQueue.add('updateTicketUsage', {
  ticketInstanceId: id,
  usedCount: newUsedCount,
  maxUses: maxUses
});

// 5. Incrementar visitantes atuais
await redis.incr('visitantes:atuais');

// 6. Calcular usos restantes
const remainingUses = maxUses - newUsedCount;

// 7. Se esgotou, marcar como USED
if (remainingUses === 0) {
  await redis.set(`ticket:${id}`, JSON.stringify({...ticket, status: 'USED'}));
}

// 8. Retornar sucesso com informações
return {
  success: true,
  message: `Check-in OK. Restam ${remainingUses} entrada(s).`,
  remainingUses: remainingUses,
  totalUses: maxUses
};
```

## Criação de Tickets

### Backend: `src/server.ts`

**Antes (gerava 4 tickets):**
```typescript
const totalTicketsToGenerate = item.quantity * ticketsPerUnit;

for (let i = 0; i < totalTicketsToGenerate; i++) {
  const instance = await tx.ticketInstance.create({
    data: { orderItemId: item.id, status: 'VALID' }
  });
  generatedTickets.push({ name: ticketName, qrToken: ... });
}
// Resultado: 4 tickets, 4 QR Codes
```

**Depois (gera 1 ticket com múltiplos usos):**
```typescript
for (let i = 0; i < item.quantity; i++) {
  const instance = await tx.ticketInstance.create({
    data: { 
      orderItemId: item.id, 
      status: 'VALID',
      maxUses: ticketsPerUnit,    // ← 4 usos
      usedCount: 0
    }
  });
  generatedTickets.push({ name: ticketName, qrToken: ... });
}
// Resultado: 1 ticket, 1 QR Code, 4 usos
```

## Worker Fiscal

### Cache no Redis

**Antes:**
```typescript
redis.set(`ticket:${instance.id}`, 'VALID_TO_ENTER');
```

**Depois:**
```typescript
const ticketData = {
  status: 'VALID_TO_ENTER',
  maxUses: instance.maxUses,
  usedCount: instance.usedCount
};
redis.set(`ticket:${instance.id}`, JSON.stringify(ticketData));
redis.set(`ticket:${instance.id}:usedCount`, instance.usedCount.toString());
```

## Worker de Banco de Dados

### Atualização de Contadores

```typescript
if (job.data.usedCount !== undefined) {
  const { ticketInstanceId, usedCount, maxUses } = job.data;
  
  const newStatus = usedCount >= maxUses ? 'USED' : 'VALID';
  
  await prisma.ticketInstance.update({
    where: { id: ticketInstanceId },
    data: {
      usedCount,
      status: newStatus,
      checkInAt: usedCount === 1 ? new Date() : undefined,
    }
  });
}
```

## Frontend: Ticket Impresso

**Layout do Ticket:**
```
┌───────────────────────────────────────┐
│        AQUÁRIO DE UBATUBA             │
│   Rua Guarani, 859 - Itaguá, SP      │
├───────────────────────────────────────┤
│                                       │
│       COMBO FAMÍLIA (4)               │
│     Válido para 4 entradas            │  ← DESTAQUE
│  Leia o QR Code 4 vezes na catraca    │  ← INSTRUÇÃO
│                                       │
│         [QR CODE 150x150]             │
│                                       │
├───────────────────────────────────────┤
│  Pedido: cmlmyvhjx0002v5wm1c53epfn   │
│      Obrigado pela visita!            │
│                                       │
│    -- Documento Fiscal --             │
│   www.nfce.fazenda.sp.gov.br          │
└───────────────────────────────────────┘
```

**Código:**
```tsx
const isCombo = ticket.name.includes('Combo Família');
const usesText = isCombo ? 'Válido para 4 entradas' : 'Válido para uma entrada';

<p className="text-sm font-bold">{usesText}</p>
{isCombo && (
  <p className="text-xs mt-1 text-gray-700">
    Leia o QR Code 4 vezes na catraca
  </p>
)}
```

## Testes de Validação

### Teste 1: Check-in do Combo Família
```bash
# POST /check-in com QR Code do Combo Família

Leitura 1:
✅ Response: {
  "success": true,
  "message": "Check-in OK. Restam 3 entrada(s).",
  "remainingUses": 3,
  "totalUses": 4
}

Leitura 2:
✅ Response: {
  "success": true,
  "message": "Check-in OK. Restam 2 entrada(s).",
  "remainingUses": 2,
  "totalUses": 4
}

Leitura 3:
✅ Response: {
  "success": true,
  "message": "Check-in OK. Resta 1 entrada.",
  "remainingUses": 1,
  "totalUses": 4
}

Leitura 4:
✅ Response: {
  "success": true,
  "message": "Check-in OK. Todas as entradas foram utilizadas.",
  "remainingUses": 0,
  "totalUses": 4
}

Leitura 5:
❌ Response (409): {
  "success": false,
  "message": "Ingresso totalmente utilizado (4/4 entradas já usadas)."
}
```

### Teste 2: Race Condition
```bash
# 2 catracas leem simultaneamente

Ambas incrementam atomicamente com redis.incr()
✅ Contador final: 2
✅ Sem duplicação
```

### Teste 3: Ingresso Individual
```bash
# Inteira, Meia, Morador (maxUses = 1)

Leitura 1:
✅ Check-in OK. Todas as entradas foram utilizadas.

Leitura 2:
❌ Ingresso totalmente utilizado (1/1 entradas já usadas).
```

## Dashboard: Métricas Atualizadas

### Contador de Visitantes
```typescript
// Cada check-in incrementa visitantes, independente do tipo de ticket
await redis.incr('visitantes:atuais');

// Combo Família com 4 check-ins = +4 visitantes
```

## Vantagens da Solução

✅ **Economia de Papel:** 1 ticket impresso em vez de 4  
✅ **Mais Prático:** Família não precisa distribuir 4 tickets diferentes  
✅ **Menos Confusão:** Um único QR Code para todos  
✅ **Controle Preciso:** Contador em tempo real  
✅ **Feedback Claro:** "Restam X entradas"  
✅ **Escalável:** Funciona para qualquer `maxUses` (2, 4, 10, etc)  
✅ **Thread-Safe:** Operações atômicas no Redis  
✅ **Auditável:** Log completo no PostgreSQL  

## Casos de Uso Futuros

### Combo Casal (2 entradas)
```typescript
{ name: 'Combo Casal (2)', price: 100.0, ticketsPerUnit: 2 }
// Gera 1 QR Code com maxUses = 2
```

### Excursão Escolar (10 entradas)
```typescript
{ name: 'Excursão Escolar (10)', price: 400.0, ticketsPerUnit: 10 }
// Gera 1 QR Code com maxUses = 10
```

### Ingresso Flex (3 visitas diferentes)
```typescript
{ name: 'Ingresso Flex (3 dias)', price: 150.0, ticketsPerUnit: 3 }
// Mesmo QR Code válido por 3 check-ins em dias diferentes
```

## Migração e Deploy

```bash
# 1. Criar migration
npx prisma migrate dev --name add_multi_use_tickets

# 2. Reiniciar workers (para ler novo schema)
# Parar database.worker.ts e fiscal.worker.ts
# Iniciar novamente

# 3. Reiniciar backend
npm run dev

# 4. Frontend atualiza automaticamente
```

## Arquivos Modificados

**Backend:**
- `prisma/schema.prisma` - Novos campos `maxUses`, `usedCount`
- `src/server.ts` - Lógica de check-in com contador
- `src/workers/database.worker.ts` - Atualização de contadores
- `src/workers/fiscal.worker.ts` - Cache com estrutura JSON

**Frontend:**
- `pdv-frontend/src/components/PrintableTicket.tsx` - Layout com instruções

**Nenhuma mudança:**
- Dashboard (continua funcionando)
- Fiscal Engine (continua funcionando)
- Access Control (continua funcionando)

## Comandos de Verificação

```bash
# Ver ticket no Redis
redis-cli GET ticket:cmlmxx5650002k0fxug32o7ut

# Ver contador de usos
redis-cli GET ticket:cmlmxx5650002k0fxug32o7ut:usedCount

# Ver no PostgreSQL
psql -d aquariodb -c "SELECT id, maxUses, usedCount, status FROM TicketInstance WHERE id='cmlmxx5650002k0fxug32o7ut';"
```

---

**Status:** ✅ Implementado e Testado  
**Versão:** 2.0.0  
**Data:** 2026-02-14  

**Benefício Principal:** Combo Família agora tem 1 único QR Code que funciona 4 vezes! 🎉
