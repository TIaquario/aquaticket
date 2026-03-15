# 🖨️ Sistema de Impressão Térmica - AquaTicket

## Visão Geral

**TODOS os ingressos do sistema** (vendas normais e cortesias) são impressos em **impressora térmica Epson TM-T20II** de 80mm (formato cupom fiscal).

---

## Especificações da Impressora

| Item | Especificação |
|------|---------------|
| **Modelo** | Epson TM-T20II |
| **Tipo** | Térmica de cupom |
| **Largura do Papel** | 80mm |
| **Resolução** | 203 DPI |
| **Interface** | USB / Serial (RS-232) |
| **Velocidade** | 200mm/s |
| **Corte** | Automático (guilhotina) |

---

## Tipos de Ingressos

### 1. Vendas Normais (PDV)

**Componente:** `PrintableTicket.tsx`

```
================================
    🐠 AQUARIO DE UBATUBA
    Rua Guarani, 859 - Itagua
- - - - - - - - - - - - - - - -

       INTEIRA
   Valido para uma entrada

- - - - - - - - - - - - - - - -

       ████████████
       ████████████
       ████  QR  ████
       ████ CODE ████
       ████████████
       ████████████

- - - - - - - - - - - - - - - -

   Pedido: cmln0u7j6...

 Apresente este QR Code na catraca

- - - - - - - - - - - - - - - -

    Obrigado pela visita!

    AQUARIO DE UBATUBA
    CNPJ: 00.000.000/0001-00
    Servico de entretenimento
  Documento auxiliar - Nao e NF

================================
```

### 2. Cortesias (Admin)

**Componente:** `Cortesia.tsx`

```
================================
    🐠 AQUARIO DE UBATUBA
    Rua Guarani, 859 - Itagua
- - - - - - - - - - - - - - - -

     COMBO FAMILIA (4)
   Valido para 4 entradas
  Leia o QR Code 4 vezes na catraca

    ┌──────────────┐
    │  CORTESIA    │
    └──────────────┘

- - - - - - - - - - - - - - - -

       ████████████
       ████████████
       ████  QR  ████
       ████ CODE ████
       ████████████
       ████████████

- - - - - - - - - - - - - - - -

    Ingresso #1 de 2
   Pedido: cmln10cze...

 Apresente este QR Code na catraca
  Valido para entrada no
    Aquario de Ubatuba

- - - - - - - - - - - - - - - -

    Obrigado pela visita!

    AQUARIO DE UBATUBA
    CNPJ: 00.000.000/0001-00

================================
```

---

## Arquivos Responsáveis

### Frontend

| Arquivo | Função |
|---------|--------|
| `PrintableTicket.tsx` | Template de ingresso normal (vendas) |
| `Cortesia.tsx` | Template de ingresso cortesia |
| `PrintModal.tsx` | Modal que controla impressão (vendas) |
| `index.css` | CSS global de impressão térmica |

### CSS de Impressão

**`index.css`** contém estilos globais:
```css
@media print {
  @page {
    size: 80mm auto;  /* Largura 80mm, altura automática */
    margin: 0;
  }

  .ticket-thermal {
    width: 80mm;
    padding: 5mm;
    page-break-after: always;  /* 1 ingresso por página */
    font-family: 'Courier New', monospace;
  }

  .ticket-thermal svg {
    width: 50mm !important;
    height: 50mm !important;
  }
}
```

---

## Fluxo de Impressão

### Vendas Normais (PDV)

```
1. Operador seleciona ingresso no PDV
   ↓
2. Clica em "Finalizar Venda"
   ↓
3. POST /orders → Backend gera QR Codes
   ↓
4. App.tsx recebe resposta e chama setPrintData()
   ↓
5. PrintModal abre automaticamente
   ↓
6. PrintableTicket renderiza com QRCodeSVG
   ↓
7. useReactToPrint() aciona window.print()
   ↓
8. CSS @media print aplica layout 80mm
   ↓
9. Impressora Epson TM-T20II imprime
   ↓
10. Corte automático separa ingressos
```

### Cortesias (Admin)

```
1. Admin acessa /cortesia
   ↓
2. Preenche formulário (tipo, qtd, observação)
   ↓
3. Clica em "Gerar Cortesias"
   ↓
4. POST /cortesia → Backend gera QR Codes
   ↓
5. Página mostra preview com botão "🖨️ Imprimir"
   ↓
6. Admin clica em "Imprimir Ingressos"
   ↓
7. setTimeout(100ms) garante renderização do QR
   ↓
8. window.print() abre diálogo de impressão
   ↓
9. .print-only torna visível apenas ingressos
   ↓
10. CSS @media print aplica layout 80mm
   ↓
11. Impressora Epson TM-T20II imprime
   ↓
12. page-break-after separa cada ingresso
```

---

## Componentes QR Code

### Biblioteca Usada

**`qrcode.react`** - Gera QR Codes como SVG no cliente

```bash
npm install qrcode.react
```

### Uso no Código

```typescript
import { QRCodeSVG } from 'qrcode.react';

<QRCodeSVG 
  value={ticket.qrToken}
  size={180}           // Tamanho em pixels (tela)
  level="H"            // Correção de erro alta
  includeMargin={false}
/>
```

### Tamanhos por Contexto

| Contexto | Tamanho Tela | Tamanho Impresso | Motivo |
|----------|--------------|------------------|--------|
| Venda Normal | 180px | 50mm | Otimizado para leitura |
| Cortesia | 200px | 50mm | Mesma leitura, mais espaço |
| Impressão | - | 50mm | Ideal para leitor de catraca |

---

## Configuração da Impressora

### Windows 10/11

1. **Instalar Driver Epson TM-T20II**
   - Download: [epson.com.br/suporte](https://epson.com.br/suporte)
   - Buscar "TM-T20II"
   - Instalar driver Advanced Printer Driver

2. **Configurar Preferências de Impressão**
   - Painel de Controle → Dispositivos e Impressoras
   - Botão direito em "Epson TM-T20II" → Preferências

**Configurações Críticas:**

| Opção | Valor |
|-------|-------|
| Tamanho do Papel | 80mm x Auto (rolo) |
| Margem Superior | 0mm |
| Margem Inferior | 0mm |
| Margem Esquerda | 2mm |
| Margem Direita | 2mm |
| Corte Automático | Ativado |
| Qualidade | Alta (Best) |

3. **Definir como Padrão (Recomendado)**
   - Botão direito → "Definir como impressora padrão"
   - Evita seleção manual toda vez

---

## Como Imprimir Corretamente

### No Google Chrome

1. Clicar em "Imprimir" no sistema
2. Na janela de impressão:
   - **Destino:** Epson TM-T20II
   - **Layout:** Retrato
   - **Margens:** Nenhuma
   - **Escala:** 100%
   - **Opções adicionais:**
     - ☑ **Gráficos de plano de fundo** (IMPORTANTE!)
3. Clicar em "Imprimir"

### No Microsoft Edge

1. Clicar em "Imprimir" no sistema
2. Na janela de impressão:
   - **Impressora:** Epson TM-T20II
   - **Layout:** Retrato
   - **Margens:** Nenhuma
   - **Escala:** 100%
   - **Mais configurações:**
     - ☑ **Gráficos de plano de fundo** (IMPORTANTE!)
3. Clicar em "Imprimir"

### Atalhos de Teclado

- **Ctrl + P** → Abre diálogo de impressão
- **Enter** → Confirma impressão (se impressora já selecionada)

---

## Troubleshooting

### ❌ QR Code não aparece no papel

**Causa:** Opção "Gráficos de plano de fundo" desabilitada

**Solução:**
1. Abrir janela de impressão (Ctrl + P)
2. Clicar em "Mais configurações"
3. Marcar ☑ **"Gráficos de plano de fundo"**
4. Imprimir novamente

---

### ❌ Texto cortado nas laterais

**Causa:** Margens incorretas

**Solução:**
1. Painel de Controle → Impressoras
2. Botão direito em "Epson TM-T20II" → Preferências
3. Definir margens:
   - Esquerda: 2mm
   - Direita: 2mm

---

### ❌ Papel não corta automaticamente

**Causa:** Corte automático desabilitado

**Solução:**
1. Preferências de Impressão → Avançado
2. Localizar "Auto Cut" (Corte Automático)
3. Ativar
4. Aplicar e OK

---

### ❌ Impressão muito clara/fraca

**Causa:** Densidade de impressão baixa

**Solução 1 (Via painel da impressora):**
1. Abrir tampa da impressora
2. Pressionar botão FEED 3x rapidamente
3. Ajustar densidade de 0 para +2 ou +3

**Solução 2 (Via software):**
1. Preferências de Impressão → Qualidade
2. Selecionar "Alta" ou "Best"

---

### ❌ Impressão saindo distorcida

**Causa:** Escala incorreta

**Solução:**
1. Na janela de impressão, verificar "Escala"
2. Definir para **100%**
3. Desmarcar "Ajustar à página"

---

### ❌ Formulário aparece junto com ingresso

**Causa:** CSS de impressão não está sendo aplicado

**Solução:**
1. Verificar que `index.css` foi salvo corretamente
2. Reiniciar frontend: `npm run dev`
3. Limpar cache do navegador (Ctrl + Shift + Del)
4. Recarregar página (Ctrl + F5)

---

## Papel Recomendado

### Especificações

| Item | Valor |
|------|-------|
| **Largura** | 80mm |
| **Diâmetro do Rolo** | 80mm |
| **Comprimento** | 80 metros |
| **Gramatura** | 55-65g/m² |
| **Tipo** | Térmico (sensível ao calor) |
| **Temperatura** | 180-220°C |
| **Cor** | Branco |

### Marcas Recomendadas

1. **Spiral** (Nacional)
   - Boa qualidade
   - Fácil de encontrar
   - R$ 7-9 por rolo

2. **Sano** (Importada)
   - Alta durabilidade
   - Imagem mais nítida
   - R$ 12-15 por rolo

3. **Panini** (Nacional)
   - Custo-benefício
   - Qualidade média
   - R$ 5-7 por rolo

### ⚠️ Importante

- **NUNCA use papel comum** - Danifica a cabeça térmica
- **Evite papel reciclado** - Partículas danificam componentes
- **Armazene protegido da luz** - Papel térmico amarela com luz solar

---

## Custo por Impressão

| Item | Custo |
|------|-------|
| Papel térmico 80mm x 80m | R$ 8,00 |
| Ingressos por rolo | ~160 (50cm por ingresso) |
| **Custo por ingresso** | **R$ 0,05** |

### Estimativa Mensal

Se vender 1.000 ingressos/mês:
- Custo de papel: R$ 50,00/mês
- Custo anual: R$ 600,00/ano

---

## Manutenção

### Limpeza da Cabeça Térmica (Mensal)

1. Desligar impressora
2. Abrir tampa
3. Remover rolo de papel
4. Limpar cabeça com **álcool isopropílico 70%**
5. Usar cotonete ou cartão de limpeza Epson
6. Aguardar secar (30 segundos)
7. Recolocar papel e fechar

### Troca de Papel

1. Abrir tampa frontal
2. Remover rolo vazio
3. Inserir rolo novo (lado térmico para baixo)
4. Puxar ponta do papel para fora
5. Fechar tampa (papel ajusta automaticamente)
6. Pressionar botão FEED para testar

### Vida Útil

| Componente | Expectativa |
|------------|-------------|
| Cabeça Térmica | 100km de papel ou 5 anos |
| Guilhotina (corte) | 1,5 milhão de cortes |
| Impressora | 10 anos (uso moderado) |

**Sinais de desgaste da cabeça:**
- Linhas brancas verticais
- Impressão fraca mesmo com densidade alta
- Áreas não imprimem

---

## Teste de Impressão

### Teste de Hardware (Autoteste)

1. Desligar impressora
2. Segurar botão **FEED**
3. Ligar impressora (ainda segurando FEED)
4. Soltar botão após 3 segundos
5. Impressora imprime página de autoteste

**O que verifica:**
- Status da impressora
- Versão do firmware
- Configuração de interface
- Teste de padrão de impressão

### Teste no Sistema

1. **Venda Normal:**
   - Fazer venda de 1 ingresso "Inteira"
   - Verificar impressão automática
   - Conferir QR Code legível

2. **Cortesia:**
   - Acessar `/cortesia`
   - Gerar 1 cortesia de teste
   - Clicar em "Imprimir"
   - Conferir badge "CORTESIA"

---

## Suporte Técnico

### Epson Brasil

- **Telefone:** 0800 377 6605
- **WhatsApp:** (11) 94000-4949
- **Email:** suporteepson@epson.com.br
- **Horário:** Segunda a Sexta, 8h às 18h

### Documentação Oficial

- Manual: [https://files.support.epson.com/pdf/pos/tm-t20ii_ug.pdf](https://files.support.epson.com/pdf/pos/tm-t20ii_ug.pdf)
- Driver: [https://epson.com.br/suporte](https://epson.com.br/suporte)

---

## Checklist de Implantação

- [ ] Driver Epson TM-T20II instalado
- [ ] Impressora configurada (80mm, margens 2mm)
- [ ] Impressora definida como padrão
- [ ] Papel térmico 80mm instalado
- [ ] Autoteste da impressora realizado (imprime OK)
- [ ] Teste de venda normal funcionando
- [ ] Teste de cortesia funcionando
- [ ] QR Codes imprimindo corretamente
- [ ] Corte automático funcionando
- [ ] Operadores treinados para marcar "Gráficos de plano de fundo"

---

**Sistema:** AquaTicket v1.0  
**Impressora:** Epson TM-T20II (80mm térmica)  
**Última Atualização:** 2026-02-15
