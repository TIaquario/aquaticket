# NFS-e SEFIN Nacional - Estado Atual em 2026-06-02

## Objetivo
Este documento consolida o estado real da integracao de NFS-e do AquaTicket em `2026-06-02`, incluindo:
- configuracao correta de producao e homologacao
- fluxo atual de emissao dentro do AquaTicket
- ajustes tecnicos ja implementados
- diagnostico dos erros encontrados
- situacao fiscal da serie `900` em producao
- pendencias reais para manter a operacao estavel

---

## Resumo Executivo

Em `2026-06-02`, o AquaTicket conseguiu emitir NFS-e com sucesso na SEFIN Nacional em producao.

Retorno confirmado:
- `success: true`
- `status: 201`
- `tipoAmbiente: 1`
- `testedUrl: https://sefin.nfse.gov.br/SefinNacional/nfse`
- `chaveAcesso: 35554062200643743000180000000000015626064774710560`
- `dataHoraProcessamento: 2026-06-02T15:20:36.4237565-03:00`

Conclusao:
- a integracao esta funcional tecnicamente
- a serie `900` em producao foi aceita pela SEFIN nesse fluxo
- o principal problema atual nao e layout XML, e sim perda/reset da configuracao operacional ativa de NFS-e

---

## Situacao Fiscal da Numeracao

### Serie 900 em producao
Durante os testes reais, a SEFIN respondeu em ambiente `tipoAmbiente = 1` para DPS/NFS-e com serie `900`.

Isso significa:
- `serie 900` nao deve ser tratada automaticamente como homologacao
- houve aceitacao em producao real pela SEFIN Nacional

### Numeracao 1
A DPS/NFS-e de serie `900`, numero `1`, deve ser tratada como fiscalmente valida em producao.

Base para essa conclusao:
- a SEFIN respondeu com `E0014` para o conjunto ja existente
- esse retorno veio com `tipoAmbiente: 1`
- isso indica que a NFS-e correspondente ja havia sido gerada anteriormente em producao

Conclusao operacional:
- o numero `1` nao deve ser reutilizado
- o numero `1` deve ser considerado com valor fiscal ate consulta em contrario

### Numeracao 2
O numero `2` apareceu varias vezes nos testes posteriores, mas ainda sofreu rejeicoes de negocio.

Conclusao:
- numero `2` so sera fiscalmente valido quando houver retorno de sucesso `201`

---

## Problema Atual Principal

O registro operacional ativo no banco foi encontrado com os campos de NFS-e resetados ou vazios.

Estado encontrado no registro mais recente de `OperationalSettings`:
- `nfse_enabled = false`
- `nfse_environment = HOMOLOGACAO`
- `nfse_adn_base_url_homolog = ""`
- `nfse_adn_base_url_prod = ""`
- `nfse_adn_pfx_path = ""`
- `nfse_adn_cert_path = ""`
- `nfse_adn_key_path = ""`
- `nfse_codigo_tributacao_municipio = "120"`

Impacto direto:
- a tela volta a montar payload com `ambiente = homologacao`
- o codigo de tributacao municipal volta para `120`
- a emissao pode falhar com `500` generico
- sem URL base e sem certificado, o cliente nao consegue chegar corretamente na SEFIN

---

## Configuracao Correta da Tela `Configuracoes > NFS-e`

### Campos obrigatorios
- `NFS-e habilitada`: `sim`
- `Ambiente`: `Produção`

### Base URLs corretas
- `Base URL Homologação`: `https://sefin.producaorestrita.nfse.gov.br/SefinNacional`
- `Base URL Produção`: `https://sefin.nfse.gov.br/SefinNacional`

Observacao:
- o sufixo `/SefinNacional` precisa estar presente
- sem esse sufixo, o cliente entra em fallback e tenta rotas erradas

### Certificado
Usar um destes modos:

1. Preferencial:
- `PFX Path`
- `PFX Passphrase`

2. Alternativo:
- `CRT Path`
- `KEY Path`

Sem isso:
- a conexao mTLS nao funciona
- a emissao nao chega corretamente na SEFIN

### Municipio e servico
- `Código município emissor`: `3555406`
- `Código município prestação`: `3555406`
- `Código serviço municipal`: `12.08.01`
- `Item lista serviço`: `12`
- `Código tributação municipal`: `150`
- `CNAE`: `8230001`
- `Alíquota`: `5`

### Serie e numeracao
- homologacao: `900`
- producao:
  - regra padrao: `1`
  - override temporario existente no sistema: `900`

No estado testado com sucesso em producao:
- serie utilizada: `900`

---

## Fluxo Atual Dentro do AquaTicket

### Operacao manual assistida
Tela:
- `Operacao > NFS-e manual`

Fluxo esperado:
1. selecionar as vendas
2. clicar em `Transmitir NFS-e`
3. receber retorno `201`
4. abrir consulta publica oficial
5. exportar XML oficial
6. manter chave e ID da DPS disponiveis no retorno

### Pos-emissao premium ja implementado
Na tela de emissao manual:
- card visual de sucesso
- chave de acesso visivel
- ID da DPS visivel
- horario de processamento
- endpoint utilizado
- botao `Abrir consulta pública`
- botao `Baixar XML oficial`
- botao `Imprimir comprovante`
- botao `Consultar e baixar XML`
- botoes `Copiar chave` e `Copiar ID`

---

## Ajustes Tecnicos Ja Implementados

### Backend

#### Cliente NFS-e
Arquivo:
- `src/services/fiscal/NfseAdnClient.ts`

Ajustes relevantes:
- normalizacao de `dhEmi` no servidor para evitar `E0008`
- assinatura XML trocada para `xml-crypto`
- persistencia do XML DPS assinado em runtime para diagnostico
- fallback de `prest.IM` a partir do cadastro da empresa
- sanitizacao da IM para apenas digitos
- limpeza de campos invalidos do tomador anonimo
- `cNaoNIF=2` para tomador anonimo
- remocao de `prest.end`
- remocao de `prest.xNome`
- regra de `pAliq` para nao optante
- ajuste de `totTrib` para satisfazer regra e schema
- inclusao de `atvEvento` para item `12`
- fallback do endereco de evento para:
  - `Guarani`
  - `859`
  - `Barra da Lagoa`
  - `11689046`
- exclusao do ADN do fluxo de emissao da NFS-e, consulta por chave, DPS e eventos
- emissao agora prioriza apenas bases da SEFIN
- melhoria de diagnostico para falhas sem resposta util

#### Rotas backend
Arquivo:
- `src/server.ts`

Rotas relevantes:
- `POST /fiscal/nfse/adn/emitir`
- `GET /fiscal/nfse/adn/nfse/:chaveAcesso`
- `GET /fiscal/nfse/adn/dps/:id`
- `GET /fiscal/nfse/adn/eventos/:chaveAcesso`
- `GET /fiscal/nfse/adn/parametros-municipais/:codigoMunicipio/convenio`

Outros ajustes:
- retentativa automatica em `E0014`
- persistencia do XML oficial da NFS-e em `movimentacaoFiscal.xml`
- retorno do XML oficial decodificado para o frontend em `artifacts.nfseXml`

### Frontend

Arquivo principal:
- `pdv-frontend/src/pages/NfseEmissaoManual.tsx`

Ajustes relevantes:
- preenchimento automatico de chave e ID da DPS apos sucesso
- exportacao do retorno JSON
- exportacao do XML oficial
- abertura de consulta publica
- consulta e download do XML por chave
- painel visual premium de sucesso
- incremento automatico do proximo numero apos sucesso
- tratamento visual para `E0014`

Tela de configuracao:
- `pdv-frontend/src/pages/configuracoes/Nfse.tsx`

Ajuste relevante:
- checkbox de override temporario para permitir serie `900` em producao

---

## Linha do Tempo dos Erros e Causas

### `E0037`
Descricao:
- municipio emissor inexistente no cadastro de convenio municipal

Leitura:
- nao significou falta de adesao de Ubatuba
- foi superado ao avancar no diagnostico de ambiente/cadastro

### `E0008`
Descricao:
- data de emissao da DPS posterior ao processamento

Causa:
- horario do frontend/PDV

Correcao:
- `dhEmi` passou a ser normalizado no backend

### `E0314`
Descricao:
- codigo de tributacao municipal invalido ou nao administrado

Causa:
- uso de `120`

Correcao:
- para o caso validado no emissor oficial, usar `150`

### `E0714`
Descricao:
- erro na assinatura

Causa:
- assinatura XML manual insuficiente

Correcao:
- migracao para `xml-crypto`

### `E0116`
Descricao:
- IM obrigatoria para o prestador

Correcao:
- fallback para `cityRegistration`
- IM sanitizada para digitos

### `E0014`
Descricao:
- serie + numero + municipio + documento ja existente

Leitura:
- prova de existencia de emissao anterior em producao

Correcao:
- retentativa automatica com proximo numero

### `E0240`
Descricao:
- CEP do tomador invalido

Causa:
- placeholders no tomador anonimo

Correcao:
- nao enviar endereco placeholder para tomador anonimo

### `E0226`
Descricao:
- valor `0` invalido para motivo de nao informacao do NIF

Correcao:
- usar `cNaoNIF = 2`

### `E0625`
Descricao:
- aliquota nao permitida para Simples em certos cenarios

Causa:
- cadastro tributario divergente

Correcao:
- alinhamento com `LUCRO_PRESUMIDO`

### `E0128`
Descricao:
- endereco do prestador nao deve ser informado

Correcao:
- remocao de `prest.end`

### `E0617`
Descricao:
- aliquota nao permitida para nao optante

Correcao:
- remocao de `pAliq` para nao optante

### `E0713`
Descricao:
- informacoes de tributos do Simples nao podem ser enviadas para nao optante

Correcao:
- ajuste do grupo `totTrib`

### `E0390`
Descricao:
- grupo de atividade/evento obrigatorio para item `12`

Correcao:
- inclusao de `atvEvento`

### `E1235`
Descricao:
- falha de schema XML

Causa:
- varios detalhes de nome de tag/estrutura do grupo de evento

Correcoes:
- `desc` -> `xNome`
- endereco simplificado de `atvEvento.end`

### `E0398`
Descricao:
- CEP do local do evento deve corresponder ao municipio/local da prestacao

Correcao:
- fallback para `11689046`, `Barra da Lagoa`

### `E0121`
Descricao:
- nome do prestador nao deve ser informado quando o emitente e o proprio prestador

Correcao:
- remocao de `prest.xNome`

### `429 Too Many Requests`
Descricao:
- excesso de tentativas em endpoints errados

Causa:
- fallback para `adn.nfse.gov.br`
- base configurada sem `/SefinNacional`

Correcao:
- exclusao do ADN do fluxo de emissao
- uso correto da base `/SefinNacional`

---

## Comportamento Esperado da Configuracao Correta

Com configuracao correta, a tentativa util de emissao deve aparecer como:
- `https://sefin.nfse.gov.br/SefinNacional/nfse`

Sinais de configuracao errada:
- tentativas iniciando em `https://sefin.nfse.gov.br/nfse`
- tentativas caindo em `https://adn.nfse.gov.br/...`
- payload com `ambiente = homologacao`
- payload com `codigoTributacaoMunicipio = 120`

---

## Confirmacao de Ubatuba no Sistema Nacional

Diagnostico realizado com base em fontes oficiais:
- Ubatuba consta como aderente/ativo no ecossistema do Sistema Nacional
- ha decreto local apontando o uso do emissor nacional

Leitura pratica:
- o municipio esta dentro do universo esperado da integracao
- os erros encontrados foram de parametrizacao, layout e configuracao ativa do sistema, nao de inexistencia de adesao

---

## Check-list Operacional para Voltar a Emitir

1. Abrir `Configuracoes > NFS-e`
2. Garantir:
- ambiente em `Produção`
- URLs preenchidas com `/SefinNacional`
- certificado real configurado
- codigo tributacao municipal = `150`
3. Salvar
4. Reiniciar backend
5. Reabrir a tela de emissao manual
6. Confirmar no payload automatico:
- `ambiente = producao`
- `codigoTributacaoMunicipio = 150`
7. Emitir novamente

---

## Riscos Operacionais Atuais

### 1. Configuracao operacional perdida
O maior risco atual e a linha ativa de `OperationalSettings` ficar com defaults ou campos vazios.

Efeitos:
- ambiente volta para homologacao
- serie e numeracao podem ficar inconsistentes
- URLs podem sumir
- certificado pode deixar de ser referenciado

### 2. Reuso acidental de numeracao
A numeracao `1` ja deve ser tratada como fiscal em producao.

### 3. Rate limit
Tentativas repetidas com base errada podem provocar `429`.

---

## Arquivos Mais Importantes para Manutencao

- `src/services/fiscal/NfseAdnClient.ts`
- `src/server.ts`
- `src/services/SettingsService.ts`
- `pdv-frontend/src/pages/NfseEmissaoManual.tsx`
- `pdv-frontend/src/pages/configuracoes/Nfse.tsx`

---

## Estado Recomendado a Partir de Agora

Para manter a operacao estavel:
- usar apenas bases SEFIN com `/SefinNacional`
- manter configuracao ativa de NFS-e preenchida e validada
- evitar reemitir numero `1`
- usar `codigoTributacaoMunicipio = 150`
- manter o fluxo premium da tela manual como caminho principal de operacao

---

## Observacao Final

O sistema chegou a emitir NFS-e valida em producao no mesmo dia deste documento. Portanto, a integracao nao esta bloqueada por limitacao estrutural da SEFIN ou do AquaTicket. O ponto critico atual e preservar e restaurar corretamente a configuracao operacional ativa da NFS-e.
