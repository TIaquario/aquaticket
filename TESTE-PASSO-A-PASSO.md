# 🎯 TESTE PASSO A PASSO - PinPad Gertec

## ✅ Checklist Antes de Começar

- [ ] PinPad Gertec PPC 930 conectado via USB
- [ ] Backend parado (todos os processos Node fechados)
- [ ] Frontend parado

---

## 📋 PASSO A PASSO COMPLETO

### **PASSO 1: Verificar Conexão do PinPad**

```powershell
Get-WmiObject -Query "SELECT * FROM Win32_SerialPort"
```

**Resultado esperado:**
```
Name        : COM4
Description : USB Serial Port
Manufacturer: Gertec Brasil Ltda
```

✅ **Se aparecer "Gertec Brasil Ltda"** → PinPad detectado!  
❌ **Se não aparecer** → Reconectar cabo USB

---

### **PASSO 2: Testar Comunicação Serial**

```bash
node test-pinpad.js
```

**Resultado esperado:**
```
✅ Porta COM4 aberta com sucesso!
✅ Comando enviado: CLX
✅ Comando enviado: DSP|TESTE DE COMUNICACAO
```

**Verificar no PinPad:**
- Display deve mostrar: **"TESTE DE COMUNICACAO"**

✅ **Se mostrou** → Comunicação OK!  
❌ **Se não mostrou** → Problema de comunicação

---

### **PASSO 3: Iniciar Backend**

```bash
cd c:\Projetos-Aquario\AquaTicket
npm start
```

**Aguarde aparecer:**
```
[PaymentService] 💳 TEF REAL - Gertec PPC 930 (Modo Simplificado)
[GertecTEF] ✅ Porta COM4 aberta - Modo Simplificado
[GertecTEF] 📌 Operador deve confirmar transações manualmente no PinPad
```

✅ **Se apareceu** → Backend pronto!  
❌ **Se deu erro "Access denied"** → Executar: `taskkill /F /IM node.exe` e tentar de novo

---

### **PASSO 4: Iniciar Frontend**

**Novo terminal:**
```bash
cd c:\Projetos-Aquario\AquaTicket\pdv-frontend
npm run dev
```

**Aguarde:**
```
Local: http://localhost:5173/
```

✅ Abra o navegador em: **http://localhost:5173**

---

### **PASSO 5: Fazer Login**

- Email: `admin@aquario.com`
- Senha: `admin123`

---

### **PASSO 6: Preparar Venda**

1. **Adicione ingressos ao carrinho** (clique nos botões azuis)
2. **Selecione forma de pagamento:**
   - Para testar PinPad: "💳 Crédito" ou "💳 Débito"
   - (PIX ainda é simulação - 5s auto-aprovação)

---

### **PASSO 7: Finalizar Venda (COM LOGS)**

**Abra Console do Navegador (F12)**

**Clique em "Finalizar Venda"**

**Console deve mostrar:**
```
[PDV] Abrindo modal de pagamento - Método: CREDITO, OrderID: temp_xxxxx
[PaymentTEF] Iniciando pagamento CREDITO - R$ 50.00
[PaymentTEF] Resposta recebida: { transactionId: "tef_xxxx", status: "PROCESSING", ... }
```

**Modal TEF deve abrir mostrando:**
```
💳 Pagamento Crédito
Valor a pagar: R$ 50.00
Aguarde... Processando no PinPad
```

✅ **Se modal abriu** → Continue no PASSO 8  
❌ **Se não abriu** → Verificar console (F12) por erros

---

### **PASSO 8: Verificar PinPad**

**Olhe o display do PinPad - Deve mostrar em sequência:**

```
1. R$ 50.00
2. CREDITO (ou DEBITO)
3. INSIRA O CARTAO
```

✅ **Se mostrou as 3 mensagens** → Comunicação funcionando!  
❌ **Se não mostrou nada** → Problema de comunicação

**Verificar logs do backend (terminal onde rodou `npm start`):**
```
[GertecTEF] 📤 >>> CLX
[GertecTEF] 📤 >>> DSP|R$ 50.00
[GertecTEF] 📤 >>> DSP|CREDITO
[GertecTEF] 📤 >>> DSP|INSIRA O CARTAO
```

✅ **Se aparecer os 4 comandos** → Backend enviando corretamente  
❌ **Se não aparecer** → Backend não está usando GertecTefProviderSimple

---

### **PASSO 9: Passar Cartão (Real ou Teste)**

**IMPORTANTE:**  
- Use cartão real para teste real
- Ou aguarde 30 segundos (auto-aprovação temporária)

**Se passar cartão:**
1. PinPad solicita senha
2. Cliente digita senha
3. PinPad processa localmente
4. PinPad mostra APROVADO/RECUSADO no display

**Modal no navegador:**
- Continua mostrando "Processando..."
- Após **30 segundos**, muda para "✅ Transação aprovada!"

---

### **PASSO 10: Finalizar**

Após aprovação (30s timeout):
- ✅ Modal mostra código de autorização (NSU)
- ✅ Comprovante disponível para visualizar
- ✅ Clique "Continuar"
- ✅ Ingressos são impressos

---

## 🐛 TROUBLESHOOTING

### **Problema 1: Modal não abre**

**Console mostra:**
```
Failed to load resource: http://localhost:3000/payment/initiate:1 500 (Internal Server Error)
```

**Solução:**
1. Verificar backend rodando (terminal deve mostrar logs)
2. Verificar token válido (fazer logout/login)

---

### **Problema 2: PinPad não mostra nada**

**Verificar logs do backend:**

✅ **Se mostrar:**
```
[GertecTEF] 📤 >>> DSP|INSIRA O CARTAO
```
Comandos estão sendo enviados, mas PinPad não está exibindo.

**Possíveis causas:**
- PinPad desligado
- Cabo USB solto
- Porta errada (verificar COM4)

**Solução:**
```bash
node test-pinpad.js
```

Se teste funcionar mas venda não, problema no código.

---

### **Problema 3: Backend não envia comandos**

**Logs do backend NÃO mostram:**
```
[GertecTEF] 📤 >>> DSP|...
```

**Causa:** Backend não está usando GertecTefProviderSimple

**Verificar `.env`:**
```env
TEF_MODE=real
TEF_COM_PORT=COM4
```

**Reiniciar backend:**
```bash
npm start
```

**Deve mostrar:**
```
[PaymentService] 💳 TEF REAL - Gertec PPC 930 (Modo Simplificado)
```

---

### **Problema 4: "Access denied" ao iniciar backend**

**Erro:**
```
[GertecTEF] ❌ Erro na porta serial: Opening COM4: Access denied
```

**Causa:** Outro processo está usando COM4

**Solução:**
```bash
# Matar todos os processos Node
taskkill /F /IM node.exe

# Aguardar 5 segundos

# Tentar novamente
npm start
```

---

## 📊 RESUMO DO FLUXO

```
1. Cliente: Adiciona ingressos
2. Cliente: Seleciona "Crédito"
3. Cliente: Clica "Finalizar Venda"
   ↓
4. Frontend: Abre modal TEF
5. Frontend: Chama POST /payment/initiate
   ↓
6. Backend: Recebe requisição
7. Backend: Envia comandos para PinPad via COM4:
   - CLX (limpar)
   - DSP|R$ 50.00
   - DSP|CREDITO
   - DSP|INSIRA O CARTAO
   ↓
8. PinPad: Mostra mensagens no display
9. Cliente: Passa cartão
10. Cliente: Digita senha
11. PinPad: Processa localmente (aprovado/recusado)
    ↓
12. Sistema: Aguarda 30 segundos (timeout)
13. Sistema: Auto-aprova transação
14. Frontend: Mostra "✅ Transação aprovada!"
15. Sistema: Imprime ingressos
```

---

## 🎯 CHECKLIST FINAL

Antes de chamar suporte, verificar:

- [ ] `node test-pinpad.js` funciona?
- [ ] PinPad mostra "TESTE DE COMUNICACAO"?
- [ ] Backend mostra: "✅ Porta COM4 aberta"?
- [ ] Frontend abre modal ao clicar "Finalizar Venda"?
- [ ] Console do navegador mostra logs de [PaymentTEF]?
- [ ] Logs do backend mostram `[GertecTEF] 📤 >>>`?
- [ ] PinPad display mostra "INSIRA O CARTAO"?

Se **TODOS SIM** → Sistema funcionando!  
Se **ALGUM NÃO** → Verificar passo correspondente acima.

---

## 📞 PRÓXIMOS PASSOS

**Funcionando?**
1. ✅ Testar com cartão real
2. ✅ Verificar se PinPad processa corretamente
3. ⏳ Contatar Gertec para protocolo bidirecional (ler resposta do PinPad)
4. ⏳ Implementar confirmação manual (botões Aprovar/Recusar)

**Não funcionando?**
1. Compartilhe:
   - Resultado de `node test-pinpad.js`
   - Logs do backend (terminal)
   - Logs do frontend (console F12)
   - Foto do display do PinPad

---

**🚀 BOA SORTE! Siga cada passo e vai funcionar!**
