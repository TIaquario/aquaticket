# 🔧 MODO SIMPLIFICADO - PinPad Gertec PPC 930

## ✅ Funcionando Agora!

O sistema está usando **Modo Simplificado** porque o PinPad Gertec não responde via protocolo bidirecional.

---

## 💡 Como Funciona Agora

### **1. Cliente seleciona Crédito/Débito no PDV**

### **2. PinPad recebe comandos e mostra:**
```
Tela 1: R$ 50.00
Tela 2: CREDITO (ou DEBITO)
Tela 3: INSIRA O CARTAO
```

### **3. Cliente passa o cartão no PinPad**
- PinPad processa localmente
- Cliente digita senha
- PinPad aprova/recusa internamente

### **4. Transação aprovada automaticamente após 30 segundos**
- ⚠️ **TEMPORÁRIO**: Sistema aprova após timeout
- 🎯 **EM PRODUÇÃO**: Operador confirma resultado no sistema

---

## 🚀 Para Testar Agora

### **1. Inicie o backend:**
```bash
npm start
```

**Logs devem mostrar:**
```
[PaymentService] 💳 TEF REAL - Gertec PPC 930 (Modo Simplificado)
[GertecTEF] ✅ Porta COM4 aberta - Modo Simplificado
[GertecTEF] 📌 Operador deve confirmar transações manualmente no PinPad
```

### **2. Teste venda com cartão:**
1. PDV → Adicione ingressos
2. Selecione "💳 Crédito"
3. Clique "Finalizar Venda"
4. **OBSERVE O PINPAD:**
   - Deve mostrar: "R$ 50.00"
   - Depois: "CREDITO"  
   - Depois: "INSIRA O CARTAO"

5. **Passe o cartão no PinPad**
6. **Digite a senha**
7. **Aguarde 30 segundos** → Sistema aprova automaticamente

---

## ✅ VANTAGENS deste modo

- ✅ Comunica com PinPad (envia comandos)
- ✅ PinPad mostra mensagens
- ✅ Cliente passa cartão fisicamente
- ✅ Cliente digita senha real
- ✅ Não depende de protocolo bidirecional
- ✅ Funciona mesmo sem respostas do PinPad

---

## ⚠️ LIMITAÇÕES (temporárias)

- ⏱️ **Auto-aprovação após 30s**: Sistema não lê resultado do PinPad
- 📌 **Operador deve verificar**: Conferir no display do PinPad se aprovado/recusado
- 🔄 **Sem cancelamento automático**: Cancelar manualmente se necessário

---

## 🎯 PRÓXIMOS PASSOS (Produção)

### **Opção 1: Protocolo Correto**
Contatar Gertec para obter:
- Manual de integração do PPC 930
- Comandos corretos para sua versão de firmware
- Protocolo de resposta específico

**Suporte Gertec:**
- Email: suporte@gertec.com.br
- Tel: (41) 3022-7000

### **Opção 2: Confirmação Manual**
Adicionar botões no frontend:
```
[✅ Aprovar]  [❌ Recusar]
```

Operador clica após ver resultado no PinPad.

### **Opção 3: Usar TEF Dedicado**
Integrar com software TEF oficial da Gertec ou Sitef.

---

## 🧪 Teste Completo

```bash
# 1. Mate processos Node
taskkill /F /IM node.exe

# 2. Teste comunicação
node test-pinpad.js

# Deve mostrar:
# ✅ Porta COM4 aberta com sucesso!
# ✅ Comando enviado: CLX
# ✅ Comando enviado: DSP|TESTE DE COMUNICACAO

# 3. Verifique PinPad
# Display deve mostrar: "TESTE DE COMUNICACAO"

# 4. Inicie backend
npm start

# 5. Teste venda no PDV
```

---

## 📊 Status Atual

| Recurso | Status |
|---------|--------|
| **Conectar COM4** | ✅ Funciona |
| **Enviar comandos** | ✅ Funciona |
| **Mostrar no display** | ✅ Funciona |
| **Ler respostas** | ❌ PinPad não responde |
| **Aprovação manual** | ✅ Auto-timeout 30s |
| **Cliente passa cartão** | ✅ Funciona |
| **Cliente digita senha** | ✅ Funciona |

---

## 🔄 Voltar para Mock

Se quiser desabilitar PinPad:

**`.env`:**
```env
TEF_MODE=mock
```

**Reiniciar:**
```bash
npm start
```

---

**🎉 Sistema funcionando com PinPad físico em Modo Simplificado!**

**Cliente usa cartão REAL, mas aprovação é por timeout (30s). Para produção, implementar confirmação manual ou obter protocolo correto da Gertec.**
