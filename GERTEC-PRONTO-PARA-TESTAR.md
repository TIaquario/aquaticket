# 🎉 SISTEMA DE PAGAMENTOS - GERTEC PPC 930 INTEGRADO

## ✅ Status: **PRONTO PARA TESTES COM PINPAD REAL**

---

## 📦 O que mudou

### **Antes (Mock/Simulação)**
- ❌ Pagamentos aprovados automaticamente em 3-5 segundos
- ❌ Nenhuma interação real com cartão
- ❌ Apenas para testes de interface

### **Agora (PinPad Real)**
- ✅ Integração COM4 via SerialPort
- ✅ Protocolo ABECS (padrão brasileiro)
- ✅ Comunicação real com Gertec PPC 930
- ✅ Cliente passa cartão físico no PinPad
- ✅ Cliente digita senha no PinPad
- ✅ Transação processada pela operadora (Rede/Cielo/Stone)

---

## 🔌 ANTES DE TESTAR

### **1. Conecte o PinPad**
- Cabo USB do Gertec PPC 930 no computador
- Aguarde drivers instalarem (Windows faz automaticamente)

### **2. Verifique a Porta COM**

**Abra PowerShell:**
```powershell
Get-WmiObject -Query "SELECT * FROM Win32_SerialPort"
```

**Ou Gerenciador de Dispositivos:**
- Win + X → Gerenciador de Dispositivos
- Portas (COM e LPT)
- Procure "Gertec" ou "USB Serial"
- **Anote o número da porta** (ex: COM4, COM5, COM6)

### **3. Configure a Porta (se diferente de COM4)**

Edite `.env` na raiz do projeto:
```env
TEF_COM_PORT=COM5  # Trocar pelo número correto
```

---

## 🚀 COMO TESTAR

### **Passo 1: Reiniciar o Backend**

```bash
# Pare o servidor (Ctrl+C)
npm start
```

**Verifique os logs:**
```
[PaymentService] TEF REAL - Gertec PPC 930 na porta COM4
[GertecTEF] Porta COM4 aberta com sucesso
```

✅ **Se ver isso, a conexão está OK!**

❌ **Se ver erro:**
```
[GertecTEF] Erro na porta serial: Opening COM4: File not found
```
→ Porta errada! Veja seção "Verifique a Porta COM" acima

---

### **Passo 2: Testar Venda com Cartão**

1. **Acesse o PDV** (frontend)

2. **Adicione ingressos ao carrinho**

3. **Selecione:**
   - "💳 Crédito" para cartão de crédito
   - "💳 Débito" para cartão de débito

4. **Clique em "Finalizar Venda"**

5. **OBSERVE O PINPAD:**
   ```
   Tela 1: VALOR: R$ 50.00
   Tela 2: APROXIME/INSIRA CARTAO
   ```

6. **PASSE O CARTÃO:**
   - Aproximar (contactless/NFC)
   - Inserir chip
   - Passar tarja magnética

7. **Digite a senha** (se solicitado)

8. **Aguarde:**
   - PinPad processa
   - Modal mostra "Processando..."
   - **Transação aprovada/recusada**

9. **Se aprovado:**
   - ✅ Modal mostra "Transação aprovada!"
   - ✅ NSU e código de autorização exibidos
   - ✅ Comprovante disponível
   - ✅ Ingressos impressos

---

### **Passo 3: Testar Fechamento de Lote**

1. **Menu lateral** → "🏦 Admin TEF"

2. **Clique em "Fechar Lote TEF"**

3. **Confirme**

4. **OBSERVE O PINPAD:**
   - Processar fechamento
   - Pode demorar até 1 minuto

5. **Resultado esperado:**
   ```
   ✅ Lote fechado com sucesso
   ```

---

## 🐛 PROBLEMAS COMUNS

### **1. "Error: Opening COM4: File not found"**

**Solução:**
- Verifique porta COM (PowerShell ou Gerenciador)
- Atualize `.env` com porta correta
- Reinicie backend

---

### **2. "Error: Opening COM4: Access denied"**

**Solução:**
- Feche outros programas usando a porta:
  - Software Gertec
  - Outros PDVs
  - Monitores de porta serial
- Reinicie computador se necessário

---

### **3. PinPad não mostra nada**

**Verificações:**
1. PinPad está ligado? (botão power)
2. Cabo USB conectado?
3. Backend rodando?
4. Logs mostram "Porta aberta"?

**Teste direto:**
Crie `test-pinpad.js`:
```javascript
const { SerialPort } = require('serialport');

const port = new SerialPort({
  path: 'COM4',
  baudRate: 115200,
});

port.on('open', () => {
  console.log('✅ CONECTADO!');
  port.write('CLX\r\n');
});

port.on('error', (err) => {
  console.error('❌ ERRO:', err.message);
});
```

Execute:
```bash
node test-pinpad.js
```

---

### **4. Transação fica "Processando" eternamente**

**Causa:** PinPad não respondeu

**Logs para verificar:**
```
[GertecTEF] >>> GCR|01|000005000|000|tef_xxx  ← Comando enviado
[GertecTEF] <<< GCR|00|123456|789012         ← Resposta esperada
```

**Se não houver `<<<`:**
- PinPad não está respondendo
- Desconecte e reconecte USB
- Reinicie backend
- Teste com `test-pinpad.js`

---

## 🔄 VOLTAR PARA SIMULAÇÃO (MOCK)

Se precisar desabilitar o PinPad real:

**Edite `.env`:**
```env
TEF_MODE=mock  # Trocar "real" → "mock"
```

**Reinicie backend:**
```bash
npm start
```

**Logs devem mostrar:**
```
[PaymentService] TEF MOCK - Simulação ativada
```

Agora transações voltam a aprovar automaticamente em 3 segundos.

---

## 📊 COMPARAÇÃO

| Recurso | Mock (Antes) | Real (Agora) |
|---------|--------------|--------------|
| **Cartão físico** | ❌ Não | ✅ Sim |
| **PinPad** | ❌ Simulado | ✅ Gertec PPC 930 |
| **Senha** | ❌ Não solicita | ✅ Cliente digita no PinPad |
| **Operadora** | ❌ Não processa | ✅ Rede/Cielo/Stone |
| **Tempo** | 3s fixo | ⏱️ Variável (5-30s) |
| **Cancelamento** | ✅ Sim (mock) | ✅ Sim (real) |
| **Fechamento lote** | ✅ Sim (mock) | ✅ Sim (real) |
| **Comprovante** | ✅ Simulado | ✅ Real com NSU |

---

## 📞 SUPORTE

### **Problemas com PinPad:**
- **Gertec:** suporte@gertec.com.br | (41) 3022-7000
- **Manual PPC 930:** Solicitar via suporte

### **Problemas com integração:**
- Consulte: `INTEGRACAO-GERTEC-PPC930.md`

---

## ✨ PRÓXIMOS PASSOS

1. ✅ Conectar PinPad
2. ✅ Verificar porta COM
3. ✅ Reiniciar backend
4. ✅ Fazer venda teste com cartão real
5. ⏳ Ajustar comandos ABECS (se necessário)
6. ⏳ Configurar impressora térmica integrada (opcional)
7. ⏳ Integrar PIX real (Mercado Pago/Gerencianet)

---

## 🎯 ARQUIVOS IMPORTANTES

- `src/services/payment/GertecTefProvider.ts` - Driver do PinPad
- `src/services/payment/PaymentService.ts` - Gerenciador
- `.env` - Configurações (TEF_MODE, TEF_COM_PORT)
- `INTEGRACAO-GERTEC-PPC930.md` - Documentação completa

---

**🎉 Sistema pronto! Conecte o PinPad e teste com cartão real!**

**PIX ainda está em mock (5s auto-aprovação). Cartões agora são REAIS! 💳**
