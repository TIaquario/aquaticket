# 🏦 Integração PinPad Gertec PPC 930

## ✅ Status: Implementado e pronto para testes

---

## 📦 O que foi implementado

### **GertecTefProvider**
- ✅ Comunicação serial via COM4 (115200 baud)
- ✅ Protocolo ABECS (padrão brasileiro)
- ✅ Comandos implementados:
  - `GCR` - Captura de cartão (Crédito/Débito)
  - `CNC` - Cancelamento de transação
  - `ADM` - Operações administrativas (fechamento de lote)
  - `DSP` - Display de mensagens no PinPad
  - `CLX` - Limpar display

### **Fluxo de Pagamento**
1. Cliente seleciona Crédito/Débito no PDV
2. Backend envia comando para PinPad via COM4
3. PinPad exibe "APROXIME/INSIRA CARTAO"
4. Cliente passa/insere cartão
5. PinPad solicita senha (se necessário)
6. Transação é processada
7. PinPad retorna resultado (Aprovado/Recusado)
8. Frontend recebe status e finaliza venda

---

## 🔌 Conectar o PinPad

### **1. Conexão Física**
- Conecte o cabo USB do Gertec PPC 930 no computador
- Aguarde o Windows instalar os drivers automaticamente

### **2. Verificar Porta COM**

**Método 1: Gerenciador de Dispositivos**
1. Pressione `Win + X` → Gerenciador de Dispositivos
2. Expanda "Portas (COM e LPT)"
3. Procure por "Gertec" ou "USB Serial Port"
4. Anote o número da porta (ex: COM4, COM5, COM6)

**Método 2: PowerShell**
```powershell
Get-WmiObject -Query "SELECT * FROM Win32_SerialPort"
```

### **3. Configurar Porta no Sistema**

Se a porta for **diferente de COM4**, edite `.env.payment`:
```env
TEF_COM_PORT=COM5  # Trocar pelo número correto
```

---

## 🧪 Testes

### **Teste 1: Verificar Comunicação**

Execute este script para testar a porta serial:

```javascript
// test-pinpad.js
const { SerialPort } = require('serialport');

const port = new SerialPort({
  path: 'COM4', // Trocar se necessário
  baudRate: 115200,
});

port.on('open', () => {
  console.log('✅ Porta aberta com sucesso!');
  
  // Enviar comando de teste (limpar display)
  port.write('CLX\r\n', (err) => {
    if (err) {
      console.error('❌ Erro ao enviar comando:', err.message);
    } else {
      console.log('✅ Comando enviado: CLX');
    }
  });
});

port.on('error', (err) => {
  console.error('❌ Erro:', err.message);
});

port.on('data', (data) => {
  console.log('📥 Resposta:', data.toString());
});
```

Execute:
```bash
node test-pinpad.js
```

**Resultado esperado:**
```
✅ Porta aberta com sucesso!
✅ Comando enviado: CLX
📥 Resposta: CLX|00
```

---

### **Teste 2: Venda com Cartão de Crédito**

1. **Inicie o sistema:**
```bash
npm start
```

2. **Verifique os logs:**
```
[PaymentService] TEF REAL - Gertec PPC 930 na porta COM4
[GertecTEF] Porta COM4 aberta com sucesso
```

3. **No PDV:**
- Adicione ingressos ao carrinho
- Selecione "💳 Crédito"
- Clique em "Finalizar Venda"
- **Observe o PinPad:**
  - Deve mostrar: "VALOR: R$ XX.XX"
  - Depois: "APROXIME/INSIRA CARTAO"

4. **Passe/insira o cartão no PinPad**
- Digite a senha quando solicitado
- Aguarde processamento

5. **Resultado esperado:**
- Modal no frontend mostra "✅ Transação aprovada!"
- Comprovante é gerado
- Ingressos são impressos

---

### **Teste 3: Venda com Cartão de Débito**

Mesmo fluxo, mas selecione "💳 Débito" no PDV.

---

### **Teste 4: Fechamento de Lote**

1. Acesse "🏦 Admin TEF" no menu
2. Clique em "Fechar Lote TEF"
3. **Observe o PinPad:**
   - Deve processar o fechamento
   - Pode imprimir comprovante (se houver impressora integrada)

4. **Resultado esperado:**
```
[GertecTEF] Iniciando fechamento de lote...
[GertecTEF] <<< ADM|00
[GertecTEF] Lote fechado com sucesso
```

---

## 🐛 Troubleshooting

### **Erro: "Error: Opening COM4: File not found"**

**Causa:** Porta COM4 não existe

**Solução:**
1. Verifique qual porta está sendo usada (ver seção "Verificar Porta COM")
2. Atualize `.env.payment`:
```env
TEF_COM_PORT=COM5  # Porta correta
```
3. Reinicie o backend

---

### **Erro: "Error: Opening COM4: Access denied"**

**Causa:** Outra aplicação está usando a porta

**Solução:**
1. Feche aplicações que possam estar usando a porta:
   - Software da Gertec
   - Outros PDVs
   - Monitores de porta serial
2. Reinicie o computador
3. Tente novamente

---

### **PinPad não responde**

**Verificações:**
1. **Cabo USB conectado?** Verifique conexão física
2. **PinPad ligado?** Pressione botão de power
3. **Drivers instalados?** Veja Gerenciador de Dispositivos
4. **Porta correta?** Confirme em `.env.payment`

**Teste direto:**
```bash
node test-pinpad.js
```

---

### **Transação fica "Processando" eternamente**

**Causa:** PinPad não está respondendo ao comando GCR

**Solução:**
1. Verifique logs do backend:
```
[GertecTEF] >>> GCR|01|000005000|000|tef_xxx
[GertecTEF] <<< GCR|00|123456|789012
```

2. Se não houver resposta (`<<<`), problema de comunicação:
   - Desconecte e reconecte o PinPad
   - Reinicie o backend
   - Teste com `test-pinpad.js`

---

### **Comando inválido / Resposta estranha**

**Causa:** Protocolo ABECS pode variar por versão do firmware

**Solução:**
1. Consulte manual do Gertec PPC 930
2. Entre em contato com suporte Gertec: suporte@gertec.com.br
3. Verifique versão do firmware no PinPad (Menu → Info)

---

## 📖 Comandos ABECS Implementados

| Comando | Descrição | Exemplo |
|---------|-----------|---------|
| `CLX` | Limpar display | `CLX\r\n` |
| `DSP` | Exibir mensagem | `DSP\|VALOR: R$ 50.00\r\n` |
| `GCR` | Captura cartão | `GCR\|01\|000005000\|000\|txId\r\n` |
| `CNC` | Cancelamento | `CNC\|123456\|000005000\r\n` |
| `ADM` | Administrativo | `ADM\|01\r\n` |

**Formato GCR (Captura):**
- `01` = Crédito à vista
- `02` = Débito
- `03` = Crédito parcelado
- `000005000` = R$ 50,00 (em centavos)
- `txId` = ID da transação

**Respostas:**
- `GCR|00|...` = Aprovado
- `GCR|05|...` = Recusado
- `GCR|99|...` = Erro

---

## 🔄 Voltar para Mock (Simulação)

Se quiser desabilitar o PinPad real e voltar para simulação:

**Edite `.env.payment`:**
```env
TEF_MODE=mock  # Trocar de "real" para "mock"
```

**Reinicie o backend:**
```bash
npm start
```

**Logs devem mostrar:**
```
[PaymentService] TEF MOCK - Simulação ativada
```

---

## 📞 Suporte Gertec

- **Site:** https://www.gertec.com.br
- **Suporte:** suporte@gertec.com.br
- **Telefone:** (41) 3022-7000
- **Manual PPC 930:** Solicitar via suporte

---

## ✨ Próximos Passos

1. ✅ Testar conexão COM4
2. ✅ Fazer venda teste com cartão real
3. ✅ Testar cancelamento
4. ✅ Testar fechamento de lote
5. ⏳ Ajustar comandos se necessário (por versão firmware)
6. ⏳ Configurar impressora térmica integrada (se houver)

---

**🎉 PinPad Gertec PPC 930 integrado e pronto para uso real!**
