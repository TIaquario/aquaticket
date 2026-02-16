# 🤝 Guia de Contribuição - AquaTicket

Obrigado por considerar contribuir com o AquaTicket! Este documento fornece diretrizes para contribuir com o projeto.

## 📋 Índice

1. [Código de Conduta](#código-de-conduta)
2. [Como Posso Contribuir?](#como-posso-contribuir)
3. [Processo de Desenvolvimento](#processo-de-desenvolvimento)
4. [Padrões de Código](#padrões-de-código)
5. [Commits](#commits)
6. [Pull Requests](#pull-requests)
7. [Reportar Bugs](#reportar-bugs)
8. [Sugerir Melhorias](#sugerir-melhorias)

---

## Código de Conduta

### Nosso Compromisso

Estamos comprometidos em tornar a participação neste projeto uma experiência livre de assédio para todos, independentemente de idade, tamanho corporal, deficiência, etnia, identidade e expressão de gênero, nível de experiência, nacionalidade, aparência pessoal, raça, religião ou identidade e orientação sexual.

### Nossos Padrões

**Comportamentos que contribuem para um ambiente positivo:**
- Usar linguagem acolhedora e inclusiva
- Respeitar pontos de vista e experiências diferentes
- Aceitar críticas construtivas graciosamente
- Focar no que é melhor para a comunidade
- Mostrar empatia com outros membros da comunidade

**Comportamentos inaceitáveis:**
- Uso de linguagem ou imagens sexualizadas
- Comentários insultuosos/depreciativos e ataques pessoais ou políticos
- Assédio público ou privado
- Publicar informações privadas de outros sem permissão
- Outras condutas consideradas inapropriadas em um ambiente profissional

---

## Como Posso Contribuir?

### 🐛 Reportar Bugs

Encontrou um bug? Siga estes passos:

1. **Verifique se já foi reportado** nas [Issues](https://github.com/erickjsl/aquaticket/issues)
2. **Crie uma nova issue** com:
   - Título claro e descritivo
   - Descrição detalhada do problema
   - Passos para reproduzir
   - Comportamento esperado vs atual
   - Screenshots (se aplicável)
   - Ambiente (OS, Node version, etc)

**Template de Issue para Bug:**
```markdown
## Descrição
[Descrição clara e concisa do bug]

## Passos para Reproduzir
1. Ir para '...'
2. Clicar em '...'
3. Rolar até '...'
4. Ver erro

## Comportamento Esperado
[O que deveria acontecer]

## Comportamento Atual
[O que está acontecendo]

## Screenshots
[Se aplicável]

## Ambiente
- OS: [e.g. Windows 11, Ubuntu 22.04]
- Node: [e.g. 18.16.0]
- Browser: [e.g. Chrome 120]
- Version: [e.g. 1.0.0]

## Logs
```
[Cole aqui os logs relevantes]
```
```

### ✨ Sugerir Melhorias

Tem uma ideia para melhorar o sistema?

1. **Verifique se já foi sugerido**
2. **Crie uma issue** com label `enhancement`
3. **Descreva**:
   - Problema que resolve
   - Solução proposta
   - Alternativas consideradas
   - Contexto adicional

**Template de Issue para Feature:**
```markdown
## Problema
[Descreva o problema que esta feature resolve]

## Solução Proposta
[Descreva como você imagina que isso funcione]

## Alternativas
[Outras abordagens que você considerou]

## Contexto Adicional
[Screenshots, mockups, etc]

## Impacto
- [ ] Backend
- [ ] Frontend PDV
- [ ] Frontend Site Público
- [ ] Banco de Dados
- [ ] Documentação
```

### 📝 Melhorar Documentação

A documentação nunca é demais!

- Corrigir erros de digitação
- Melhorar explicações
- Adicionar exemplos
- Traduzir para outros idiomas
- Criar tutoriais

### 🧪 Testar

- Testar funcionalidades existentes
- Reportar bugs encontrados
- Validar correções de bugs
- Testar em diferentes ambientes

---

## Processo de Desenvolvimento

### 1. Fork do Repositório

```bash
# Clicar em "Fork" no GitHub
# Depois clonar seu fork
git clone https://github.com/SEU-USUARIO/aquaticket.git
cd aquaticket
```

### 2. Configurar Upstream

```bash
git remote add upstream https://github.com/erickjsl/aquaticket.git
git fetch upstream
```

### 3. Criar Branch

```bash
# Sempre criar branch a partir da main atualizada
git checkout main
git pull upstream main
git checkout -b feature/nome-da-feature
# ou
git checkout -b fix/nome-do-bug
```

**Convenção de nomes de branch:**
- `feature/nome` - Nova funcionalidade
- `fix/nome` - Correção de bug
- `docs/nome` - Documentação
- `refactor/nome` - Refatoração
- `test/nome` - Testes
- `chore/nome` - Tarefas de manutenção

### 4. Fazer Mudanças

```bash
# Fazer suas alterações
# Testar localmente

# Adicionar arquivos
git add .

# Commitar (ver seção Commits)
git commit -m "tipo: descrição"
```

### 5. Push e Pull Request

```bash
# Push para seu fork
git push origin feature/nome-da-feature

# Abrir Pull Request no GitHub
```

---

## Padrões de Código

### TypeScript

**Configuração:**
```json
{
  "compilerOptions": {
    "strict": true,
    "noImplicitAny": true,
    "strictNullChecks": true
  }
}
```

**Boas Práticas:**
```typescript
// ✅ BOM
interface User {
  id: string;
  name: string;
  email: string;
}

async function getUser(id: string): Promise<User> {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) throw new Error('Usuário não encontrado');
  return user;
}

// ❌ RUIM
function getUser(id: any): any {
  return prisma.user.findUnique({ where: { id } });
}
```

### Naming Conventions

**Variáveis e Funções:** camelCase
```typescript
const userName = 'João';
function getUserById(id: string) { }
```

**Classes e Interfaces:** PascalCase
```typescript
class UserService { }
interface UserData { }
```

**Constantes:** UPPER_SNAKE_CASE
```typescript
const MAX_RETRIES = 3;
const API_BASE_URL = 'http://api.example.com';
```

**Arquivos:**
- Componentes: `PascalCase.tsx` (ex: `HomePage.tsx`)
- Serviços: `PascalCase.ts` (ex: `AuthService.ts`)
- Utilitários: `camelCase.ts` (ex: `formatDate.ts`)

### Estrutura de Arquivos

```typescript
// Imports (grupos separados por linha em branco)
// 1. External libraries
import { FastifyRequest, FastifyReply } from 'fastify';
import bcrypt from 'bcrypt';

// 2. Internal modules
import { prisma } from '../lib/prisma';
import { authenticate } from '../middleware/auth';

// 3. Types
import type { User } from '@prisma/client';

// Interfaces e Types
interface LoginRequest {
  email: string;
  password: string;
}

// Classe ou Funções
export class AuthService {
  static async login(data: LoginRequest) {
    // Implementation
  }
}
```

### Comentários

**Quando comentar:**
- Lógica complexa que não é óbvia
- Workarounds temporários (com TODO)
- Decisões arquiteturais importantes

**Quando NÃO comentar:**
- Código auto-explicativo
- Duplicar o que o código já diz

```typescript
// ❌ RUIM - comentário óbvio
// Incrementar contador
counter++;

// ✅ BOM - explica o "porquê"
// Aguardar 3 segundos antes de retry para evitar rate limiting
await sleep(3000);

// ✅ BOM - TODO com contexto
// TODO: Refatorar para usar cache Redis quando implementado
const users = await prisma.user.findMany();
```

### Error Handling

```typescript
// ✅ BOM - erros específicos e tratados
try {
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) {
    throw new Error('Usuário não encontrado');
  }
  return user;
} catch (error) {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    // Tratar erro Prisma específico
  }
  throw error;
}

// ❌ RUIM - engole erros
try {
  doSomething();
} catch (error) {
  console.log(error);
}
```

### Async/Await

```typescript
// ✅ BOM
async function fetchUserData(userId: string) {
  const user = await getUser(userId);
  const orders = await getOrders(userId);
  return { user, orders };
}

// ❌ RUIM - mistura callback e async
async function fetchUserData(userId: string) {
  return getUser(userId).then(user => {
    return getOrders(userId).then(orders => {
      return { user, orders };
    });
  });
}
```

---

## Commits

### Conventional Commits

Seguimos a especificação [Conventional Commits](https://www.conventionalcommits.org/pt-br/).

**Formato:**
```
<tipo>[escopo opcional]: <descrição>

[corpo opcional]

[rodapé(s) opcional(is)]
```

**Tipos:**
- `feat`: Nova funcionalidade
- `fix`: Correção de bug
- `docs`: Documentação
- `style`: Formatação (não afeta código)
- `refactor`: Refatoração
- `test`: Testes
- `chore`: Tarefas de build, etc
- `perf`: Melhoria de performance
- `ci`: Integração contínua

**Exemplos:**

```bash
# Feature
git commit -m "feat(auth): adiciona recuperação de senha"

# Fix
git commit -m "fix(pdv): corrige cálculo de total no carrinho"

# Docs
git commit -m "docs: atualiza guia de instalação"

# Breaking change
git commit -m "feat(api)!: altera formato de resposta da API

BREAKING CHANGE: o campo 'user' foi renomeado para 'usuario'"
```

**Boas práticas:**
- Use o imperativo ("adiciona" não "adicionado")
- Primeira letra minúscula
- Sem ponto final
- Máximo 72 caracteres na descrição
- Corpo opcional para contexto adicional

---

## Pull Requests

### Antes de Abrir

- [ ] Código compila sem erros
- [ ] Testes passam (se houver)
- [ ] Lint está limpo (`npm run lint`)
- [ ] Código está formatado
- [ ] Documentação atualizada (se necessário)
- [ ] CHANGELOG.md atualizado (se feature/fix importante)

### Template de Pull Request

```markdown
## Descrição
[Descrição clara do que foi mudado e por quê]

## Tipo de Mudança
- [ ] Bug fix (mudança que corrige um issue)
- [ ] Nova feature (mudança que adiciona funcionalidade)
- [ ] Breaking change (fix ou feature que quebra compatibilidade)
- [ ] Documentação

## Como Foi Testado?
[Descreva os testes que você executou]

## Checklist
- [ ] Meu código segue o style guide do projeto
- [ ] Revisei meu próprio código
- [ ] Comentei partes complexas
- [ ] Atualizei a documentação
- [ ] Não introduzi novos warnings
- [ ] Adicionei testes (se aplicável)
- [ ] Todos os testes passam

## Screenshots (se aplicável)
[Cole screenshots aqui]

## Issues Relacionadas
Closes #123
Related to #456
```

### Revisão de Código

**Para Revisores:**
- Seja construtivo e educado
- Explique o "porquê" das sugestões
- Aprove quando estiver bom o suficiente
- Use labels apropriadas

**Para Autores:**
- Responda a todos os comentários
- Não leve críticas para o pessoal
- Faça mudanças solicitadas ou explique por que não
- Agradeça aos revisores

---

## Reportar Bugs

### Informações Necessárias

1. **Versão** do sistema
2. **Ambiente** (OS, Node, Browser)
3. **Passos para reproduzir**
4. **Comportamento esperado**
5. **Comportamento atual**
6. **Logs** relevantes
7. **Screenshots** (se aplicável)

### Labels de Issues

- `bug` - Algo não está funcionando
- `enhancement` - Nova feature ou request
- `documentation` - Melhorias na documentação
- `good first issue` - Bom para iniciantes
- `help wanted` - Precisa de ajuda da comunidade
- `question` - Dúvida ou discussão
- `wontfix` - Não será corrigido
- `duplicate` - Issue duplicada

---

## Sugerir Melhorias

### Antes de Sugerir

1. Verifique se já não existe
2. Considere se se alinha com os objetivos do projeto
3. Pense na implementação
4. Considere o impacto

### Formato da Sugestão

1. **Problema** que resolve
2. **Solução** proposta
3. **Alternativas** consideradas
4. **Impacto** (backend, frontend, etc)
5. **Prioridade** (baixa, média, alta)

---

## Ambiente de Desenvolvimento

### Setup Local

```bash
# Clonar
git clone https://github.com/erickjsl/aquaticket.git
cd aquaticket

# Instalar
npm install
cd pdv-frontend && npm install && cd ..
cd site-publico && npm install && cd ..

# Configurar
cp .env.example .env
# Editar .env

# Banco
node create-database.js
npx prisma db push
node create-admin.js

# Rodar
npm start           # Terminal 1
npm run dev-worker  # Terminal 2
cd pdv-frontend && npm run dev     # Terminal 3
cd site-publico && npm run dev     # Terminal 4
```

### Ferramentas Recomendadas

**Editor:**
- [VS Code](https://code.visualstudio.com/)

**Extensões VS Code:**
- Prisma
- ESLint
- Prettier
- GitLens
- Error Lens
- Thunder Client (API testing)

**Outras:**
- [Postman](https://www.postman.com/) ou [Insomnia](https://insomnia.rest/) - Testar API
- [DBeaver](https://dbeaver.io/) - Cliente PostgreSQL
- [RedisInsight](https://redis.com/redis-enterprise/redis-insight/) - Cliente Redis

---

## Recursos

- [Documentação Completa](DOCUMENTACAO.md)
- [Guia de Início Rápido](QUICKSTART.md)
- [Changelog](CHANGELOG.md)
- [Issues](https://github.com/erickjsl/aquaticket/issues)
- [Pull Requests](https://github.com/erickjsl/aquaticket/pulls)

---

## Contato

- **Email**: dev@aquariodeubatuba.com.br
- **Issues**: https://github.com/erickjsl/aquaticket/issues

---

**Obrigado por contribuir! 🙏**
