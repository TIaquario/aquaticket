# PlugPag Windows Bridge - Uso Inicial

## O que foi criado

Uma bridge local em:

- `plugpag-windows-bridge/`

Ela foi desenhada para ser o ponto de contato entre:

- `AquaTicket`
- `SDK PlugPag Windows`

## Arquitetura

1. `PDV Frontend`
- dispara pagamento no AquaTicket

2. `AquaTicket Backend`
- chama a bridge local

3. `PlugPag Windows Bridge`
- chama o SDK oficial
- retorna resultado

## Fluxo atual

Hoje a bridge roda em `modo mock`.

Quando você chama:

- `POST /payment/initiate`

ela:

1. registra a transação localmente
2. cria estado `PENDING`
3. aprova automaticamente após alguns segundos
4. gera:
   - `NSU`
   - `authorizationCode`
   - `receiptStore`
   - `receiptCustomer`

## Exemplo rápido

```powershell
Invoke-RestMethod `
  -Uri "http://127.0.0.1:3051/payment/initiate" `
  -Method POST `
  -ContentType "application/json" `
  -Body '{"orderId":"pedido-001","amount":1500,"method":"CREDITO","installments":1}'
```

Consultar depois:

```powershell
Invoke-RestMethod -Uri "http://127.0.0.1:3051/transactions"
```

## Quando o SDK chegar

Substituir no arquivo:

- `plugpag-windows-bridge/src/server.ts`

principalmente a implementação de:

- `POST /payment/initiate`
- `POST /payment/cancel`
- `POST /payment/reprint`
- `POST /pairing/activate`

## Observação

Essa bridge foi criada para:

- preparar a arquitetura certa
- reduzir risco
- permitir teste incremental

Ela ainda **não** é a integração oficial com o terminal. Essa parte entra na próxima etapa, quando o SDK/demo oficial estiver disponível.

## Ativando no AquaTicket

Para usar esta bridge como provider TEF do AquaTicket:

```powershell
$env:TEF_MODE='real'
$env:TEF_PROVIDER='plugpag'
```

Opcionalmente:

```powershell
$env:PLUGPAG_BRIDGE_BASE_URL='http://127.0.0.1:3051'
$env:PLUGPAG_BRIDGE_TIMEOUT_MS='15000'
```

Também é possível salvar a URL e o timeout da bridge em `Configurações Operacionais`, quando a interface administrativa dessa trilha estiver conectada.
