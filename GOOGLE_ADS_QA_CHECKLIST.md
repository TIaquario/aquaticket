# Checklist QA - Google Ads (Site Publico)

## 1) Configuracao no painel
- Abrir `PDV > Configuracoes > Geral > Site Publico`.
- Em `Google Ads (Conversoes)`:
  - Marcar `Habilitar rastreamento`.
  - Informar `Google Ads ID (AW-...)`.
  - Informar `Label conversao de compra`.
  - (Opcional) Informar `Label conversao begin_checkout`.
  - (Opcional) Marcar `Modo debug`.
- Clicar `Salvar tema do site`.

## 2) Validacao tecnica no navegador
- Abrir o site publico em aba anonima.
- DevTools > Network:
  - Confirmar request para `https://www.googletagmanager.com/gtag/js?id=AW-...`.
- DevTools > Console (se debug ativo):
  - Confirmar logs `[GoogleAds] init`.
  - Confirmar logs de `begin_checkout` e `purchase_conversion`.

## 3) Fluxo funcional minimo
- Entrar no checkout com carrinho valido.
- Verificar disparo de `begin_checkout`.
- Concluir compra na pagina de sucesso.
- Verificar disparo de `conversion` de compra.

## 4) Conferencia no Google Ads
- Abrir `Ferramentas > Conversoes`.
- Validar se a acao comecou a receber eventos.
- Considerar atraso de processamento da plataforma (pode nao ser imediato).

## 5) Criterio de aceite
- Tag `AW-...` carregada sem erro.
- `begin_checkout` disparando no inicio do checkout.
- `conversion` disparando em compra concluida.
- Conversoes visiveis no Google Ads apos janela de processamento.

## 6) Troubleshooting rapido
- Se nao carregar tag:
  - Confirmar `AW-...` no painel.
  - Confirmar `Habilitar rastreamento` ativo.
- Se nao disparar conversao:
  - Revisar label no painel (sem `AW-.../`, apenas sufixo).
  - Ativar `Modo debug` e validar logs.
- Se disparar no browser e nao aparecer no Ads:
  - Aguardar janela de processamento.
  - Confirmar conta/propriedade correta no Google Ads.
