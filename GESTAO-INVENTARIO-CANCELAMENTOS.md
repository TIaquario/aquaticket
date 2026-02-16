# Gestão de Inventário, Cancelamentos e Fechamento de Caixa

## 1. Sistema de Cancelamento de Pedidos

### Funcionalidades Implementadas

#### Backend (API)

**Serviço: `OrderCancellationService`**
- Localização: `src/services/OrderCancellationService.ts`

**Rotas:**

1. **GET /orders/:id/cancel-info**
   - Busca informações do pedido para confirmação de cancelamento
   - Retorna: dados do pedido, se pode cancelar e motivo (se não puder)
   - Permissão: CASHIER ou ADMIN

2. **POST /orders/:id/cancel**
   - Cancela um pedido
   - Body: `{ reason: string }`
   - Ações:
     - Invalida todos os QR codes no Redis
     - Marca ingressos como INVALID no PostgreSQL
     - Atualiza status do pedido para CANCELED
     - Devolve estoque dos tickets
     - Cria evento para Worker Fiscal emitir NF de Cancelamento
   - Permissão: CASHIER ou ADMIN

3. **GET /orders/canceled**
   - Lista pedidos cancelados
   - Query params: `startDate`, `endDate`, `limit`
   - Permissão: ADMIN

**Regras de Negócio:**
- ✅ Apenas pedidos PAID podem ser cancelados
- ❌ Pedidos com ingressos já utilizados NÃO podem ser cancelados
- ✅ O estoque é automaticamente devolvido
- ✅ Registra quem cancelou e quando
- ✅ Nota fiscal de cancelamento é enfileirada automaticamente

---

## 2. Sistema de Fechamento de Caixa

### Funcionalidades Implementadas

#### Backend (API)

**Serviço: `FechamentoCaixaService`**
- Localização: `src/services/FechamentoCaixaService.ts`

**Modelo de Dados:**
```typescript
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
  totalCancelado    Float    @default(0)
  quantidadeVendas  Int      @default(0)
  quantidadeCancela Int      @default(0)
  observacoes       String?
  status            FechamentoStatus @default(ABERTO)
}

enum FechamentoStatus {
  ABERTO
  FECHADO
}
```

**Rotas:**

1. **GET /caixa/resumo**
   - Gera resumo do turno atual
   - Retorna totais por forma de pagamento
   - Permissão: CASHIER ou ADMIN

2. **POST /caixa/fechar**
   - Fecha o caixa do turno
   - Body: `{ observacoes?: string }`
   - Registra todos os totais no banco
   - Permissão: CASHIER ou ADMIN

3. **GET /caixa/historico**
   - Lista histórico de fechamentos
   - Query params: `startDate`, `endDate`, `limit`, `all` (ADMIN only)
   - Permissão: CASHIER ou ADMIN

4. **GET /caixa/fechamento/:id**
   - Detalhes de um fechamento específico
   - Inclui vendas do período
   - Permissão: CASHIER (próprio) ou ADMIN (todos)

#### Frontend

**Página: `FechamentoCaixa.tsx`**
- Rota: `/fechamento-caixa`
- Permissão: CASHIER ou ADMIN

**Funcionalidades:**
- ✅ Resumo visual do turno
- ✅ Totais por forma de pagamento (Dinheiro, PIX, Débito, Crédito)
- ✅ Exibição de cortesias
- ✅ Exibição de cancelamentos
- ✅ Campo de observações
- ✅ Botão para imprimir fechamento
- ✅ Botão para fechar caixa
- ✅ Redirecionamento automático após fechamento

**Fluxo de Uso:**
1. Operador acessa "Fechar Caixa" no PDV
2. Sistema carrega resumo automático do turno
3. Operador confere valores
4. Adiciona observações (opcional)
5. Imprime comprovante (opcional)
6. Confirma fechamento
7. Sistema registra e redireciona para PDV

---

## 3. Sistema de Reimpressão

### Funcionalidades Implementadas

#### Backend (API)

**Serviço: `ReprintService`**
- Localização: `src/services/ReprintService.ts`

**Rotas:**

1. **GET /orders/recent**
   - Lista pedidos recentes
   - Query params: `limit` (padrão 20), `all` (ADMIN only)
   - Permissão: CASHIER ou ADMIN

2. **GET /orders/:id/reprint**
   - Busca dados completos para reimpressão
   - Valida permissões (dono ou ADMIN)
   - Permissão: CASHIER (próprios) ou ADMIN (todos)

3. **POST /orders/:id/reprint**
   - Registra reimpressão no log (auditoria)
   - Body: `{ reason?: string }`
   - Permissão: CASHIER (próprios) ou ADMIN (todos)

**Regras de Negócio:**
- ✅ Apenas pedidos PAID podem ser reimpressos
- ❌ Pedidos CANCELED NÃO podem ser reimpressos
- ✅ Registra data/hora/usuário de cada reimpressão
- ✅ CASHIER só vê e reimprime seus próprios pedidos
- ✅ ADMIN vê e reimprime qualquer pedido

#### Frontend

**Componente: `UltimasVendas.tsx`**
- Modal acessado via botão "📋 Últimas Vendas" no PDV

**Funcionalidades:**
- ✅ Lista últimas 20 vendas do operador
- ✅ Mostra status (Pago, Cancelado, Pendente)
- ✅ Exibe data/hora, itens e total
- ✅ Botão "🖨️ Reimprimir" em cada venda
- ✅ Confirmação antes de reimprimir
- ✅ Feedback visual durante reimpressão

**Fluxo de Uso:**
1. Operador clica em "Últimas Vendas" no PDV
2. Modal abre com lista de vendas
3. Operador encontra venda desejada
4. Clica em "Reimprimir"
5. Confirma ação
6. Sistema registra e imprime

---

## 4. Integração no PDV

### Botões Adicionados ao Header

1. **📋 Últimas Vendas**
   - Abre modal com últimas vendas
   - Permite reimpressão rápida

2. **💰 Fechar Caixa**
   - Redireciona para tela de fechamento
   - Resumo completo do turno

### Atalhos de Teclado

- **F1-F4**: Adicionar ingressos ao carrinho
- **F8**: Finalizar venda

---

## 5. Permissões (RBAC)

| Funcionalidade | ADMIN | CASHIER | GATE |
|----------------|-------|---------|------|
| Cancelar pedido | ✅ | ✅ | ❌ |
| Ver pedidos cancelados | ✅ | ❌ | ❌ |
| Ver resumo do turno | ✅ | ✅ | ❌ |
| Fechar caixa | ✅ | ✅ | ❌ |
| Ver histórico completo | ✅ | Próprio | ❌ |
| Reimprimir ingressos | ✅ | Próprio | ❌ |
| Ver últimas vendas | ✅ | Próprias | ❌ |

---

## 6. Banco de Dados

### Alterações no Schema

**Tabela Order:**
```sql
ALTER TABLE "Order" ADD COLUMN "canceledAt" TIMESTAMP(3);
ALTER TABLE "Order" ADD COLUMN "canceledBy" TEXT;
ALTER TABLE "Order" ADD COLUMN "cancelReason" TEXT;
```

**Nova Tabela FechamentoCaixa:**
- Registra cada fechamento de caixa
- Armazena totais consolidados
- Relaciona com usuário operador

---

## 7. Contingências e Segurança

### Cancelamento
- ✅ Validação de ingressos não utilizados
- ✅ Invalidação imediata no Redis
- ✅ Devolução automática de estoque
- ✅ Rastreabilidade (quem, quando, por quê)

### Fechamento de Caixa
- ✅ Cálculo automático (não permite edição manual)
- ✅ Registro permanente no banco
- ✅ Auditoria completa do turno

### Reimpressão
- ✅ Log de todas as reimpressões
- ✅ Controle de acesso por usuário
- ✅ Impossível reimprimir cancelados

---

## 8. Casos de Uso

### Exemplo 1: Erro na Venda
**Problema:** Operador vendeu ingresso errado

**Solução:**
1. Acessa "Últimas Vendas"
2. Encontra venda errada
3. *(Futuro: botão "Cancelar" direto no modal)*
4. Motivo: "Venda errada"
5. Sistema invalida QR codes
6. Devolve estoque
7. Operador faz venda correta

### Exemplo 2: Bobina de Papel Acabou
**Problema:** Impressora sem papel no meio da venda

**Solução:**
1. Troca bobina de papel
2. Acessa "Últimas Vendas"
3. Clica "Reimprimir" na última venda
4. Confirma
5. Ingressos impressos novamente

### Exemplo 3: Fim do Turno
**Problema:** Operador precisa bater o caixa

**Solução:**
1. Clica "Fechar Caixa"
2. Confere totais automaticamente calculados
3. Adiciona observações (ex: "Troco faltando R$ 50")
4. Imprime comprovante para conferência
5. Confirma fechamento
6. Sistema registra e bloqueia novas alterações nesse turno

---

## 9. Próximos Passos (Sugestões)

### Melhorias no Cancelamento
- [ ] Adicionar botão "Cancelar" direto no modal "Últimas Vendas"
- [ ] Permitir cancelamento parcial (apenas alguns ingressos)
- [ ] Exigir senha do gerente para cancelamentos acima de X reais

### Melhorias no Fechamento
- [ ] Gerar PDF do fechamento
- [ ] Enviar fechamento por email automaticamente
- [ ] Dashboard de comparação entre turnos
- [ ] Alertas de divergências (ex: muito dinheiro, pouco cartão)

### Melhorias na Reimpressão
- [ ] Limitar número de reimpressões por pedido
- [ ] Exigir justificativa obrigatória após N reimpressões
- [ ] Criar tabela ReprintLog para auditoria detalhada

### Relatórios
- [ ] Relatório de pedidos cancelados por período
- [ ] Relatório de reimpressões por operador
- [ ] Dashboard de performance por operador
- [ ] Gráfico de vendas por forma de pagamento

---

## 10. Troubleshooting

### Erro: "Pedido possui ingressos já utilizados"
**Causa:** Ingresso já foi usado na catraca
**Solução:** Não é possível cancelar. Apenas ADMIN pode forçar (funcionalidade futura)

### Erro: "Apenas pedidos pagos podem ser cancelados"
**Causa:** Tentando cancelar pedido PENDING
**Solução:** Aguardar finalização do pedido ou cancelar no banco manualmente

### Erro: "Não é possível reimprimir pedidos cancelados"
**Causa:** Pedido já foi cancelado
**Solução:** Criar nova venda

### Erro: "Caixa já fechado"
**Causa:** Tentando fechar caixa novamente
**Solução:** Novo turno abre automaticamente na próxima venda

---

## 11. Comandos Úteis

### Backend
```bash
# Iniciar servidor
npm start

# Rodar migrations
npx prisma migrate deploy

# Gerar Prisma Client
npx prisma generate
```

### Frontend
```bash
# Iniciar frontend
npm run dev

# Build para produção
npm run build
```

### Testes Manuais
```bash
# Testar cancelamento
curl -X POST http://localhost:3000/orders/{orderId}/cancel \
  -H "Authorization: Bearer {token}" \
  -H "Content-Type: application/json" \
  -d '{"reason":"Teste de cancelamento"}'

# Testar resumo do turno
curl http://localhost:3000/caixa/resumo \
  -H "Authorization: Bearer {token}"

# Testar fechamento
curl -X POST http://localhost:3000/caixa/fechar \
  -H "Authorization: Bearer {token}" \
  -H "Content-Type: application/json" \
  -d '{"observacoes":"Teste de fechamento"}'
```

---

**Documentação criada em:** 15/02/2026  
**Versão:** 1.0  
**Sistema:** AquaTicket - Aquário de Ubatuba
