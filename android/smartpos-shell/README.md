# AquaTicket Smart POS Shell (Android)

App Android mínimo (Kotlin) para rodar o **PDV web** em um WebView e fazer a ponte com o hardware da Smart POS (ex.: pagamento via PlugPag + impressão).

Este projeto é um **esqueleto seguro**:
- não depende do backend para compilar
- não altera o `pdv-frontend` nem o backend
- inclui apenas um exemplo de POST para `POST /payment/tef/device-result`

## Como usar

1. Abra a pasta `android/smartpos-shell/` no Android Studio.
2. Ajuste em `MainActivity.kt`:
   - `API_BASE_URL` (ex.: `https://seu-servidor:3000`)
   - `PDV_URL` (URL do PDV web, ou a mesma origem do backend conforme seu deployment)
3. Gere/obtenha um token JWT do caixa (fluxo `/login`) e injete no app de forma segura.
   - Este esqueleto mantém um campo simples `cashierJwt` (placeholder) para você integrar com o login do PDV ou com armazenamento seguro.
4. Depois que o SDK PlugPag retornar o resultado da transação, chame `submitDeviceResult(...)`.

## PlugPag SDK

O SDK PlugPag deve ser adicionado conforme o manual PagBank para o seu modelo Smart POS e contrato.

Referências no repositório:
- `_vendor/plugpag/4.x/demo/` (Kotlin/Gradle atual)

## Rotas do AquaTicket envolvidas

Veja `docs/PLUGPAG-ANDROID-SMART-POS.md`.

