# Smart TEF - Plano de Integração no AquaTicket

## Objetivo
Preparar o AquaTicket para integrar com a solução Smart TEF baseada em Smart POS, API e direcionamento de transações para terminais específicos.

## Contexto
Pelo material analisado em `Smart TEF - Conceitos.pdf`, o modelo esperado é:
- integração por API
- autenticação por token
- app Smart TEF instalado no POS
- criação de cards de transação, impressão e estorno
- direcionamento por terminal, usuário ou grupo de POS
- portal com log operacional e ações manuais

Esse desenho é diferente de:
- SiTef com DLL no PC
- pinpad serial/USB
- browser chamando diretamente biblioteca nativa

## Leitura arquitetural para o AquaTicket
O AquaTicket deve continuar como o sistema dono da venda.

Fluxo recomendado:
1. O PDV fecha a venda e escolhe a forma de pagamento.
2. O backend cria uma transação local `PENDING`.
3. O backend chama a API Smart TEF.
4. O Smart POS executa o pagamento.
5. O backend recebe ou consulta o resultado.
6. O AquaTicket conclui:
   - pedido
   - impressão
   - tela do comprador
   - trilha fiscal/financeira

## Componentes

### 1. Frontend PDV
Responsabilidades:
- iniciar pagamento
- mostrar estado operacional
- bloquear ações paralelas
- exibir erros claros

### 2. Backend AquaTicket
Responsabilidades:
- iniciar transação Smart TEF
- persistir status
- consultar ou reconciliar pendências
- cancelar/estornar
- reimprimir comprovantes

### 3. Smart POS / Plataforma Smart TEF
Responsabilidades:
- interagir com o cliente
- processar pagamento
- imprimir slip bancário nativo
- devolver dados da transação

## Dados mínimos que o AquaTicket deve persistir
- `transactionId`
- `orderId`
- `provider`
- `providerTransactionId`
- `authorizationCode`
- `nsu`
- `nsuHost`
- `brand`
- `acquirer`
- `paymentMethod`
- `amount`
- `status`
- `receiptStore`
- `receiptCustomer`
- `terminalId`
- `terminalSerial`
- `terminalLabel`
- `createdAt`
- `approvedAt`
- `canceledAt`
- `metadata`

## Fluxos mínimos da integração

### Venda
- crédito
- débito
- PIX, se suportado pelo provider
- parcelado, se suportado

### Estorno / cancelamento
- cancelamento da venda
- estorno administrativo
- validação de identificadores do provider

### Impressão
- via da loja
- via do cliente
- card de impressão adicional, se o provider suportar

### Consulta
- status de transação
- pendências
- reprocessamento pós-timeout

## Provider no AquaTicket
Novo provider:
- `SmartTefProvider`

Responsabilidades do provider:
- encapsular chamadas à API Smart TEF
- traduzir payloads do provider para o contrato interno do AquaTicket
- manter consistência de estados
- devolver comprovantes e identificadores

## Endpoints internos sugeridos
- `POST /payment/smarttef/initiate`
- `GET /payment/smarttef/status/:transactionId`
- `POST /payment/smarttef/cancel`
- `POST /payment/smarttef/reprint`
- `GET /payment/smarttef/pending`

## Configuração administrativa necessária
Em `Configurações > Pagamentos`, o sistema deve suportar:
- token da API
- URL base da API
- timeout
- modo síncrono/assíncrono, se aplicável
- estratégia de direcionamento:
  - por POS
  - por usuário
  - broadcast
- identificação padrão do terminal

## Perguntas técnicas que ainda precisam de resposta
1. Existe retorno síncrono ou consulta posterior?
2. Como a aprovação é reconciliada após timeout?
3. Como o cancelamento é identificado?
4. Como a reimpressão é feita?
5. O payload de impressão é texto, imagem base64 ou ambos?
6. Existe callback, webhook ou polling?
7. Há campos obrigatórios para NFC-e integrada?

## Estratégia recomendada
1. Não remover a trilha SiTef ainda.
2. Preparar o provider Smart TEF em paralelo.
3. Só ativar em produção após:
   - documentação oficial
   - payloads confirmados
   - teste de venda
   - teste de estorno
   - teste de reimpressão
   - teste de pendência pós-timeout

## Status atual
- Documento técnico criado
- Esqueleto de provider a ser adicionado ao backend
- Ativação real pendente de documentação da API Smart TEF
