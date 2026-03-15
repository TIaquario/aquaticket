# AquaTicket

Documentacao oficial do projeto foi consolidada para evitar conflito entre arquivos antigos.

## Leitura recomendada
0. `DOCUMENTACAO-OFICIAL.md` - lista oficial e regra de governanca da documentacao.
1. `GUIA-ATUALIZADO-PROJETO.md` - setup, arquitetura, operacao e principais endpoints.
2. `INTEGRACAO-CATRACA.md` - detalhes de hardware/protocolo da catraca.
3. `CONTRIBUTING.md` - fluxo de contribuicao.

## Status da limpeza
- Arquivos de documentacao historicos/desatualizados foram movidos para `docs/legado/`.
- Para evitar divergencia, use apenas os documentos listados acima como referencia operacional.

## Inicio rapido
```bash
npm install
cd pdv-frontend && npm install && cd ..
cd site-publico && npm install && cd ..
# configurar .env conforme GUIA-ATUALIZADO-PROJETO.md
npm run dev
npm run dev-worker
npm run dev-worker-db
```
