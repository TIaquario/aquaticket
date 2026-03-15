# CONTRIBUTING

## Fonte de verdade da documentacao
Antes de contribuir, leia:
1. `GUIA-ATUALIZADO-PROJETO.md`
2. `INTEGRACAO-CATRACA.md` (quando mexer em portaria/hardware)

## Fluxo basico
1. Crie branch a partir de `main`.
2. Faça mudancas pequenas e focadas.
3. Rode validacoes locais:
   - `npm run typecheck`
   - frontends: `npm run build` quando houver mudanca relevante
4. Atualize documentacao quando alterar comportamento, endpoint ou variavel de ambiente.
5. Abra PR com:
   - problema
   - solucao
   - impacto
   - como testar

## Convencao de branch
- `feature/<nome>`
- `fix/<nome>`
- `docs/<nome>`
- `refactor/<nome>`

## Convencao de commit
Use mensagens objetivas no imperativo, por exemplo:
- `docs: atualiza guia de catraca`
- `fix: corrige validacao de check-in`

## Regra para documentacao
- Nao criar novo guia paralelo para o mesmo tema.
- Atualize o arquivo oficial correspondente.
- Se houver doc antiga divergente, mova para `docs/legado/`.
