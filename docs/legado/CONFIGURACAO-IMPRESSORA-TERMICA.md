# 🖨️ Configuração Impressora Epson TM-T20II para Cortesias

## Especificações da Impressora

**Modelo:** Epson TM-T20II  
**Tipo:** Impressora térmica de cupom fiscal  
**Largura do Papel:** 80mm (padrão para cupom fiscal)  
**Resolução:** 203 DPI  
**Interface:** USB ou Serial (RS-232)

---

## Layout Otimizado para Impressora Térmica

O sistema foi ajustado especificamente para impressoras térmicas de 80mm:

```
┌────────────────────────┐
│   🐠 AQUARIO UBATUBA   │ ← 14px bold
├────────────────────────┤
│                        │
│   COMBO FAMILIA (4)    │ ← 18px bold
│                        │
│   ┌──────────────┐     │
│   │  CORTESIA    │     │ ← Badge com borda
│   └──────────────┘     │
│                        │
├────────────────────────┤
│                        │
│      ████████████      │
│      ████████████      │
│      ████  QR  ████    │ ← 50mm x 50mm
│      ████ CODE ████    │
│      ████████████      │
│      ████████████      │
│                        │
├────────────────────────┤
│                        │
│  Ingresso #1 de 2      │ ← 13px bold
│                        │
│  Pedido: cmln0u7j...   │ ← 10px
│                        │
├────────────────────────┤
│                        │
│ Apresente este QR Code │
│      na catraca        │
│                        │
│ Valido para entrada no │
│   Aquario de Ubatuba   │
│                        │
└────────────────────────┘
   80mm (largura papel)
```

---

## Configuração no Windows

### 1. Instalar Driver da Epson

**Download:** [https://epson.com.br/suporte](https://epson.com.br/suporte)

1. Buscar por "TM-T20II"
2. Baixar driver para Windows 10/11
3. Instalar seguindo assistente

### 2. Configurar Impressora no Windows

1. **Painel de Controle** → **Dispositivos e Impressoras**
2. Clicar com botão direito na **Epson TM-T20II**
3. Selecionar **Preferências de Impressão**

**Configurações Recomendadas:**

| Configuração | Valor |
|--------------|-------|
| **Tamanho do Papel** | 80mm (Width) x Auto (Length) |
| **Orientação** | Retrato |
| **Qualidade** | Alta (Best) |
| **Margem Superior** | 0mm |
| **Margem Inferior** | 0mm |
| **Margem Esquerda** | 2mm |
| **Margem Direita** | 2mm |
| **Corte Automático** | Ativado |
| **Velocidade** | Rápida |

### 3. Definir como Impressora Padrão (Opcional)

1. Botão direito na **Epson TM-T20II**
2. Marcar "Definir como impressora padrão"

---

## Como Imprimir Cortesias

### No Navegador (Google Chrome / Edge)

1. Acessar `http://localhost:5173/cortesia`
2. Gerar cortesias
3. Clicar em **"🖨️ Imprimir Ingressos"**
4. Na janela de impressão:
   - **Destino:** Epson TM-T20II
   - **Layout:** Retrato
   - **Margens:** Nenhuma
   - **Escala:** 100%
   - **Plano de fundo:** Ativado (para imprimir bordas)
5. Clicar em **Imprimir**

### Atalho de Teclado

Após clicar em "Imprimir Ingressos":
- **Ctrl + P** → Abre diálogo de impressão
- Selecionar impressora
- **Enter** → Confirma

---

## Ajustes de CSS Aplicados

```css
@media print {
  @page {
    size: 80mm auto;  /* Largura fixa 80mm, altura automática */
    margin: 0;
  }

  .ticket-print-page {
    width: 80mm;
    padding: 10mm 5mm;  /* Margem interna */
    page-break-after: always;  /* 1 ingresso por página */
  }

  .qr-container svg {
    width: 50mm !important;   /* QR Code 50x50mm */
    height: 50mm !important;
  }

  body {
    font-family: 'Courier New', monospace;  /* Fonte monoespaçada */
  }
}
```

---

## Troubleshooting

### Problema: QR Code não aparece

**Solução:**
1. No Chrome, abrir **Mais configurações** na janela de impressão
2. Marcar **"Gráficos de plano de fundo"**
3. Ou **"Background graphics"** (inglês)

### Problema: Cortando texto nas laterais

**Solução:**
1. Ajustar margens na impressora:
   - Painel de Controle → Impressoras
   - Preferências de Impressão
   - Definir margens: Esquerda/Direita = 2mm

### Problema: Papel não corta automaticamente

**Solução:**
1. Verificar configuração de corte:
   - Preferências de Impressão → Avançado
   - Ativar "Corte Automático" (Auto Cut)

### Problema: Impressão muito clara/fraca

**Solução:**
1. Ajustar densidade de impressão:
   - Painel da impressora (botão físico)
   - Aumentar densidade de 0 para +2 ou +3
2. Ou via software:
   - Preferências → Qualidade → Alta

### Problema: Impressão saindo distorcida

**Solução:**
1. Verificar escala na impressão:
   - Chrome: Escala = 100%
   - Desmarcar "Ajustar à página"

---

## Comandos ESC/POS (Avançado)

Se precisar integração direta via ESC/POS:

```javascript
// Exemplo de impressão direta via biblioteca node-thermal-printer
const ThermalPrinter = require('node-thermal-printer').printer;
const PrinterTypes = require('node-thermal-printer').types;

const printer = new ThermalPrinter({
  type: PrinterTypes.EPSON,
  interface: 'tcp://192.168.1.100',  // IP da impressora na rede
  width: 48,  // 80mm = 48 caracteres
});

printer.alignCenter();
printer.bold(true);
printer.println('AQUARIO DE UBATUBA');
printer.bold(false);
printer.drawLine();
printer.println('COMBO FAMILIA (4)');
printer.println('*** CORTESIA ***');
printer.drawLine();
printer.printQR(qrToken, { cellSize: 8, correction: 'H' });
printer.drawLine();
printer.println('Ingresso #1 de 2');
printer.println(`Pedido: ${orderId}`);
printer.cut();

await printer.execute();
```

---

## Teste de Impressão

### 1. Teste de Hardware

Na própria impressora (sem computador):
1. Desligar impressora
2. Segurar botão FEED
3. Ligar impressora (ainda segurando FEED)
4. Soltar botão
5. Deve imprimir página de autoteste

### 2. Teste de Software

No sistema AquaTicket:
1. Gerar 1 cortesia de teste
2. Imprimir
3. Verificar:
   - ✅ QR Code aparece e é legível
   - ✅ Texto não está cortado
   - ✅ Badge "CORTESIA" visível
   - ✅ Corte automático funcionou

---

## Manutenção da Impressora

### Limpeza (Mensal)

1. Desligar impressora
2. Abrir tampa
3. Remover rolo de papel
4. Limpar cabeça térmica com **álcool isopropílico 70%**
5. Usar cotonete ou cartão de limpeza Epson
6. Aguardar secar (30 segundos)
7. Recolocar papel e fechar

### Troca de Papel

1. Abrir tampa frontal
2. Remover rolo vazio
3. Inserir rolo novo (80mm x 40m ou 80m)
4. Puxar ponta do papel para fora
5. Fechar tampa (papel ajusta automaticamente)
6. Pressionar FEED para testar

### Vida Útil da Cabeça Térmica

- **Expectativa:** 100km de papel ou 5 anos
- **Sinais de desgaste:**
  - Linhas brancas verticais
  - Impressão fraca mesmo com densidade alta
  - Áreas não imprimem

---

## Papel Recomendado

| Especificação | Valor |
|---------------|-------|
| **Largura** | 80mm |
| **Diâmetro** | 80mm (rolo grande) |
| **Comprimento** | ~80 metros |
| **Gramatura** | 55-65g/m² |
| **Tipo** | Térmico (não usar papel comum!) |
| **Temperatura** | 180-220°C |
| **Cor** | Branco |

**Marcas Recomendadas:**
- Spiral (nacional, boa qualidade)
- Sano (importada, alta durabilidade)
- Panini (nacional, custo-benefício)

---

## Integração com Sistema

### No Frontend (React)

```typescript
const handlePrint = () => {
  // Aguardar renderização do QR Code SVG
  setTimeout(() => {
    window.print();
  }, 100);
};
```

### CSS já aplicado

- `@page { size: 80mm auto }` → Define largura do papel
- `page-break-after: always` → Separa cada ingresso
- Font monoespaçada → Melhor para impressora térmica

---

## Custo por Impressão

| Item | Custo Unitário |
|------|----------------|
| Papel térmico 80mm (80m) | R$ 8,00 |
| Ingressos por rolo | ~160 (considerando 50cm por ingresso) |
| Custo por ingresso | **R$ 0,05** |

---

## Suporte Técnico Epson

- **Telefone:** 0800 377 6605
- **WhatsApp:** (11) 94000-4949
- **Email:** suporteepson@epson.com.br
- **Horário:** Segunda a Sexta, 8h às 18h

---

**Sistema:** AquaTicket v1.0  
**Impressora:** Epson TM-T20II (80mm térmica)  
**Última Atualização:** 2026-02-15
