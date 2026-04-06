# Plano Tecnico de Homologacao SiTef

Data: 27/03/2026  
Projeto: AquaTicket  
Escopo: PDV + Backend + Integracao TEF via CliSiTef

## 1. Objetivo

Este documento mapeia o estado atual da integracao TEF do AquaTicket frente aos requisitos de homologacao do SiTef e define a ordem de implementacao recomendada para chegar em um ambiente homologavel com menor retrabalho.

## 2. Diagnostico executivo

Status atual: **PARCIAL / NAO HOMOLOGAVEL AINDA**

O sistema ja possui:
- carga da DLL CliSiTef;
- inicio e finalizacao de transacao;
- provider TEF no fluxo principal;
- persistencia operacional de transacoes;
- painel administrativo basico de TEF;
- modal TEF no PDV.

O sistema ainda nao possui, de forma homologavel:
- loop interativo completo do CliSiTef;
- exibicao fiel das mensagens da DLL no PDV;
- cancelamento administrativo real no SiTef;
- tratamento de pendencias pos-queda;
- desfazimento automatico por timeout;
- persistencia separada de NSU SiTef, NSU Host e vias do comprovante;
- configuracao operacional de SiTef via menu administrativo;
- teste de comunicacao real com SiTef.

## 3. Aderencia por requisito

### 3.1 Requisitos de Integracao Tecnica

1. Implementacao da CliSiTef: **PARCIAL**
- Existe em [CliSitefService.ts](C:/Projetos-Aquario/AquaTicket/src/services/payment/CliSitefService.ts)
- Carrega DLL e chama:
  - `ConfiguraIntSiTefInterativo`
  - `IniciaFuncaoSiTefInterativo`
  - `ContinuaFuncaoSiTefInterativo`
  - `FinalizaFuncaoSiTefInterativo`

2. Gerenciamento de estados / loop de eventos: **PARCIAL**
- Hoje trata:
  - mensagem
  - aguarde
  - remove aguarde
  - imprime comprovante
- Hoje nao trata adequadamente:
  - `OBTEM_CAMPO`
  - `EXIBE_MENU`
  - `CONFIRMA_DADOS`

3. Coleta de dados dinamica / Continuar Operacao: **INSUFICIENTE**
- O loop existe, mas a resposta interativa para coleta ainda nao esta implementada.

### 3.2 Fluxos de Transacao Obrigatorios

1. Venda credito/debito: **PARCIAL**
- Fluxo existe via `/payment/initiate` com `CliSitefTefProvider`
- Ainda precisa validar comportamento real com host, mensagens e persistencia completa.

2. Voucher: **NAO ATENDIDO**
- Nao ha fluxo identificado para voucher/beneficio/alimentacao.

3. NFC / aproximacao: **PARCIAL**
- Existe deteccao em [PinpadService.ts](C:/Projetos-Aquario/AquaTicket/src/services/hardware/PinpadService.ts)
- Nao ha garantia de fechamento disso no fluxo principal do CliSiTef.

4. Cancelamento (estorno no dia): **NAO ATENDIDO DE FORMA HOMOLOGAVEL**
- Existe rota administrativa:
  - `/payment/tef/admin-cancel`
- Mas no provider atual ela nao aciona cancelamento real no SiTef.

5. Reimpressao: **PARCIAL**
- Existe:
  - `/payment/tef/reprint`
- Hoje reaproveita recibo salvo ou fallback de banco, mas ainda precisa garantir aderencia total ao cupom retornado pelo SiTef.

### 3.3 Tratamento de Erros e Resiliencia

1. Tratamento de pendencia: **NAO ATENDIDO**
- Existe `PaymentOrchestrator`, mas nao existe rotina de retomada operacional TEF apos queda/reabertura.

2. Desfazimento por timeout: **NAO ATENDIDO**
- Existe `confirmarTransacao(false)`, mas nao ha trilha automatica completa disparada por timeout real.

3. Interrupcao do operador: **NAO ATENDIDO CORRETAMENTE**
- O cancelamento atual do modal chama `/payment/cancel`
- No caso do CliSiTef isso ainda nao fecha o ciclo real de desfazimento/cancelamento no host.

### 3.4 Gestao de Comprovantes e Banco

Obrigatorios para homologacao:
- NSU SiTef
- NSU Host
- codigo de autorizacao
- data/hora
- texto do cupom cliente
- texto do cupom loja

Status atual: **PARCIAL**

Hoje temos:
- `authorizationCode`
- `providerTransactionId`
- `receipt`
- `createdAt/updatedAt`

Mas ainda falta persistir de forma clara e separada:
- `nsuSitef`
- `nsuHost`
- `receiptStore`
- `receiptCustomer`

### 3.5 Interface e Layout

1. Padronizacao de mensagens: **NAO ATENDIDO**
- O modal do PDV usa mensagens genericas em [PaymentTefModal.tsx](C:/Projetos-Aquario/AquaTicket/pdv-frontend/src/components/PaymentTefModal.tsx)
- Ainda nao consome em tempo real o texto bruto do loop da DLL.

2. Bloqueio de teclado/funcoes do PDV: **PARCIAL**
- Ja existe bloqueio de muitos controles durante checkout
- Ainda nao existe um lock TEF formal, centralizado e auditavel para toda a automacao.

### 3.6 Menu Administrativo

1. Configuracao IP/porta do SiTef: **NAO ATENDIDO**
- Hoje depende de `.env`

2. Teste de comunicacao: **PARCIAL**
- Existe teste/status de pinpad
- Nao existe teste funcional real do SiTef

3. Funcoes de fechamento / conciliacao diaria: **PARCIAL**
- Ja existe fechamento de lote no menu
- Provider do CliSiTef ainda responde com stub

## 4. Arquivos criticos para implementacao

### Backend / integracao
- [src/services/payment/CliSitefService.ts](C:/Projetos-Aquario/AquaTicket/src/services/payment/CliSitefService.ts)
- [src/services/payment/CliSitefTefProvider.ts](C:/Projetos-Aquario/AquaTicket/src/services/payment/CliSitefTefProvider.ts)
- [src/services/payment/PaymentService.ts](C:/Projetos-Aquario/AquaTicket/src/services/payment/PaymentService.ts)
- [src/services/payment/PaymentOrchestrator.ts](C:/Projetos-Aquario/AquaTicket/src/services/payment/PaymentOrchestrator.ts)
- [src/server.ts](C:/Projetos-Aquario/AquaTicket/src/server.ts)

### Frontend / PDV
- [pdv-frontend/src/components/PaymentTefModal.tsx](C:/Projetos-Aquario/AquaTicket/pdv-frontend/src/components/PaymentTefModal.tsx)
- [pdv-frontend/src/pages/AdminTef.tsx](C:/Projetos-Aquario/AquaTicket/pdv-frontend/src/pages/AdminTef.tsx)
- [pdv-frontend/src/pages/configuracoes/Pagamentos.tsx](C:/Projetos-Aquario/AquaTicket/pdv-frontend/src/pages/configuracoes/Pagamentos.tsx)
- [pdv-frontend/src/App.tsx](C:/Projetos-Aquario/AquaTicket/pdv-frontend/src/App.tsx)

## 5. Ordem recomendada de implementacao

### Etapa 1. Fechar o loop interativo do CliSiTef

Objetivo:
- suportar totalmente o `ContinuaFuncaoSiTefInterativo`
- transformar o servico atual em integracao homologavel

Tarefas:
- implementar tratamento real de:
  - `OBTEM_CAMPO`
  - `EXIBE_MENU`
  - `CONFIRMA_DADOS`
- estruturar uma interface de resposta para o loop:
  - operador digitou
  - operador confirmou
  - operador cancelou
- devolver ao chamador eventos ricos:
  - texto
  - tipo de tela
  - solicitacao de menu
  - campo requerido
  - progresso

Arquivos:
- `src/services/payment/CliSitefService.ts`

### Etapa 2. Exibir mensagens reais da DLL no PDV

Objetivo:
- garantir que o operador veja no PDV exatamente o que o SiTef esta pedindo

Tarefas:
- criar canal de estado/eventos da transacao TEF
- fazer o `PaymentTefModal` renderizar mensagens reais do loop
- refletir cancelamento do operador e estados intermediarios

Arquivos:
- `src/server.ts`
- `pdv-frontend/src/components/PaymentTefModal.tsx`
- `pdv-frontend/src/App.tsx`

### Etapa 3. Persistencia homologavel

Objetivo:
- gravar os dados obrigatorios da transacao conforme exigido na homologacao

Campos a persistir:
- `nsuSitef`
- `nsuHost`
- `authorizationCode`
- `transactionDateTime`
- `receiptStore`
- `receiptCustomer`
- `paymentTransactionId`

Tarefas:
- enriquecer `TransacaoTefResult`
- ajustar `CliSitefTefProvider`
- persistir dados no `PaymentOrchestrator`
- replicar referencias no `fiscalData` da transacao do pedido

Arquivos:
- `src/services/payment/CliSitefService.ts`
- `src/services/payment/CliSitefTefProvider.ts`
- `src/services/payment/PaymentOrchestrator.ts`
- `src/services/payment/PaymentService.ts`
- `src/server.ts`

### Etapa 4. Cancelamento, desfazimento e timeout

Objetivo:
- cobrir o que mais reprova em homologacao

Tarefas:
- implementar cancelamento administrativo real do SiTef
- implementar desfazimento automatico em timeout
- diferenciar claramente:
  - operador cancelou
  - timeout de host
  - erro tecnico
- registrar historico detalhado

Arquivos:
- `src/services/payment/CliSitefService.ts`
- `src/services/payment/CliSitefTefProvider.ts`
- `src/server.ts`
- `pdv-frontend/src/components/PaymentTefModal.tsx`

### Etapa 5. Pendencia pos-queda

Objetivo:
- ao reabrir o sistema, detectar e regularizar transacao TEF inconclusa

Tarefas:
- persistir transacao em estado de trabalho antes da confirmacao final
- ao subir backend, localizar pendencias TEF
- consultar provider/host
- decidir entre:
  - confirmar
  - desfazer
  - exigir intervencao admin
- expor isso em tela administrativa

Arquivos:
- `src/services/payment/PaymentOrchestrator.ts`
- `src/services/payment/PaymentService.ts`
- `src/server.ts`
- `pdv-frontend/src/pages/AdminTef.tsx`

### Etapa 6. Menu administrativo homologavel

Objetivo:
- colocar no sistema o que a equipe de homologacao espera operar

Tarefas:
- criar configuracao segura para:
  - IP do SiTef
  - porta/logica do terminal
  - codigo da loja
  - codigo do terminal
  - parametros adicionais
- adicionar:
  - teste de comunicacao SiTef
  - status da DLL
  - status do pinpad
  - consulta de pendencias
  - fechamento real de lote
  - reimpressao
  - cancelamento admin

Arquivos:
- `pdv-frontend/src/pages/configuracoes/Pagamentos.tsx`
- `pdv-frontend/src/pages/AdminTef.tsx`
- `src/server.ts`

### Etapa 7. Voucher e NFC

Objetivo:
- fechar cobertura de meios exigidos

Tarefas:
- mapear funcao SiTef para voucher
- validar fluxo contactless real pelo SiTef/PinPad homologado
- registrar bandeira/forma quando disponivel

Arquivos:
- `src/services/payment/CliSitefService.ts`
- `src/services/payment/CliSitefTefProvider.ts`
- `pdv-frontend/src/components/PaymentTefModal.tsx`

## 6. Ordem de execucao recomendada

Para evitar retrabalho, executar nesta ordem:

1. `CliSitefService` completo  
2. `PaymentTefModal` consumindo mensagens reais  
3. Persistencia obrigatoria de NSUs e comprovantes  
4. Cancelamento admin + desfazimento + timeout  
5. Pendencias pos-queda  
6. Menu administrativo real  
7. Voucher e NFC  
8. Rodada formal de homologacao presencial

## 7. Criticos que mais reprovariam hoje

Se fossemos homologar hoje, os principais riscos de reprova seriam:

1. `OBTEM_CAMPO` nao implementado
2. mensagens do PDV diferentes da DLL
3. cancelamento administrativo nao real
4. fechamento de lote com stub
5. ausencia de tratamento real de pendencia
6. ausencia de desfazimento automatico por timeout
7. falta de configuracao operacional do SiTef pelo sistema

## 8. Recomendacao objetiva

Nao entrar em homologacao com a Software Express neste estado.

Primeiro concluir:
- Etapa 1
- Etapa 2
- Etapa 3
- Etapa 4
- Etapa 5

Com isso, o sistema deixa de estar "integrado" e passa a estar "homologavel".

## 9. Proximo passo sugerido

Iniciar a implementacao pela **Etapa 1: fechar o loop interativo do CliSiTef**, porque ela destrava:
- mensagens reais no PDV;
- coleta dinamica;
- confirmacao/cancelamento corretos;
- parte importante da homologacao operacional.
