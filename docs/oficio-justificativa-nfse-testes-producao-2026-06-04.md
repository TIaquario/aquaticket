# OFÍCIO

**Assunto:** Justificativa técnica de emissão de NFS-e em ambiente de produção para testes de integração

**Data de referência:** 04/06/2026

**À Prefeitura Municipal de Ubatuba**  
**A/C: Setor de Fiscalização e Tributação**

Prezados,

Na qualidade de responsável pela implantação e ajustes do sistema **AquaTicket**, vimos por meio deste apresentar justificativa técnica referente à emissão de duas NFS-e em ambiente de produção, ocorridas durante a fase de testes da integração com o **Sistema Nacional de NFS-e**.

As emissões foram realizadas exclusivamente para validação do fluxo fiscal, contemplando:

- geração e assinatura da DPS;
- transmissão ao ambiente nacional;
- retorno/autorização da NFS-e;
- consulta do XML oficial;
- tentativa de cancelamento posterior.

As notas foram emitidas em caráter estritamente técnico, sem intuito de operação comercial ordinária, durante o processo de implantação e saneamento da integração fiscal do sistema.

## Identificação das NFS-e

### 1) NFS-e nº 156

- Chave de acesso: `35554062200643743000180000000000015626064774710560`
- DPS: `2`
- Série da DPS: `900`
- Ambiente da DPS: `1` - produção
- Data de emissão da DPS: `2026-06-02T15:20:07-03:00`
- Data de geração da NFS-e: `2026-06-02T15:20:36-03:00`
- Situação: `cStat = 100` - autorizada
- Base de cálculo: `R$ 14.000,00`
- Alíquota aplicada: `5,00%`
- ISSQN: `R$ 700,00`

### 2) NFS-e nº 157

- Chave de acesso: `35554062200643743000180000000000015726062968970255`
- DPS: `4`
- Série da DPS: `900`
- Ambiente da DPS: `1` - produção
- Data de emissão da DPS: `2026-06-02T16:55:59-03:00`
- Data de geração da NFS-e: `2026-06-02T16:56:27-03:00`
- Situação: `cStat = 100` - autorizada
- Base de cálculo: `R$ 17.500,00`
- Alíquota aplicada: `5,00%`
- ISSQN: `R$ 875,00`

## Demonstração técnica

Os XMLs oficiais demonstram que as notas foram efetivamente autorizadas em produção, com os seguintes elementos relevantes:

- `tpAmb = 1` na DPS, indicando ambiente de produção;
- `serie = 900`, utilizada nos testes de integração;
- empresa emitente `ARGONAUTA COMERCIO E SERVICOS OCEANOGRAFICOS LTDA`;
- município `Ubatuba/SP` (`cLocIncid = 3555406`);
- `cStat = 100`, indicando autorização pela SEFIN Nacional;
- `xInfComp` informando que as notas foram geradas automaticamente pelo AquaTicket para `2 venda(s)`.

## Esclarecimento

Ressaltamos que as emissões acima descritas não correspondem a movimentação comercial definitiva, mas sim a testes técnicos realizados no período de implantação e ajustes do sistema.

O processo de cancelamento posterior encontrou restrições de parametrização municipal da própria SEFIN Nacional, o que reforça que a emissão ocorreu em produção e que a necessidade de cancelamento decorreu da fase de testes e saneamento operacional.

## Pedido

Diante do exposto, solicitamos a gentileza de considerar as emissões acima como decorrentes de teste técnico de implantação, para fins de análise e orientação quanto ao tratamento fiscal adequado perante a municipalidade.

Sem mais para o momento, colocamo-nos à disposição para quaisquer esclarecimentos adicionais que se façam necessários.

Atenciosamente,

**AquaTicket / Responsável pela implantação**  
**ARGONAUTA COMERCIO E SERVICOS OCEANOGRAFICOS LTDA**  
**CNPJ: 00.643.743/0001-80**

## Anexos

- `35554062200643743000180000000000015626064774710560.xml`
- `35554062200643743000180000000000015726062968970255 (1).xml`

