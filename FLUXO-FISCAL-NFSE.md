# Fluxo Fiscal do AquaTicket - NFS-e para Serviços

## Entendimento Correto da Tributação

### Ingressos = Serviços (NFS-e Municipal)
✅ **Correto:** Ingressos de entretenimento são **prestação de serviços**  
✅ **Documento Fiscal:** **NFS-e (Nota Fiscal de Serviço Eletrônica)**  
✅ **Órgão Emissor:** **Prefeitura de Ubatuba** (não SEFAZ-SP)  
✅ **Portal:** Sistema da prefeitura (varia por município)  
✅ **Imposto:** ISS (Imposto Sobre Serviços)  

### Produtos Físicos = Mercadorias (NFC-e Estadual)
✅ **Documento Fiscal:** **NFC-e (Nota Fiscal do Consumidor Eletrônica)**  
✅ **Órgão Emissor:** **SEFAZ-SP** (Secretaria da Fazenda do Estado)  
✅ **Imposto:** ICMS (Imposto sobre Circulação de Mercadorias)  

## Fluxo Atual do Sistema

```
┌──────────────────────────────────────────────────────────┐
│                   VENDA DE INGRESSO                      │
└──────────────────────────────────────────────────────────┘
                          │
                          ▼
        ┌─────────────────────────────────┐
        │   1. PDV registra venda         │
        │   2. Gera tickets com QR Code   │
        │   3. Imprime ingresso           │
        └─────────────────────────────────┘
                          │
                          ▼
        ┌─────────────────────────────────┐
        │   Fiscal Worker detecta:        │
        │   "Contém apenas ingressos"     │
        └─────────────────────────────────┘
                          │
                          ▼
        ┌─────────────────────────────────┐
        │   Cria MovimentacaoFiscal:      │
        │   status: "PENDENTE_NFS"        │
        │   errorLog: "Aguardando NFS-e"  │
        └─────────────────────────────────┘
                          │
                          ▼
        ┌─────────────────────────────────┐
        │   Libera ingressos no Redis     │
        │   (prontos para check-in)       │
        └─────────────────────────────────┘
                          │
                          ▼
        ┌─────────────────────────────────┐
        │   🧑‍💼 AÇÃO MANUAL NECESSÁRIA     │
        │   Acessar portal da prefeitura  │
        └─────────────────────────────────┘
```

## Processo Manual de Emissão de NFS-e

### Passo 1: Consultar Vendas Pendentes
**Endpoint:** `GET /fiscal/pendentes-nfse`

```json
{
  "total": 5,
  "vendas": [
    {
      "id": "mov_123",
      "orderId": "ord_456",
      "createdAt": "2026-02-14T20:30:00Z",
      "order": {
        "id": "ord_456",
        "total": 180.00,
        "items": [
          {
            "ticketName": "Combo Família (4)",
            "quantity": 1,
            "price": 180.00
          }
        ]
      }
    }
  ]
}
```

### Passo 2: Acessar Portal da Prefeitura
1. Acesse o sistema de NFS-e da Prefeitura de Ubatuba
2. Login com certificado digital ou usuário/senha
3. Menu: **Emitir Nota Fiscal de Serviço**

### Passo 3: Preencher Dados da NFS-e
**Prestador de Serviço:**
- Razão Social: AQUÁRIO DE UBATUBA LTDA
- CNPJ: 00.000.000/0001-00
- Inscrição Municipal: XXXXX

**Tomador de Serviço:**
- CPF/CNPJ: (do cliente - se informado)
- Nome: CONSUMIDOR FINAL (se não identificado)

**Serviço Prestado:**
- Código de Serviço: **12.13** (Diversão, lazer, entretenimento)
- Descrição: "Ingresso para visitação ao Aquário de Ubatuba"
- Valor: R$ 180,00
- ISS: R$ 9,00 (5% - verifique alíquota do município)

### Passo 4: Emitir e Obter Número
- Sistema da prefeitura gera número da NFS-e
- Exemplo: **2026/000123**
- Baixar XML/PDF da NFS-e

### Passo 5: Registrar no Sistema
**Endpoint:** `POST /fiscal/marcar-nfse-emitida`

```json
{
  "movimentacaoId": "mov_123",
  "numeroNfse": "2026/000123"
}
```

**Resultado:**
- Status muda de `PENDENTE_NFS` → `ENVIADO`
- Campo `xml` recebe: `"NFS-e: 2026/000123"`
- Campo `errorLog` é limpo

## Dashboard: Seção NFS-e Pendentes

### Interface Sugerida

```
┌─────────────────────────────────────────────────────────┐
│  📋 VENDAS PENDENTES DE NFS-e                          │
├─────────────────────────────────────────────────────────┤
│                                                         │
│  ⚠️ 5 vendas aguardando emissão de NFS-e              │
│                                                         │
│  [Acessar Portal da Prefeitura]                        │
│                                                         │
├─────────────────────────────────────────────────────────┤
│  Data/Hora    │  Pedido      │  Valor    │  Itens     │
├─────────────────────────────────────────────────────────┤
│  14/02 20:30  │  ord_456     │  R$ 180   │  1x Combo  │
│  14/02 19:15  │  ord_455     │  R$ 60    │  1x Inteira│
│  14/02 18:42  │  ord_454     │  R$ 360   │  2x Combo  │
│  ...          │  ...         │  ...      │  ...       │
├─────────────────────────────────────────────────────────┤
│                                                         │
│  Ações para ord_456:                                    │
│  [✅ Marcar como Emitida]  Nº NFS-e: [________]       │
│  [📋 Copiar Dados para Portal]                         │
│                                                         │
└─────────────────────────────────────────────────────────┘
```

## Ticket Impresso Atualizado

### Antes (Incorreto - mencionava SEFAZ/NFC-e):
```
-- Documento Fiscal --
Consulte pela Chave de Acesso em:
www.nfce.fazenda.sp.gov.br/consulta
CHAVE: (Será preenchida pelo worker fiscal)
(QR Code da NFC-e aqui)
```

### Depois (Correto):
```
AQUÁRIO DE UBATUBA
CNPJ: 00.000.000/0001-00
Serviço de entretenimento e lazer
Documento auxiliar - Não é documento fiscal
```

**Nota:** O ingresso impresso é apenas um **documento de controle**, não tem valor fiscal. A NFS-e é emitida separadamente no portal da prefeitura.

## Automação Futura (Opcional)

### Integração com API da Prefeitura
Se a Prefeitura de Ubatuba disponibilizar API Web Service:

```typescript
// Exemplo de integração automática
async function emitirNfseAutomatica(order: Order) {
  const payload = {
    prestador: {
      cnpj: '00000000000100',
      inscricaoMunicipal: 'XXXXX'
    },
    servico: {
      codigo: '12.13',
      descricao: 'Ingresso para visitação',
      valorServico: order.total,
      aliquota: 5.0
    },
    tomador: {
      cpf: order.user.cpf || null,
      nome: order.user.name || 'CONSUMIDOR FINAL'
    }
  };

  const response = await axios.post(
    'https://nfse.ubatuba.sp.gov.br/api/emitir',
    payload,
    { 
      headers: { 
        'Authorization': `Bearer ${TOKEN}`,
        'Content-Type': 'application/json'
      }
    }
  );

  return response.data.numeroNfse;
}
```

## Relatórios Fiscais

### Relatório Diário para Contabilidade
```sql
SELECT 
  DATE(o."createdAt") as data,
  COUNT(*) as vendas,
  SUM(o.total) as receita_bruta,
  SUM(o.total * 0.05) as iss_devido,
  COUNT(CASE WHEN mf.status = 'ENVIADO' THEN 1 END) as nfse_emitidas,
  COUNT(CASE WHEN mf.status = 'PENDENTE_NFS' THEN 1 END) as nfse_pendentes
FROM "Order" o
LEFT JOIN "MovimentacaoFiscal" mf ON mf."orderId" = o.id
WHERE o.status = 'PAID'
  AND o."createdAt" >= CURRENT_DATE
GROUP BY DATE(o."createdAt")
ORDER BY data DESC;
```

## Conformidade Fiscal

### ✅ Obrigações Cumpridas
- [x] Sistema registra todas as vendas
- [x] Vendas são rastreáveis (Order ID)
- [x] Worker fiscal identifica serviços
- [x] Status `PENDENTE_NFS` marca vendas não fiscalizadas
- [x] Dashboard alerta sobre pendências

### ⚠️ Obrigações Manuais
- [ ] Emissão diária de NFS-e no portal
- [ ] Conferência mensal de NFS-e emitidas vs vendas
- [ ] Apuração de ISS (Imposto Sobre Serviços)
- [ ] Declaração mensal ao município
- [ ] Guarda de XMLs por 5 anos

## Diferenças: NFS-e vs NFC-e

| Aspecto | NFS-e (Serviços) | NFC-e (Produtos) |
|---------|------------------|------------------|
| **Tipo** | Nota Fiscal de **Serviço** | Nota Fiscal de **Consumidor** |
| **Órgão** | Prefeitura Municipal | SEFAZ Estadual |
| **Imposto** | ISS (Municipal) | ICMS (Estadual) |
| **Portal** | Sistema da Prefeitura | Sistema SEFAZ-SP |
| **Exemplos** | Ingressos, consultas, aulas | Camisetas, souvenirs, bebidas |
| **Automação** | Depende do município | API padronizada (XML assinado) |
| **AquaTicket** | ✅ Ingressos | ⚠️ Futuros produtos da loja |

## Próximos Passos

1. **Obter Credenciais do Portal NFS-e**
   - Contatar Secretaria da Fazenda de Ubatuba
   - Solicitar login/senha ou certificado digital

2. **Treinar Equipe**
   - Processo de emissão manual
   - Como acessar relatório de pendências
   - Quando emitir NFS-e (diário, semanal)

3. **Rotina Fiscal**
   - Definir horário para emissão (ex: todo dia às 18h)
   - Responsável pela tarefa
   - Backup dos XMLs das NFS-e

4. **Integração Automática (Futuro)**
   - Verificar se prefeitura disponibiliza API
   - Implementar integração automática
   - Eliminar processo manual

---

**Resumo:** Ingressos são **serviços** e precisam de **NFS-e emitida manualmente no portal da prefeitura**. O sistema AquaTicket registra todas as vendas e marca como `PENDENTE_NFS` para controle. A emissão da NFS-e deve ser feita diariamente no portal municipal.

**Status:** ✅ Sistema preparado para controle de NFS-e  
**Data:** 2026-02-14
