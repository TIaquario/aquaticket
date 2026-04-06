# Smart POS PagBank no AquaTicket

## Objetivo
Avaliar a adoção de uma arquitetura em que o AquaTicket continua controlando o pedido e a venda, enquanto o terminal Smart POS PagBank executa a transação de pagamento e devolve o resultado ao sistema.

## Premissa
Este documento parte da hipótese de que o PagBank disponibiliza, para o ambiente contratado, um modo de integração local em rede com o Smart POS e PlugPagService, em que o AquaTicket envia a cobrança ao terminal e recebe o resultado da transação.

Se o PagBank não confirmar esse modo oficialmente para o contrato e equipamento em uso, este desenho não deve ser implementado.

## Visão de arquitetura

### Componentes
1. `PDV Frontend`
- monta a venda
- inicia o pagamento
- acompanha o status da transação
- conclui a experiência do operador e da tela do comprador

2. `AquaTicket Backend`
- cria a transação local
- envia a cobrança ao Smart POS
- controla timeout, logs e auditoria
- persiste o resultado
- decide se conclui ou cancela a venda

3. `Smart POS PagBank`
- exibe o valor
- coleta cartão, aproximação, senha
- processa a transação
- devolve resultado aprovado, negado, cancelado ou com erro

## Regra de ouro
O frontend do PDV não deve falar diretamente com a maquininha.

O fluxo correto é:
- `Frontend -> Backend AquaTicket -> Smart POS`

Isso evita:
- exposição do IP e detalhes do terminal no browser
- perda de trilha de auditoria
- inconsistência de estado
- dificuldades de reprocessamento

## Fluxo principal de venda
1. Operador fecha a venda no PDV.
2. O frontend chama o backend para iniciar o pagamento Smart POS.
3. O backend cria uma transação local com status `PENDING`.
4. O backend envia a cobrança para o Smart POS.
5. O frontend entra em estado:
   - `Enviando ao terminal`
   - `Aguardando cliente no terminal`
6. O Smart POS processa a venda.
7. O backend recebe o retorno e atualiza a transação.
8. Se aprovado:
   - conclui o pedido
   - registra dados fiscais/financeiros
   - imprime ingressos/comprovantes
   - atualiza a tela do comprador
9. Se negado/cancelado/timeout:
   - marca a transação corretamente
   - devolve o motivo ao PDV
   - mantém a venda em estado consistente

## Fluxos que precisam existir

### 1. Venda
- crédito
- débito
- parcelado, se suportado
- voucher, se suportado
- aproximação/NFC, se suportado

### 2. Cancelamento
- cancelamento administrativo
- cancelamento no mesmo dia
- validação por NSU/autorização/valor, conforme regra do PagBank

### 3. Reimpressão
- reimpressão da última via
- ou reimpressão por identificador de transação

### 4. Consulta
- status da transação
- última transação
- pendência pós-timeout
- eventual reconciliação

## Dados obrigatórios para persistir
Para cada transação aprovada, o AquaTicket deve gravar:
- `transactionId`
- `orderId`
- `terminalIp`
- `provider`
- `paymentMethod`
- `amount`
- `status`
- `authorizationCode`
- `nsu`
- `nsuHost`
- `brand`
- `acquirer`
- `receiptStore`
- `receiptCustomer`
- `createdAt`
- `approvedAt`
- `cancelledAt`
- `metadata`

## Estados recomendados no AquaTicket
- `PENDING`
- `SENT_TO_TERMINAL`
- `AWAITING_CUSTOMER`
- `PROCESSING`
- `APPROVED`
- `DECLINED`
- `CANCELED`
- `TIMEOUT`
- `ERROR`
- `MANUAL_REVIEW_REQUIRED`

## Comportamento do PDV

### Durante a transação
- bloquear outras ações do caixa
- destacar:
  - valor
  - forma de pagamento
  - status do terminal
- permitir cancelamento do operador se o provedor suportar

### Após aprovação
- ir direto para:
  - impressão
  - tela do comprador correta
- nunca retornar para a espera antes do backend concluir o fluxo

## Comportamento da tela do comprador
- se o pagamento estiver em andamento:
  - mostrar `Pagamento em andamento`
  - orientar o cliente a concluir no terminal
- se aprovado:
  - ir para `Compra concluída`
- se recusado:
  - mostrar mensagem clara e voltar ao fluxo correto

## Riscos principais
1. Timeout sem retorno final ao sistema
2. Aprovação no terminal sem confirmação no backend
3. Cancelamento sem trilha de auditoria
4. Diferença entre o comprovante do terminal e o que o sistema armazenou
5. Dependência de IP fixo/reserva DHCP

## Mitigações
1. Persistir transação antes de enviar ao terminal
2. Implementar consulta/recovery pós-timeout
3. Ter tela administrativa para pendências
4. Armazenar vias loja/cliente
5. Logar IP do terminal e horário de cada operação

## Requisitos mínimos para seguir com Smart POS
1. Documentação oficial do modo de integração
2. Confirmação formal de homologação desse modelo
3. Payloads oficiais de venda/cancelamento/reimpressão/consulta
4. Tratamento oficial de timeout e reversão
5. Regras de rede e pareamento

## Recomendação para o AquaTicket
Se o PagBank confirmar oficialmente essa integração local:
- faz sentido criar um provider novo:
  - `SmartPosPagBankProvider`

Se o PagBank não confirmar:
- seguir com a trilha de homologação SiTef

## Modo all-in-one (SDK PlugPag no próprio Android)

Quando o PDV roda **dentro** da Moderninha Smart (navegador/WebView no aparelho), a “maquininha” deixa de ser um periférico Bluetooth de um PC: o **SDK PlugPag Android** executa no mesmo dispositivo. A regra de ouro permanece no sentido de **negócio e auditoria**: o **AquaTicket backend** continua dono do pedido, da transação e da persistência; o app nativo é um **cliente confiável** que só executa hardware + informa o resultado.

Implementação no repositório:

- `TEF_MODE=real` e `TEF_PROVIDER=plugpag_android`
- `POST /payment/tef/device-result` — o app nativo envia o resultado após o `doPayment()` (ou API equivalente) do PlugPag
- `GET /pdv/status` expõe `tefDisableClisitefSessionUi` para o PDV web não usar sessão interativa CliSiTef nesse modo

Guia detalhado (contrato HTTP, fluxo WebView + bridge, passos para criar o projeto Android e referência aos demos em `_vendor/plugpag`):

- [PLUGPAG-ANDROID-SMART-POS.md](./PLUGPAG-ANDROID-SMART-POS.md)

## Próximas entregas técnicas sugeridas
1. Confirmar o modelo com o PagBank
2. Receber documentação oficial
3. Criar adapter de integração
4. Implementar rotas backend
5. Integrar ao fluxo de pagamento do PDV
6. Persistir comprovantes e NSUs
7. Implementar cancelamento, reimpressão e recovery
