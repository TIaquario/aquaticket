# Homologação Física TEF e Meios de Pagamento (Go/No-Go)

Data base: 2026-05-04  
Projeto: AquaTicket  
Objetivo: validar operação real com confiabilidade para 24/7

## Instruções rápidas
1. Execute os cenários na ordem.
2. Preencha `Resultado` com `GO` ou `NO-GO`.
3. Em `Evidência`, registre IDs de pedido, transactionId, NSU, prints, logs e horário.
4. Qualquer `NO-GO` bloqueia produção até correção e reteste do cenário.

## Matriz de execução
| # | Cenário | Procedimento | Critério de GO | Resultado | Evidência | Responsável | Data/Hora |
|---|---|---|---|---|---|---|---|
| 1 | Aprovada simples (débito) | Realizar venda única no débito. | Pedido `PAID`, ingresso emitido, comprovante impresso, dados TEF visíveis (NSU/autorização). |  |  |  |  |
| 2 | Aprovada simples (crédito) | Repetir venda única no crédito. | Mesmo comportamento do cenário 1. |  |  |  |  |
| 3 | Negada | Forçar transação negada no TEF. | Sem emissão de ingresso, sem pedido pago, mensagem clara de erro. |  |  |  |  |
| 4 | Timeout antes da aprovação | Simular perda/timeout durante autorização. | Sem pedido fantasma, retry seguro, sem duplicidade. |  |  |  |  |
| 5 | Queda após aprovação | Aprovar no TEF e reiniciar app/serviço antes da conclusão total. | Recuperação consistente via orquestração, sem perda/duplicidade. |  |  |  |  |
| 6 | Split 2 meios | Venda com 2 partes (ex.: crédito + dinheiro). | Soma das partes = total, comprovantes e histórico coerentes. |  |  |  |  |
| 7 | Estorno parcial | Estornar apenas parte dos ingressos. | Valor residual correto; ingressos inválidos não aparecem em telas do comprador. |  |  |  |  |
| 8 | Estorno total após parcial | Fazer novo estorno para zerar pedido. | Histórico de cancelamento coerente; valor final zerado. |  |  |  |  |
| 9 | Bloqueio por ingresso usado | Dar check-in e tentar estornar. | Bloqueio obrigatório com mensagem; sem alteração financeira indevida. |  |  |  |  |
| 10 | Reimpressão de comprovante | Reimprimir TEF/recibo de venda anterior. | Reimpressão contém método, transactionId, NSU e autorização. |  |  |  |  |
| 11 | Fechamento/lote TEF | Executar fechamento administrativo disponível no provider. | Operação concluída sem erro e rastreável no ADM/log. |  |  |  |  |
| 12 | Resistência 24/7 (4h+) | Operar continuamente com vendas, cancelamentos e 1 restart controlado. | Sem travamento, sem inconsistência de estado, sem divergência financeira. |  |  |  |  |
| 13 | Conciliação final | Conferir TEF x pedidos x estornos x caixa. | Diferença financeira = `R$ 0,00` (ou justificativa formal aprovada). |  |  |  |  |

## Decisão final
- Quantidade de cenários `GO`: ______ / 13  
- Quantidade de cenários `NO-GO`: ______ / 13  
- Decisão: `GO PRODUÇÃO` / `NO-GO PRODUÇÃO`  
- Observações finais:

---

### Assinatura técnica
- Responsável homologação: ___________________________
- Responsável operação/financeiro: ____________________
- Data: ____/____/________

