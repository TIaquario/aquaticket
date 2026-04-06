# PlugPag Windows Bridge

Ponte local minima para integrar o AquaTicket com a trilha `PlugPag Windows`.

## Objetivo

Isolar a integracao do terminal PagBank em um processo local separado do backend principal.

Isso permite:

- manter o `AquaTicket` limpo
- plugar o SDK oficial depois
- testar fluxo operacional antes da integracao real

## Estado atual

Esta bridge esta em **modo mock** por padrao.

Ela ja esta preparada em duas camadas:

- `MockPlugPagProvider`
- `PythonSdkPlugPagProvider`

Isso deixa o servidor HTTP separado do adaptador real do SDK.

Ela oferece:

- `GET /health`
- `GET /config`
- `POST /config`
- `POST /pairing/activate`
- `POST /sdk/diagnostics`
- `POST /payment/initiate`
- `POST /payment/cancel`
- `POST /payment/reprint`
- `GET /transactions`
- `GET /transactions/:id`
- `GET /logs`
- `DELETE /logs`

## Execucao

Na raiz do projeto:

```powershell
npx tsx plugpag-windows-bridge/src/server.ts
```

Ou entrando na pasta:

```powershell
cd plugpag-windows-bridge
npx tsx src/server.ts
```

## Porta padrao

- `127.0.0.1:3051`

## Persistencia

Arquivos salvos em:

- `runtime/plugpag-windows-bridge/config.json`
- `runtime/plugpag-windows-bridge/transactions.json`
- `runtime/plugpag-windows-bridge/logs.json`

## Estrutura interna

- `src/server.ts`
- `src/types.ts`
- `src/providers/mockProvider.ts`
- `src/providers/pythonSdkProvider.ts`
- `python_adapter/plugpag_sdk_adapter.py`

## Diagnostico do SDK

Antes da primeira venda real, execute:

- `POST /sdk/diagnostics`

Esse endpoint valida:

- Python configurado
- arquitetura 32 bits
- pasta das DLLs
- presenca dos arquivos da DLL
- tentativa de carga e inicializacao da biblioteca

## Proximo passo

Substituir o modo `mock` pelo fluxo real do SDK PlugPag Windows:

1. configurar Python 32 bits e Bluetooth no caixa
2. validar `POST /sdk/diagnostics`
3. testar credito/debito reais pela bridge
