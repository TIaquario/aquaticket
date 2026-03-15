# ATA DE HOMOLOGACAO FINAL - AQUATICKET

Data: ____/____/______  
Hora inicio: ________  
Hora fim: ________  
Loja/Unidade: ______________________________

## 1. Responsaveis
- Responsavel tecnico: ______________________________________
- Operador PDV: ____________________________________________
- Supervisor/Admin: _________________________________________
- Responsavel cliente (aprovacao): ___________________________

## 2. Ambiente validado
- Backend: [ ] OK  [ ] N/A
- PDV frontend: [ ] OK  [ ] N/A
- Site publico: [ ] OK  [ ] N/A
- Portaria/catraca: [ ] OK  [ ] N/A
- Pinpad: [ ] OK  [ ] N/A
- Impressora termica/guilhotina: [ ] OK  [ ] N/A
- Segunda tela comprador (quando aplicavel): [ ] OK  [ ] N/A

## 3. Execucao dos testes

### 3.1 Venda simples (PDV)
- [ ] Dinheiro: venda concluida e impressao correta
- [ ] Cartao credito: venda concluida e comprovante TEF
- [ ] Cartao debito: venda concluida e comprovante TEF
- [ ] PIX: venda concluida e comprovante correto

### 3.2 Pagamento dividido
- [ ] PIX + Credito sem cobranca duplicada
- [ ] Credito + Debito com 2 transacoes corretas
- [ ] Credito + Dinheiro com comprovacao adequada
- [ ] Erro no 2o meio permite retomar sem recobrar 1o meio

### 3.3 Cancelamento e seguranca
- [ ] Cancelamento bloqueado com senha incorreta
- [ ] Cancelamento permitido com senha admin/supervisor valida
- [ ] Cancelamento financeiro/estorno consistente por meio
- [ ] Comprovante de cancelamento emitido

### 3.4 Impressao
- [ ] Ingressos separados por corte (guilhotina)
- [ ] Ordem correta: ingressos antes dos comprovantes
- [ ] Reimpressao da ultima venda funcionando
- [ ] Comprovantes PIX e TEF separados e funcionais

### 3.5 Site publico
- [ ] Compra concluida com dados corretos do ingresso comprado
- [ ] Tela de sucesso com QR correto
- [ ] Impressao de ingressos funcionando

### 3.6 Portaria/catraca
- [ ] QR valido libera acesso
- [ ] QR ja utilizado retorna negado
- [ ] Mensagem de ingresso totalmente utilizado registrada
- [ ] Monitoramento em tempo real recebendo eventos

## 4. Resultado da homologacao
- [ ] APROVADO PARA PRODUCAO
- [ ] REPROVADO (com pendencias)

## 5. Pendencias (se houver)
1. __________________________________________________________
2. __________________________________________________________
3. __________________________________________________________

## 6. Evidencias anexadas
- [ ] Prints dos testes criticos
- [ ] Comprovantes (pix/tef/dinheiro/cancelamento)
- [ ] Evidencia de leitura da catraca
- [ ] Evidencia da compra no site publico

## 7. Assinaturas

Responsavel tecnico: ______________________________________  
Assinatura: ___________________________  Data: ____/____/______

Responsavel cliente/aprovador: _____________________________  
Assinatura: ___________________________  Data: ____/____/______

Supervisor operacao: ______________________________________  
Assinatura: ___________________________  Data: ____/____/______
