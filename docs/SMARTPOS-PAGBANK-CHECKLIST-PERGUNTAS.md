# Checklist de Perguntas para o PagBank

## Objetivo
Confirmar oficialmente se o Smart POS com PlugPagService pode ser usado pelo AquaTicket como terminal de pagamento integrado ao PDV web/desktop.

## Perguntas de validação comercial/técnica

1. O terminal Smart POS contratado suporta integração local em rede com um sistema externo?

2. Existe documentação oficial desse modo de integração?
- manual técnico
- exemplos de request/response
- regras de homologação

3. O modelo é homologável para automação comercial?

4. Esse fluxo é suportado oficialmente pelo equipamento que vamos usar?
- modelo exato da maquininha
- versão do app/firmware

## Perguntas sobre comunicação

5. Qual é o endpoint oficial de comunicação?
- IP
- porta
- path
- método HTTP

6. Existe autenticação ou pareamento obrigatório?

7. O sistema do caixa precisa estar na mesma rede local?

8. O terminal precisa de IP fixo ou reserva DHCP?

9. Um terminal pode atender mais de um caixa?

10. Um caixa pode alternar entre mais de um terminal?

## Perguntas sobre payload de venda

11. Qual é o payload oficial para:
- crédito
- débito
- voucher
- aproximação/NFC
- parcelado emissor
- parcelado loja

12. Quais campos são obrigatórios?

13. O valor é enviado em centavos?

14. Existe campo de referência do pedido do sistema?

15. Existe campo de timeout do input do cliente?

## Perguntas sobre resposta

16. O terminal devolve:
- status
- código de autorização
- NSU
- NSU Host
- bandeira
- adquirente
- data/hora
- via do cliente
- via da loja

17. O retorno é síncrono ou precisamos fazer polling?

18. Existe callback, webhook ou consulta posterior?

## Perguntas sobre cancelamento

19. Existe endpoint oficial para cancelamento da venda?

20. O cancelamento exige:
- NSU
- valor
- autorização
- senha
- operador supervisor

21. Existe limite de tempo para cancelamento?

22. Existe cancelamento parcial?

## Perguntas sobre reimpressão

23. Existe endpoint de reimpressão?

24. A reimpressão funciona:
- pela última transação
- por NSU
- por identificador do terminal

25. O retorno traz o texto completo do comprovante?

## Perguntas sobre pendência e timeout

26. Se o PDV cair após enviar a cobrança, como consultar o estado real da transação?

27. Existe consulta de última transação?

28. Existe consulta de transações pendentes?

29. Existe reversão/desfazimento automático por timeout?

30. Qual é a regra oficial para o sistema não aprovar uma venda em duplicidade?

## Perguntas sobre homologação

31. Existe checklist oficial de homologação desse modo?

32. Há ambiente de homologação separado?

33. Existe contato técnico para suporte durante a integração?

34. Existe app ou componente que precisa estar instalado no terminal?

35. Web/desktop externo é oficialmente suportado nesse fluxo?

## Resposta mínima esperada para seguir
Só vale seguir com a arquitetura Smart POS no AquaTicket se o PagBank confirmar:
- integração local oficial
- payload oficial
- retorno oficial
- cancelamento
- reimpressão
- consulta de pendência
- homologação formal desse modelo
