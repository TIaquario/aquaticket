# Homologacao PIX Bradesco (Sandbox -> PDV AquaTicket)

Este roteiro segue o fluxo oficial de sandbox e depois valida ponta a ponta no PDV.

## 1. Objetivo

- Conectar com API de Sandbox.
- Validar token OAuth.
- Validar mTLS com certificado.
- Criar cobranca PIX.
- Exibir QR no PDV.
- Confirmar pagamento via webhook.

## 2. Geracao do certificado autoassinado (Sandbox)

### Windows

1. Baixe e instale o Git Bash.
2. Crie uma pasta para os certificados (exemplo: `C:\certs\bradesco-sandbox`).
3. Clique com botao direito na pasta e abra `Git Bash Here`.
4. Rode o comando abaixo ajustando os dados.

### Linux

1. Abra o terminal.
2. Crie/entre na pasta dos certificados.
3. Rode o comando abaixo ajustando os dados.

### Comando

```bash
openssl req -new -x509 -sha256 -newkey rsa:2048 -nodes \
  -keyout parceiro.homologacao.key.pem \
  -days 365 \
  -out parceiro.homologacao.cert.pem \
  -subj "/CN=RAZAOSOCIAL:CNPJ/C=BR/ST=SP/O=RAZAOSOCIAL"
```

## Ajustes obrigatorios no comando

- Em `-keyout parceiro.homologacao.key.pem`: troque pelo nome do certificado privado.
- Em `-out parceiro.homologacao.cert.pem`: troque pelo nome do certificado publico.
- Em `CN=RAZAOSOCIAL:CNPJ`: informe razao social e CNPJ.
- Em `O=RAZAOSOCIAL`: informe a razao social.

Nota importante: no `-subj`, o campo correto e `O=` (letra O), nao `0=` (zero).

## 3. Criacao da credencial no portal

1. Anexe o certificado.
2. Clique em `Criar`.
3. Aguarde habilitacao (normalmente ate 10 minutos).
4. Acesse o menu lateral e copie `Client ID` e `Client Secret`.

Regras:
- O `Client Secret` fica visivel por 3 dias.
- Se perder, gere nova credencial.
- Pode usar a mesma credencial para varios recursos (`User Existente`) ou gerar credencial separada (`Solicitar Credencial`).

## 4. Configuracao no Postman (Sandbox)

1. No portal, abra `Documentacao`.
2. Copie a collection do produto (`copy`).
3. No Postman, clique em `Import` e cole a collection.
4. Use a pasta de Sandbox.
5. Na pasta `Token`, preencha `Client ID` e `Client Secret`.
6. Copie o host da URL da API (sem protocolo/caminho).
7. No Postman: engrenagem `Settings` > `Certificates` > `Add Certificate`.
8. Cole o host e anexe:
   - certificado publico (`.cert.pem` ou `.crt`)
   - chave privada (`.key.pem` ou `.key`)
9. Gere token e valide que retorna `access_token`.

Host recomendado para mTLS no Postman:
- `api.bradesco.com.br`

## 5. Configuracao no AquaTicket (.env)

```env
PIX_MODE=real
PIX_PROVIDER=bradesco

BRADESCO_PIX_BASE_URL=https://SEU_HOST_SANDBOX
BRADESCO_PIX_OAUTH_URL=https://auth.api.bradesco.com.br
BRADESCO_PIX_OAUTH_PATH=/oauth/token
BRADESCO_PIX_CLIENT_ID=SEU_CLIENT_ID
BRADESCO_PIX_CLIENT_SECRET=SEU_CLIENT_SECRET
BRADESCO_PIX_KEY=SUA_CHAVE_PIX
BRADESCO_PIX_SCOPE=pix.read pix.write
BRADESCO_PIX_QUERY_CHARGE_PATH=/v2/cob
BRADESCO_PIX_QRCODE_PATH=/v2/loc/{id}/qrcode

BRADESCO_PIX_CERT_PATH=C:\certs\bradesco-sandbox\parceiro.homologacao.cert.pem
BRADESCO_PIX_KEY_PATH=C:\certs\bradesco-sandbox\parceiro.homologacao.key.pem
```

Se usar PFX:

```env
BRADESCO_PIX_PFX_PATH=C:\certs\bradesco-sandbox\certificado.pfx
BRADESCO_PIX_PFX_PASSPHRASE=SENHA_DO_PFX
```

## 6. Smoke test tecnico

```powershell
npx tsc --noEmit
npm start
```

Esperado no log:
- `PIX_MODE configurado: "real" | PIX_PROVIDER: "bradesco"`
- `PIX REAL - Bradesco habilitado`

## 7. Teste funcional no PDV

1. Abra o caixa.
2. No PDV Bilheteria, crie uma venda com `PIX`.
3. Valide:
   - QR exibido.
   - transacao criada com `pix_<txid>`.
4. Pague no app bancario de teste (sandbox).
5. Valide aprovacao no PDV e criacao do pedido.

## 8. Teste de webhook (manual)

```powershell
$body = @{
  txid = "SEU_TXID_AQUI"
  status = "PAID"
  eventId = "teste-manual-001"
} | ConvertTo-Json

Invoke-RestMethod `
  -Method Post `
  -Uri "http://localhost:3000/payment/pix/webhook" `
  -ContentType "application/json" `
  -Body $body
```

Esperado:
- HTTP 200
- `success: true`
- transacao muda para `APPROVED`

## 9. Checklist de aceite

- Token sandbox gerado com sucesso.
- mTLS funcionando (sem erro de certificado).
- Cobranca criada no sandbox.
- QR exibido no PDV.
- Webhook confirma pagamento.
- Pedido finaliza apenas com pagamento aprovado.

## 11. Dados oficiais de Sandbox (2026)

- OAuth (token): `https://auth.api.bradesco.com.br`
- API PIX (negocio): `https://qrpix-h.bradesco.com.br`
- O sufixo `-h` indica homologacao.
- Ativacao de credencial apos upload de certificado: cerca de 10 minutos.
- Sandbox aceita certificado autoassinado.
- Producao exige e-CNPJ A1 de autoridade certificadora.

## 10. Troubleshooting rapido

- `401/403`: revisar `client_id`, `client_secret`, `scope`.
- Erro TLS: revisar host configurado, certificado e chave.
- QR vazio: revisar payload de cobranca e endpoint de qrcode.
- Sem confirmacao: validar webhook com `txid` e status `PAID/APPROVED`.
