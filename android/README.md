# App Android (Smart POS)

O AquaTicket não versiona o APK completo nesta pasta. O fluxo **PlugPag Android** está documentado em:

**[docs/PLUGPAG-ANDROID-SMART-POS.md](../docs/PLUGPAG-ANDROID-SMART-POS.md)**

## Por onde começar

1. Leia o guia acima (variáveis de ambiente do servidor, rotas `/payment/tef/device-result` e `/pdv/status`).
2. No Android Studio, abra o **demo oficial** já presente no repositório como referência de dependências e chamadas ao SDK:
   - `_vendor/plugpag/4.x/demo/` (Gradle atual, Kotlin)
   - ou `_vendor/plugpag/3.x/demos/android/simple-demo/` (projeto legado)
3. Crie um novo módulo aplicativo com o `applicationId` da sua operação, copiando a versão Maven do PlugPag indicada pelo **PagBank** para o seu terminal.
4. Integre **WebView** + `@JavascriptInterface` conforme a seção 4 do guia, ou mantenha UI 100% nativa chamando as mesmas rotas REST do backend.

Quando tiver um projeto estável, você pode movê-lo para esta pasta `android/` ou mantê-lo em repositório separado; o backend AquaTicket não depende da localização do código Android.
