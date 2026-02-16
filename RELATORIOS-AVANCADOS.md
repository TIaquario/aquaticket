# Sistema de Relatórios Avançados - AquaTicket

## 📊 Visão Geral

O Sistema de Relatórios Avançados fornece análises detalhadas e exportação de dados para gestão, contabilidade e planejamento operacional do Aquário de Ubatuba.

---

## 🎯 Tipos de Relatórios

### 1. **Vendas por Período**

**Descrição:** Análise completa de vendas com agrupamento flexível.

**Agrupamentos disponíveis:**
- **Dia:** Vendas diárias
- **Semana:** Vendas semanais (domingo a sábado)
- **Mês:** Vendas mensais

**Dados fornecidos:**
- Total vendido (R$)
- Quantidade de vendas
- Quantidade de ingressos emitidos
- Ticket médio
- Total cancelado
- Detalhamento por forma de pagamento:
  - Dinheiro
  - PIX
  - Débito
  - Crédito

**Endpoint:** `GET /relatorios/vendas`

**Parâmetros:**
```typescript
{
  startDate: string;      // YYYY-MM-DD
  endDate: string;        // YYYY-MM-DD
  agruparPor?: 'dia' | 'semana' | 'mes';
  format?: 'json' | 'csv';
}
```

**Uso recomendado:**
- Fechamento diário
- Análise semanal de performance
- Relatórios mensais para contabilidade

---

### 2. **Visitantes por Hora (Curva de Demanda)**

**Descrição:** Análise de fluxo de visitantes ao longo do dia.

**Dados fornecidos:**
- Quantidade de visitantes por hora (0h-23h)
- Percentual de cada hora sobre o total
- Gráfico visual de barras

**Endpoint:** `GET /relatorios/visitantes-hora`

**Parâmetros:**
```typescript
{
  startDate: string;      // YYYY-MM-DD
  endDate: string;        // YYYY-MM-DD
  format?: 'json' | 'csv';
}
```

**Uso recomendado:**
- Planejamento de escala de funcionários
- Ajuste de horários de maior movimento
- Otimização de recursos operacionais

**Insights:**
- Picos de visitação (geralmente 10h-16h)
- Horários de menor movimento
- Padrões de fim de semana vs dias úteis

---

### 3. **Relatório Tributário**

**Descrição:** Dados consolidados para contabilidade e declarações fiscais.

**Dados fornecidos:**
- **Valores Gerais:**
  - Total Bruto
  - Total Cancelamentos
  - Total Líquido
  - Base de cálculo ICMS

- **Notas Fiscais:**
  - Quantidade de NF emitidas
  - Quantidade de NF canceladas

- **Cortesias:**
  - Quantidade de cortesias
  - Valor de referência (sem tributação)

- **Por Tipo de Ingresso:**
  - Quantidade vendida de cada tipo
  - Valor total por tipo

**Endpoint:** `GET /relatorios/tributario`

**Parâmetros:**
```typescript
{
  startDate: string;      // YYYY-MM-DD
  endDate: string;        // YYYY-MM-DD
  format?: 'json' | 'csv';
}
```

**Uso recomendado:**
- Fechamento mensal para contador
- Declarações fiscais
- Auditorias
- Planejamento tributário

**Importante:**
- Base de cálculo ICMS considera Total Líquido (após cancelamentos)
- Cortesias não entram na base tributável
- NF canceladas são rastreadas separadamente

---

### 4. **Vendas por Operador**

**Descrição:** Performance individual de cada operador de caixa.

**Dados fornecidos:**
- Nome e email do operador
- Perfil (ADMIN, CASHIER)
- Quantidade de vendas
- Total vendido (R$)
- Quantidade de ingressos emitidos
- Ticket médio por operador

**Endpoint:** `GET /relatorios/vendas-operador`

**Parâmetros:**
```typescript
{
  startDate: string;      // YYYY-MM-DD
  endDate: string;        // YYYY-MM-DD
  format?: 'json' | 'csv';
}
```

**Uso recomendado:**
- Avaliação de desempenho
- Identificação de melhores práticas
- Planejamento de treinamentos
- Definição de metas individuais

**Insights:**
- Operadores mais produtivos
- Ticket médio por operador
- Padrões de vendas

---

## 📥 Exportação de Dados

### **Formato CSV (Excel)**

Todos os relatórios podem ser exportados para CSV, compatível com:
- Microsoft Excel
- Google Sheets
- LibreOffice Calc
- Qualquer editor de planilhas

**Como exportar:**
1. Selecione o tipo de relatório
2. Defina o período (data início e fim)
3. Clique em "Gerar Relatório"
4. Clique em "📥 Exportar CSV"
5. O arquivo será baixado automaticamente

**Nome do arquivo:**
```
relatorio_{tipo}_{dataInicio}_{dataFim}.csv
```

Exemplos:
- `relatorio_vendas_2026-01-01_2026-01-31.csv`
- `relatorio_tributario_2026-01-01_2026-01-31.csv`

**Codificação:** UTF-8 (suporta caracteres especiais)

---

## 🖥️ Interface do Usuário

### **Página de Relatórios**

**Acesso:** Menu lateral → 📊 Relatórios (apenas ADMIN)

**Componentes:**

1. **Filtros:**
   - Tipo de Relatório (dropdown)
   - Agrupamento (apenas para Vendas)
   - Data Início (date picker)
   - Data Fim (date picker)

2. **Ações:**
   - 📈 Gerar Relatório (botão azul)
   - 📥 Exportar CSV (botão verde, aparece após gerar)

3. **Visualização:**
   - Tabelas responsivas
   - Totalizadores (quando aplicável)
   - Gráficos visuais (visitantes por hora)
   - Cards informativos (tributário)

---

## 🔒 Segurança e Permissões

**Acesso:** Apenas usuários com role **ADMIN**

**Proteções:**
- Autenticação via JWT obrigatória
- Middleware `requireAdmin` em todas as rotas
- Validação de datas
- Sanitização de parâmetros

---

## 💡 Casos de Uso

### **Caso 1: Fechamento Mensal para Contador**

1. Acesse Relatórios
2. Selecione "Relatório Tributário"
3. Data Início: 01/01/2026
4. Data Fim: 31/01/2026
5. Gerar Relatório
6. Exportar CSV
7. Enviar arquivo para contador

**Dados fornecidos:**
- Receita bruta e líquida
- NFs emitidas e canceladas
- Base ICMS
- Detalhamento por produto

---

### **Caso 2: Planejamento de Escala de Funcionários**

1. Acesse Relatórios
2. Selecione "Visitantes por Hora"
3. Data Início: 01/01/2026 (segunda-feira)
4. Data Fim: 07/01/2026 (domingo)
5. Gerar Relatório
6. Analisar picos de demanda

**Insights:**
- 10h-12h: 35% dos visitantes → 3 funcionários na catraca
- 14h-16h: 25% dos visitantes → 2 funcionários
- 8h-10h: 5% dos visitantes → 1 funcionário

---

### **Caso 3: Análise de Performance de Vendas**

1. Acesse Relatórios
2. Selecione "Vendas por Período"
3. Agrupamento: Semana
4. Período: Último mês
5. Gerar Relatório
6. Comparar semanas

**Análises possíveis:**
- Qual semana teve maior faturamento?
- Como se comportam as formas de pagamento?
- Qual o ticket médio semanal?
- Há tendência de crescimento?

---

### **Caso 4: Avaliação de Operadores**

1. Acesse Relatórios
2. Selecione "Vendas por Operador"
3. Período: Último mês
4. Gerar Relatório
5. Analisar performance individual

**Métricas de avaliação:**
- Quantidade de vendas
- Total vendido
- Ticket médio
- Comparação entre operadores

---

## 📊 Exemplos de Dados

### **Vendas por Período (Exemplo)**

| Período    | Total Vendido | Qtd Vendas | Qtd Ingressos | Ticket Médio | Dinheiro  | PIX       | Débito    | Crédito   |
|------------|---------------|------------|---------------|--------------|-----------|-----------|-----------|-----------|
| 01/01/2026 | R$ 12.450,00  | 124        | 186           | R$ 100,40    | R$ 2.500  | R$ 3.200  | R$ 3.150  | R$ 3.600  |
| 02/01/2026 | R$ 15.320,00  | 145        | 218           | R$ 105,66    | R$ 3.100  | R$ 4.500  | R$ 3.820  | R$ 3.900  |
| 03/01/2026 | R$ 18.750,00  | 178        | 267           | R$ 105,34    | R$ 3.800  | R$ 5.200  | R$ 4.650  | R$ 5.100  |

**TOTAL:** R$ 46.520,00 | 447 vendas | 671 ingressos

---

### **Visitantes por Hora (Exemplo)**

| Hora  | Quantidade | Percentual | Gráfico           |
|-------|------------|------------|-------------------|
| 08:00 | 15         | 2.5%       | ▓                 |
| 09:00 | 45         | 7.5%       | ▓▓▓               |
| 10:00 | 95         | 15.8%      | ▓▓▓▓▓▓▓▓          |
| 11:00 | 120        | 20.0%      | ▓▓▓▓▓▓▓▓▓▓        |
| 12:00 | 85         | 14.2%      | ▓▓▓▓▓▓▓           |
| 13:00 | 70         | 11.7%      | ▓▓▓▓▓▓            |
| 14:00 | 90         | 15.0%      | ▓▓▓▓▓▓▓           |
| 15:00 | 60         | 10.0%      | ▓▓▓▓▓             |
| 16:00 | 20         | 3.3%       | ▓▓                |

**Insight:** Pico entre 10h-12h (35.8% dos visitantes)

---

## 🛠️ Manutenção e Expansão

### **Adicionar Novo Tipo de Relatório:**

1. **Backend:**
   - Adicionar método em `ReportsService.ts`
   - Adicionar método de exportação em `ExportService.ts`
   - Criar rota em `server.ts`

2. **Frontend:**
   - Adicionar tipo em `TipoRelatorio`
   - Criar função de renderização
   - Adicionar opção no dropdown

### **Melhorias Futuras Sugeridas:**

- [ ] Exportação para PDF
- [ ] Gráficos interativos (Chart.js)
- [ ] Relatórios agendados (envio por email)
- [ ] Dashboard de BI com métricas em tempo real
- [ ] Comparação de períodos (ano anterior)
- [ ] Previsões e tendências (ML)
- [ ] Exportação para ERP/Contabilidade
- [ ] Relatório de NPS (satisfação)

---

## 📞 Suporte

Para dúvidas ou problemas:
1. Verifique se o período selecionado tem dados
2. Confirme que há vendas no período
3. Verifique logs do backend para erros SQL
4. Contate o administrador do sistema

---

**Sistema:** AquaTicket  
**Módulo:** Relatórios Avançados  
**Versão:** 1.0  
**Data:** 16/02/2026  
**Acesso:** Apenas ADMIN
