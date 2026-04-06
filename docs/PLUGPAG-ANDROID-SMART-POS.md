# PlugPag Android (Smart POS) + AquaTicket

Guia para operar o PDV web **dentro** da Moderninha Smart (ou equivalente) com o backend AquaTicket no modo `TEF_PROVIDER=plugpag_android`, e para **criar o aplicativo Android** (nativo ou WebView).

## 1. O que já existe no servidor

Configure o backend:

- `TEF_MODE=real`
- `TEF_PROVIDER=plugpag_android`

Opcional (camada extra na rota de retorno do terminal):

- `PLUGPAG_ANDROID_DEVICE_SECRET` — se definido, toda chamada a `POST /payment/tef/device-result` deve enviar o header `x-plugpag-android-secret` com o mesmo valor.

O PDV web (`PaymentTefModal`) consulta `GET /pdv/status`: quando o servidor está em `plugpag_android`, o campo `tefDisableClisitefSessionUi` fica `true` e o modal **não** usa rotas de sessão interativa CliSiTef (polling `/payment/clisitef/*`), apenas `POST /payment/initiate` e `GET /payment/status/:id`.

## 2. Contrato HTTP (resumo)

Todas as rotas abaixo usam `Authorization: Bearer <JWT do caixa>` (mesmo fluxo do PDV atual), exceto se vocês criarem no futuro um token específico de terminal.

| Etapa | Método | Rota | Observação |
|--------|--------|------|------------|
| Login | `POST` | `/login` | Obtém JWT |
| Pedido | `POST` | `/orders` | Monta venda antes do pagamento |
| Iniciar TEF | `POST` | `/payment/initiate` | Body: `orderId`, `amount` (reais), `method`: `CREDITO` ou `DEBITO` |
| Polling | `GET` | `/payment/status/:transactionId` | Até `APPROVED`, `DECLINED`, `CANCELED`, `ERROR`, `TIMEOUT` |
| Retorno do SDK | `POST` | `/payment/tef/device-result` | Chamado pelo **app nativo** após `doPayment()` (ou equivalente) |
| Cancelar | `POST` | `/payment/cancel` | Mesmas regras de permissão/senha gerencial do PDV |

### Corpo de `POST /payment/tef/device-result`

Campos obrigatórios:

- `transactionId` — o mesmo retornado por `/payment/initiate`
- `orderId` — deve coincidir com o pedido registrado na transação
- `status` — um de: `APPROVED`, `DECLINED`, `CANCELED`, `ERROR`, `TIMEOUT`

Campos opcionais (alinhados ao que o AquaTicket persiste): `message`, `providerTransactionId`, `authorizationCode`, `receipt`, `receiptStore`, `receiptCustomer`, `nsuSitef`, `nsuHost`, `transactionDateTime`, `metadata` (objeto).

Respostas típicas: `200` sucesso; `401` secret inválido; `409` transação/estado inválido; `503` servidor não está em `plugpag_android`.

## 3. Fluxo recomendado (WebView + nativo)

```mermaid
sequenceDiagram
  participant Web as WebView PDV
  participant API as AquaTicket API
  participant Nat as App Android PlugPag

  Web->>API: POST /login
  Web->>API: POST /orders
  Web->>API: POST /payment/initiate
  API-->>Web: transactionId, PROCESSING
  Web->>Nat: Bridge JS p.ex. startPayment(txId, orderId, amount, method)
  Nat->>Nat: SDK PlugPag doPayment
  Nat->>API: POST /payment/tef/device-result
  API-->>Nat: 200
  loop polling existente
    Web->>API: GET /payment/status/:transactionId
    API-->>Web: APPROVED + comprovante
  end
```

1. O **WebView** carrega o PDV (build estático ou URL), com `VITE_API_URL` apontando para o host acessível pela máquina (Wi‑Fi/4G).
2. Ao fechar em cartão, o fluxo atual chama `/payment/initiate` e começa o polling de status.
3. O **JavaScript** chama a bridge nativa com `transactionId`, `orderId`, valor e método.
4. O **Kotlin** executa o pagamento via SDK PlugPag na própria Smart.
5. Ao terminar, o nativo chama `POST /payment/tef/device-result` com o resultado mapeado dos callbacks do SDK.
6. O polling do WebView recebe `APPROVED` (ou erro) e o PDV segue como hoje (fechar venda, impressão lógica no servidor; na Smart a impressão física do ingresso pode ser feita no nativo).

## 4. Como criar o app Android

### 4.1 Pré-requisitos

- [Android Studio](https://developer.android.com/studio) recente (preferência por projeto com **Kotlin** e **JDK 17**, alinhado ao demo PlugPag 4.x em `_vendor`).
- Conta/contrato PagBank com **documentação e artefato Maven** da versão PlugPag homologada para o **modelo exato** do terminal (Smart 2 pode exigir versão 4.x ou superior; confirme com o suporte PagBank, não assuma só por este repositório).
- URL do backend AquaTicket acessível pelo dispositivo (HTTPS em produção).

### 4.2 Referência no repositório (demos oficiais vendores)

Use como base de projeto e dependências:

- PlugPag **4.x** (Gradle moderno, Kotlin): `_vendor/plugpag/4.x/demo/`
- PlugPag **3.x** (demo mais antigo): `_vendor/plugpag/3.x/demos/android/simple-demo/`

Abra o `build.gradle` do demo 4.x e copie a coordenada Maven do `plugpag` e versões de `compileSdk` / `minSdk` sugeridas. Ajuste `applicationId` e `namespace` para o pacote da sua empresa.

### 4.3 Criar projeto do zero (resumo)

1. **File → New → New Project → Empty Activity**, linguagem **Kotlin**.
2. Defina **minimum SDK** compatível com o SDK PlugPag que o PagBank indicar (o demo 4.x usa `minSdk 21`; terminais novos podem exigir mais).
3. No `build.gradle` do módulo `app`, adicione a dependência publicada pelo PagBank, por exemplo (ilustrativo — **use a versão do seu contrato**):

   ```gradle
   dependencies {
       implementation 'br.com.uol.pagseguro:plugpag:4.12.0-beta'
   }
   ```

4. No `settings.gradle`, confirme `mavenCentral()` / repositórios que o manual PlugPag exigir.
5. Sincronize o Gradle e compile o demo oficial primeiro; depois migre o código de pagamento para o seu pacote.

### 4.4 WebView do PDV

- Use `WebView` com `javaScriptEnabled = true` e, se precisar de arquivos locais, `WebViewAssetLoader` ou sirva o build do PDV por HTTPS.
- Para o JS chamar o Android:

  ```kotlin
  class PaymentBridge(private val activity: Activity) {
      @JavascriptInterface
      fun onPaymentRequested(json: String) {
          activity.runOnUiThread {
              // parse json: transactionId, orderId, amount, method, accessToken
              // disparar corrotina / ViewModel com chamada PlugPag + HTTP device-result
          }
      }
  }
  ```

  Registro: `webView.addJavascriptInterface(PaymentBridge(this), "AquaTicketNative")`.

- No React/PDV, expor algo como `window.AquaTicketNative?.onPaymentRequested(JSON.stringify({...}))` **somente** quando `typeof window.AquaTicketNative !== 'undefined'`, para não quebrar o PDV no browser desktop.

**Segurança:** evite passar senha em claro pela bridge; o JWT já obtido no login pode ser armazenado no nativo (EncryptedSharedPreferences) e reutilizado na chamada `device-result`, em vez de confiar só em string vinda do JS.

### 4.5 Chamada HTTP a partir do Kotlin

Use **OkHttp** ou **Retrofit** em uma corrotina (`lifecycleScope` / `ViewModel`):

- `POST {API_BASE_URL}/payment/tef/device-result`
- Headers: `Authorization: Bearer …`, `Content-Type: application/json`, e se configurado `x-plugpag-android-secret`.

Trate timeout e fila offline: se a rede falhar após o SDK aprovar, o app deve **reenviar** o `device-result` ou acionar procedimento manual — o AquaTicket só marca aprovado quando receber essa chamada (no modo atual).

### 4.6 Impressão do ingresso na Smart

O backend pode continuar gerando o layout/PDF lógico da venda; na máquina física, use as APIs de **impressão do PlugPag** (ou impressão térmica suportada pelo SDK) para o ticket com QR Code. Isso é independente do `device-result` e deve seguir o manual da versão PlugPag que vocês adotarem.

### 4.7 Publicação

- Assine o APK/AAB com keystore da empresa.
- Distribuição interna (Firebase App Distribution, APK direto) ou loja, conforme política do PagBank para apps de integração em terminal dedicado.

## 5. Limitações atuais do backend (modo `plugpag_android`)

- O estado da transação no provider **PlugPag Android** fica em **memória** no processo Node; reinício do servidor antes do `device-result` pode exigir tratamento operacional ou evolução futura com reidratação.
- Parcelamento, PIX via mesmo fluxo e estorno profundo dependem de alinhar com o SDK e de novas rotas se necessário.

## 6. Leitura relacionada

- `docs/SMARTPOS-PAGBANK-ARQUITETURA.md` — visão geral Smart POS e nota sobre modo all-in-one.
- `_vendor/plugpag/README.md` — índice das versões PlugPag e links de comunidade PagBank.
