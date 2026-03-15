# Checklist de Homologacao - Vendas PDV

Data: ____/____/______  
Operador: ____________________  
Supervisor: ____________________

## 1. Pre-requisitos
- [ ] Backend online (`http://localhost:3000`)
- [ ] PDV frontend online (`https://<ip>:5173`)
- [ ] Impressora termica conectada e com papel
- [ ] Pinpad conectado e reconhecido
- [ ] Caixa aberto no dia
- [ ] Usuario com perfil correto (caixa/admin)

## 2. Venda simples
- [ ] Dinheiro: finaliza venda e imprime ingresso + comprovante
- [ ] PIX (mock/real): finaliza venda e imprime comprovante
- [ ] Cartao credito: finaliza venda e imprime TEF
- [ ] Cartao debito: finaliza venda e imprime TEF

## 3. Pagamento dividido
- [ ] PIX + credito: finaliza corretamente sem duplicar cobranca
- [ ] Credito + debito: finaliza corretamente com ambas transacoes
- [ ] Credito + dinheiro: imprime comprovante eletronico e comprovante dinheiro
- [ ] Erro no 2o meio: sistema permite retomar sem recobrar o 1o meio

## 4. Cancelamento e seguranca
- [ ] Cancelamento exige senha admin/supervisor
- [ ] Senha incorreta nao cancela venda
- [ ] Cancelamento de venda com TEF exige cancelamento TEF
- [ ] Gera comprovante de cancelamento

## 5. Impressao
- [ ] Ingressos saem separados (guilhotina corta por ingresso)
- [ ] Ordem correta: ingressos primeiro, comprovantes depois
- [ ] Reimpressao de ultima venda funciona
- [ ] Botoes separados de comprovante PIX e TEF funcionam

## 6. Site publico
- [ ] Compra concluida mostra imagem correta do ingresso comprado
- [ ] Pagina de sucesso exibe QR codes corretos
- [ ] Impressao de ingressos da compra funciona

## 7. Portaria / Catraca
- [ ] QR valido libera entrada
- [ ] QR ja usado retorna negado
- [ ] Mensagem de "ingresso totalmente utilizado" registrada
- [ ] Leitura aparece no monitoramento em tempo real

## 8. Fechamento
- [ ] Total de vendas confere com formas de pagamento
- [ ] Fluxo de caixa atualizado
- [ ] Logs sem erros criticos no periodo

## 9. Evidencias (obrigatorio)
- [ ] 1 print de cada cenario critico
- [ ] 1 comprovante fisico/foto de cada meio de pagamento
- [ ] 1 evidencia de cancelamento com senha
- [ ] 1 evidencia de leitura na catraca

## Resultado final
- [ ] Aprovado para producao
- [ ] Reprovado (descrever pendencias)

Pendencias:
____________________________________________________
____________________________________________________
