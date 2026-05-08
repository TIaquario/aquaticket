# AquaTicket - Implementacao Completa em Novo Servidor (Windows)

## 1. Objetivo
Este documento descreve a implantacao completa do AquaTicket em um novo servidor, com foco em:
- estabilidade 24/7
- seguranca operacional
- confiabilidade para TEF e PIX real
- plano de validacao go/no-go

---

## 2. Escopo da arquitetura

Componentes principais:
- Backend Node/Fastify (porta `3000`)
- PostgreSQL
- Redis
- PDV Frontend (Vite Preview/HTTPS, porta `5173`)
- Site Publico (Vite Preview, porta `5174`)
- Integracoes:
  - TEF (CliSiTef / SmartTEF / PlugPag conforme configuracao)
  - PIX Bradesco (mock ou real)

---

## 3. Pre-requisitos do servidor

## 3.1 Sistema
- Windows Server 2019/2022 (recomendado)
- Conta de servico dedicada (nao usar Administrator para runtime)
- Relogio sincronizado (NTP) obrigatorio para TLS e tokens OAuth

## 3.2 Software
- Node.js LTS (recomendado `20.x`)
- npm (vem com Node)
- Git
- PostgreSQL `14+`
- Redis `6+`
- PM2 (`npm i -g pm2`)
- NSSM (opcional para registrar servicos Windows)

Opcional para certificados:
- OpenSSL (somente se precisar converter/diagnosticar PFX externamente)

---

## 4. Pastas recomendadas

Exemplo:
- Codigo: `C:\Apps\AquaTicket`
- Logs: `C:\Apps\AquaTicket\logs`
- Uploads/certificados PIX: `C:\Apps\AquaTicket\uploads\pix-certificates`
- Backups: `D:\Backups\AquaTicket`

---

## 5. Clone e instalacao

```powershell
cd C:\Apps
git clone https://github.com/erickjsl/aquaticket.git AquaTicket
cd AquaTicket
npm install
npm --prefix pdv-frontend install
npm --prefix site-publico install
```

---

## 6. Banco de dados e Redis

## 6.1 PostgreSQL
1. Criar banco e usuario dedicados.
2. Configurar `DATABASE_URL` no `.env`.
3. Aplicar schema:

```powershell
npx prisma migrate deploy
```

4. (Opcional) seed:
```powershell
npm run db:seed
```

## 6.2 Redis
- Subir Redis local ou dedicado.
- Configurar `REDIS_HOST` e `REDIS_PORT` no `.env`.

Teste rapido:
```powershell
redis-cli -h 127.0.0.1 -p 6379 ping
```

---

## 7. Arquivo de ambiente (.env)

Criar `C:\Apps\AquaTicket\.env` com base abaixo (ajustar valores reais):

```env
# Runtime
HOST=0.0.0.0
PORT=3000
NODE_ENV=production

# Seguranca
JWT_SECRET=trocar_por_segredo_forte
ACCESS_CONTROL_SECRET=trocar_por_segredo_forte_2

# Banco e fila
DATABASE_URL=postgresql://usuario:senha@127.0.0.1:5432/aquaticket
REDIS_HOST=127.0.0.1
REDIS_PORT=6379

# URL base (webhooks externos)
BASE_URL=https://SEU_DOMINIO_OU_IP:3000

# PIX - defaults (valor final pode ser sobrescrito pelas Configuracoes Operacionais no ADM)
PIX_MODE=mock
PIX_PROVIDER=mock
PIX_TXID_PREFIX=prd
PIX_WEBHOOK_SECRET=trocar_por_secret_webhook

BRADESCO_PIX_BASE_URL=
BRADESCO_PIX_OAUTH_URL=
BRADESCO_PIX_CLIENT_ID=
BRADESCO_PIX_CLIENT_SECRET=
BRADESCO_PIX_KEY=
BRADESCO_PIX_SCOPE=cob.write cob.read
BRADESCO_PIX_PFX_PATH=
BRADESCO_PIX_PFX_PASSPHRASE=
BRADESCO_PIX_CERT_PATH=
BRADESCO_PIX_KEY_PATH=
BRADESCO_PIX_TIMEOUT_MS=15000

# TEF
TEF_MODE=real
TEF_PROVIDER=clisitef
CLISITEF_MODE=real
```

Observacoes:
- Segredos nunca versionar em Git.
- Em multi-ambiente, usar `PIX_TXID_PREFIX` diferente (`hom` vs `prd`).

---

## 8. Build e verificacoes iniciais

```powershell
npm run typecheck
npm --prefix pdv-frontend run build
npm --prefix site-publico run build
npx prisma validate
npx prisma migrate status
```

Tudo deve passar antes de subir em producao.

---

## 9. Subida em modo servico (24/7)

## 9.1 PM2 (recomendado)

```powershell
cd C:\Apps\AquaTicket
pm2 start "npm run start" --name aquaticket-backend
pm2 start "npm --prefix pdv-frontend run start:https:stable" --name aquaticket-pdv
pm2 start "npm --prefix site-publico run start:stable" --name aquaticket-site
pm2 save
pm2 startup
```

## 9.2 Politica de restart e logs
- Ativar restart automatico no PM2.
- Rotacionar logs (PM2 logrotate ou task externa).
- Monitorar consumo de memoria/CPU.

---

## 10. Firewall e rede

Abrir somente portas necessarias:
- `3000` (backend/API)
- `5173` (PDV web)
- `5174` (site publico web)
- `6379` (Redis) idealmente privado
- `5432` (PostgreSQL) idealmente privado

Restringir por origem/IP quando possivel.

---

## 11. Configuracao no ADM apos deploy

## 11.1 Pagamentos > PIX (API)
1. Definir `Modo PIX` e `Provedor`.
2. Preencher credenciais Bradesco.
3. Subir certificado por:
   - `Selecionar PFX/P12`, ou
   - `Selecionar CRT/PEM` + `Selecionar KEY/PEM`
4. Clicar:
   - `Inspecionar certificado PIX`
   - `Salvar configuracao PIX`
   - `Testar configuracao PIX`
5. Reiniciar backend.

## 11.2 Pagamentos > SiTef/CliSiTef
- IP SiTef
- Codigo da loja
- Terminal
- Caminho DLL
- Testar comunicacao

## 11.3 SmartTEF / PlugPag (se aplicavel)
- Preencher endpoint/token
- Rodar testes na aba correspondente

---

## 12. Troubleshooting PIX (mais comum)

## 12.1 `Unsupported PKCS12 PFX data`
- PFX incompativel com runtime OpenSSL/Node.
- Tentar novo PFX exportado com chave privada.
- Alternativa: usar `CRT + KEY`.

## 12.2 `ENOENT ... .pfx`
- Caminho do arquivo inexistente no servidor.
- Corrigir `PFX Path` para caminho real do host backend.

## 12.3 `Campos obrigatorios ausentes`
- Preencher Base URL e OAuth URL.

## 12.4 PIX auto-aprova em segundos
- Sistema ainda em `mock`.
- Confirmar:
  - `PIX_MODE=real`
  - `PIX_PROVIDER=bradesco`
  - backend reiniciado
  - logs mostrando `PIX REAL - Bradesco habilitado`

---

## 13. Operacao 24/7 e confiabilidade

Recomendacoes minimas:
- Healthcheck de:
  - API (rota viva)
  - PostgreSQL
  - Redis
  - provider PIX/TEF (quando possivel)
- Backup diario:
  - dump PostgreSQL
  - arquivos de configuracao/certificados
- Teste de restore mensal
- Auditoria de logs e trilha administrativa

---

## 14. Roteiro de homologacao final (go/no-go)

Executar e registrar evidencias:
1. PIX aprovado real
2. PIX expirado
3. PIX webhook duplicado (idempotencia)
4. Estorno PIX parcial
5. Estorno PIX total
6. TEF aprovado
7. TEF negado
8. TEF timeout
9. Queda/reinicio durante venda pendente
10. Reimpressao comprovantes
11. Fechamento de lote (se provider suportar)

Critério de GO:
- 100% dos cenarios criticos aprovados
- sem autoaprovacao indevida
- sem divergencia de valor em estorno
- logs e monitoramento ativos

---

## 15. Checklist de entrada em producao

- [ ] Node/PM2 instalados
- [ ] PostgreSQL e Redis operacionais
- [ ] Migracoes aplicadas
- [ ] Build backend/frontend OK
- [ ] Servicos 24/7 ativos (PM2/NSSM)
- [ ] Firewall revisado
- [ ] PIX real validado (inspecao + teste)
- [ ] TEF homologado
- [ ] Backup/restore testados
- [ ] Runbook de incidente definido

---

## 16. Runbook rapido de incidente

1. Verificar status PM2:
```powershell
pm2 status
pm2 logs aquaticket-backend --lines 200
```

2. Validar API:
```powershell
curl http://127.0.0.1:3000/system/health/routes
```

3. Validar Redis/Postgres conectividade.

4. PIX com erro:
- abrir `Configuracoes > Pagamentos > PIX`
- rodar `Inspecionar certificado PIX`
- corrigir certificado/senha/caminhos

5. Reiniciar backend apos alteracoes de provider:
```powershell
pm2 restart aquaticket-backend
```

---

## 17. Observacoes finais
- Este projeto usa configuracoes operacionais persistidas no banco, que podem sobrescrever variaveis de ambiente em runtime para PIX/TEF.
- Sempre que alterar provider/credenciais, aplicar `Salvar`, `Testar` e reiniciar backend.
- Nunca compartilhar certificados e segredos fora do cofre interno da operacao.

