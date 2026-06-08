# Justificativa técnica de emissão de NFS-e em ambiente de produção para testes

Data de referência: `04/06/2026`

## Identificação

Empresa emitente: `ARGONAUTA COMERCIO E SERVICOS OCEANOGRAFICOS LTDA`

CNPJ: `00.643.743/0001-80`

Município: `Ubatuba/SP` - `cLocIncid = 3555406`

## Finalidade

Este documento tem por finalidade registrar, de forma objetiva e documental, que as NFS-e abaixo identificadas foram emitidas em ambiente de produção durante a fase de testes e implantação da integração do sistema AquaTicket com o Sistema Nacional de NFS-e.

A emissão ocorreu com caráter estritamente técnico, para validação do fluxo de:

- geração da DPS;
- assinatura digital;
- transmissão ao ambiente nacional;
- retorno/autorização;
- armazenamento do XML oficial;
- tentativa de cancelamento posterior.

## NFS-e abrangidas por esta justificativa

### 1) NFS-e nº 156

- Chave de acesso: `35554062200643743000180000000000015626064774710560`
- NFS-e: `156`
- DPS: `2`
- Série da DPS: `900`
- Ambiente da DPS: `1` - produção
- Data de emissão da DPS: `2026-06-02T15:20:07-03:00`
- Data de geração da NFS-e: `2026-06-02T15:20:36-03:00`
- Situação: `cStat = 100` - autorizada
- Número DFSe: `305958`
- Valor da base de cálculo: `R$ 14.000,00`
- Alíquota aplicada: `5,00%`
- Valor do ISSQN: `R$ 700,00`
- Valor líquido: `R$ 14.000,00`
- Quantidade vinculada no xInfComp: `2 venda(s)`

### 2) NFS-e nº 157

- Chave de acesso: `35554062200643743000180000000000015726062968970255`
- NFS-e: `157`
- DPS: `4`
- Série da DPS: `900`
- Ambiente da DPS: `1` - produção
- Data de emissão da DPS: `2026-06-02T16:55:59-03:00`
- Data de geração da NFS-e: `2026-06-02T16:56:27-03:00`
- Situação: `cStat = 100` - autorizada
- Número DFSe: `306211`
- Valor da base de cálculo: `R$ 17.500,00`
- Alíquota aplicada: `5,00%`
- Valor do ISSQN: `R$ 875,00`
- Valor líquido: `R$ 17.500,00`
- Quantidade vinculada no xInfComp: `2 venda(s)`

## Comprovação extraída dos XMLs

Os XMLs oficiais anexos demonstram, de maneira inequívoca, que:

1. As emissões ocorreram em **ambiente de produção**.
2. Foi utilizada a **série 900**, empregada nos testes técnicos da integração.
3. As duas notas foram **autorizadas pela SEFIN Nacional** com `cStat = 100`.
4. Cada emissão correspondeu a **um lote de 2 vendas** processadas pelo AquaTicket.
5. Os valores de `R$ 14.000,00` e `R$ 17.500,00` decorreram do somatório dos itens vinculados aos lotes de teste processados no sistema.

## Justificativa técnica

As emissões foram realizadas exclusivamente para validação da integração do AquaTicket com a API da NFS-e e para conferência do comportamento do sistema em ambiente real de produção, inclusive quanto a:

- estrutura da DPS;
- assinatura digital;
- parâmetros fiscais;
- autorização pela SEFIN Nacional;
- consulta do XML oficial;
- rotina de cancelamento.

Não houve intenção de emissão comercial ordinária. Tratou-se de emissão técnica de implantação, em ambiente de produção, para assegurar o correto funcionamento do fluxo fiscal antes da utilização definitiva em operação.

## Observação relevante

O processo de cancelamento posterior encontrou restrições de parametrização municipal da própria SEFIN Nacional, o que reforça que as notas foram efetivamente autorizadas em produção e que a necessidade de cancelamento decorreu da fase de testes e de saneamento operacional da integração.

## Texto sugerido para protocolo na prefeitura

> Informamos que, durante a fase de testes e implantação da integração do sistema AquaTicket com o Sistema Nacional de NFS-e, foram emitidas em ambiente de produção as NFS-e nº 156 e nº 157, ambas com série 900, exclusivamente para validação técnica do fluxo de geração da DPS, assinatura digital, transmissão, autorização, consulta e cancelamento.  
>  
> As notas foram geradas automaticamente pelo sistema a partir de lotes de teste contendo 2 vendas cada, conforme demonstram os XMLs oficiais anexos, e não representam operação comercial definitiva.  
>  
> Solicitamos a gentileza de considerar tais emissões como decorrentes de teste técnico de implantação, para fins de análise fiscal e orientação quanto ao tratamento adequado junto à municipalidade.

## Anexos

- `35554062200643743000180000000000015626064774710560.xml`
- `35554062200643743000180000000000015726062968970255 (1).xml`

