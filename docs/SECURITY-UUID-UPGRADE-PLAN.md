# Plano Seguro de Upgrade - `uuid` (mercadopago/exceljs)

## Situação atual
- `npm audit` no backend ainda aponta vulnerabilidade moderada de `uuid` em cadeia transitiva:
  - `exceljs@4.4.0` -> `uuid@8.3.2`
  - `mercadopago@2.12.0` -> `uuid@9.0.1`
- O fix automático pede `--force` com downgrade/major break, o que não é seguro para TEF/pagamentos sem homologação completa.

## Estratégia segura (sem `--force`)
1. Congelar baseline estável:
- `npm run typecheck` deve passar.
- `npm --prefix pdv-frontend run lint` sem erros.
- `npm --prefix pdv-frontend run test` passando.

2. Trilha de atualização controlada:
- Criar branch dedicada de segurança.
- Testar primeiro atualização de `mercadopago` (se houver versão compatível com correção transitiva sem quebrar API usada).
- Testar atualização de `exceljs` para versão com cadeia corrigida de `uuid` (se publicada).
- Reexecutar `npm audit` após cada alteração isolada.

3. Gate de regressão funcional de pagamento:
- Validar cenários de pagamento: aprovado, negado, timeout, cancelamento administrativo, split, retentativa pós-restart.
- Validar rota de webhook PIX e idempotência.
- Validar emissão de comprovantes/relatórios XLSX.

4. Gate de homologação TEF antes de produção:
- CliSiTef + PlugPag Bridge + Smart POS Android.
- Queda e retomada durante transação.
- Recuperação de pendências em reinício.

## Critério de conclusão
- `npm audit --audit-level=moderate` sem findings.
- Fluxos TEF/PIX homologados ponta-a-ponta.
- Rollback testado.

## Mitigação temporária enquanto aguardamos cadeia sem CVE
- Manter hardening de origem/CORS/Socket.IO.
- Restringir acesso de rede ao backend por IP/VPN/WAF.
- Monitorar tentativas anômalas e aplicar rotação de segredos.
