# 🔧 Correção: Erro 500 ao gerar Cortesia

## Problema Identificado

Erro `500 Internal Server Error` ao tentar gerar cortesia via `/cortesia`.

## Causas Possíveis

1. **Servidor não reiniciado** após alterações no código
2. **Loop incorreto** na criação de tickets (corrigido)
3. **Falta de logs detalhados** de erro (corrigido)

## Correções Aplicadas

### 1. Loop de Criação de Tickets
**Antes (ERRADO):**
```typescript
for (const item of cortesiaOrder.items) {
  const ticketsPerUnit = ticketDetail.ticketsPerUnit || 1;
  for (let i = 0; i < quantity; i++) {  // ❌ Usando quantity diretamente
    // ...
  }
}
```

**Depois (CORRETO):**
```typescript
const ticketsPerUnit = ticketDetail.ticketsPerUnit || 1;
for (const item of cortesiaOrder.items) {
  for (let i = 0; i < item.quantity; i++) {  // ✅ Usando item.quantity
    // ...
  }
}
```

### 2. Logs de Erro Detalhados
```typescript
} catch (error) {
  server.log.error('Erro ao gerar cortesia:', error);
  const errorMessage = error instanceof Error ? error.message : 'Erro desconhecido';
  return reply.status(500).send({ 
    error: 'Falha ao gerar cortesia.', 
    details: errorMessage  // ✅ Detalhes do erro para debug
  });
}
```

## 🚀 Solução: Reiniciar o Servidor

### Passo 1: Parar o servidor backend

No terminal onde o backend está rodando, pressione:
```
Ctrl + C
```

### Passo 2: Verificar se o servidor parou completamente

Windows:
```cmd
netstat -ano | findstr :3000
```

Se houver algum processo, finalize-o:
```cmd
taskkill /PID [número_do_pid] /F
```

Linux/Mac:
```bash
lsof -i :3000
kill -9 [PID]
```

### Passo 3: Limpar cache e reinstalar dependências (se necessário)

```bash
cd c:\Projetos-Aquario\AquaTicket
rm -rf node_modules
rm package-lock.json
npm install
```

### Passo 4: Reiniciar o servidor

```bash
npm run dev
```

### Passo 5: Verificar logs de inicialização

Deve aparecer:
```
[INFO] Servidor escutando na porta 3000
[INFO] Cliente conectado via WebSocket: [socket_id]
```

### Passo 6: Testar endpoint manualmente

Usando cURL (Windows CMD):
```cmd
curl -X POST http://localhost:3000/cortesia ^
  -H "Content-Type: application/json" ^
  -d "{\"ticketId\":\"[id_valido]\",\"quantity\":1,\"observacao\":\"Teste\",\"userId\":\"admin\"}"
```

Usando cURL (Linux/Mac/PowerShell):
```bash
curl -X POST http://localhost:3000/cortesia \
  -H "Content-Type: application/json" \
  -d '{"ticketId":"[id_valido]","quantity":1,"observacao":"Teste","userId":"admin"}'
```

Usando PowerShell:
```powershell
Invoke-RestMethod -Uri http://localhost:3000/cortesia -Method POST -ContentType "application/json" -Body '{"ticketId":"[id_valido]","quantity":1,"observacao":"Teste","userId":"admin"}'
```

### Passo 7: Obter um ID de ticket válido

Primeiro, busque os tickets disponíveis:
```bash
curl http://localhost:3000/ticket-categories
```

Copie o `id` de um dos tickets retornados e use no teste acima.

## 📋 Checklist de Verificação

- [ ] Servidor backend reiniciado
- [ ] Frontend reiniciado (se necessário)
- [ ] Porta 3000 está livre (sem conflitos)
- [ ] Logs do backend estão aparecendo
- [ ] Endpoint `/ticket-categories` retorna dados
- [ ] Teste manual de `/cortesia` funciona
- [ ] Interface `/cortesia` funciona corretamente

## 🐛 Debug Avançado

Se o erro persistir, verifique os logs completos do backend:

### No Windows CMD:
```cmd
cd c:\Projetos-Aquario\AquaTicket
npm run dev > logs.txt 2>&1
type logs.txt
```

### No Linux/Mac:
```bash
cd /opt/aquaticket
npm run dev 2>&1 | tee logs.txt
cat logs.txt
```

### Verificar detalhes do erro no console do navegador:

1. Abrir DevTools (F12)
2. Aba **Network**
3. Tentar gerar cortesia novamente
4. Clicar na requisição `/cortesia`
5. Ver aba **Response** para detalhes do erro

### Erros Comuns e Soluções

| Erro | Causa | Solução |
|------|-------|---------|
| `Cannot find module 'socket.io'` | Dependência não instalada | `npm install socket.io` |
| `Port 3000 already in use` | Servidor já rodando | Finalizar processo na porta 3000 |
| `Prisma Client not generated` | Schema alterado | `npx prisma generate` |
| `Cannot read property 'id' of undefined` | Ticket não encontrado | Verificar ID do ticket |
| `Unique constraint failed on fields: (orderId)` | MovimentacaoFiscal duplicada | Verificar se já existe |

## 🔍 Logs Esperados (Sucesso)

```
[INFO] POST /cortesia - Iniciando geração de cortesia
[INFO] Ticket encontrado: Ingresso Adulto
[INFO] Criando pedido com total R$ 0,00
[INFO] Gerando 3 QR Codes válidos
[INFO] Movimentação fiscal registrada como ISENTO
[INFO] Cortesia gerada: 3x Ingresso Adulto - Obs: Escola Municipal ABC
[INFO] POST /cortesia - 201 Created
```

## 📞 Suporte

Se o erro persistir após todas as tentativas:

1. Capturar **logs completos** do backend
2. Capturar **screenshot** do erro no frontend
3. Capturar **resposta da requisição** no Network do DevTools
4. Verificar se o PostgreSQL está rodando
5. Verificar se o Redis está rodando

---

**Arquivo:** `TROUBLESHOOT-CORTESIA.md`  
**Data:** 2026-02-15  
**Sistema:** AquaTicket v1.0
