# 📋 Changelog - AquaTicket

Todas as mudanças notáveis neste projeto serão documentadas neste arquivo.

O formato é baseado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.0.0/),
e este projeto adere ao [Semantic Versioning](https://semver.org/lang/pt-BR/).

## [1.0.0] - 2026-02-16

### ✨ Adicionado

#### Backend
- Sistema completo de autenticação JWT para usuários internos (Admin/Caixa)
- Sistema de autenticação para clientes do e-commerce
- CRUD completo de ingressos com controle de estoque
- Sistema de vendas com múltiplos métodos de pagamento
  - Dinheiro
  - Cartão de Crédito (TEF)
  - Cartão de Débito (TEF)
  - PIX
- Integração com Gertec PPC 930 para pagamentos TEF
- Integração com CliSiTef
- Sistema PIX com Mercado Pago e Gerencianet/Efi
- Geração automática de QR Codes criptografados para ingressos
- API REST completa para E-commerce
- Sistema de API Keys para integrações externas
- Worker assíncrono para processamento fiscal (BullMQ)
- Emissão de NFC-e (produtos) e NFS-e (serviços)
- Assinatura digital de XML com certificado A1
- Sistema de contingência fiscal
- Controle de acesso com validação de QR Codes
- Cache Redis para performance
- Sistema de cortesias com rastreamento
- Fechamento de caixa
- Relatórios avançados com métricas
- Exportação de relatórios (PDF, Excel, CSV)
- Monitoramento de filas BullMQ
- Recuperação de senha para clientes
- Sistema de endereços para clientes
- Cupons de desconto
- Sistema de avaliações
- Lista de desejos
- Email de confirmação de compra
- Histórico completo de pedidos

#### Frontend PDV/Admin
- Interface moderna e responsiva
- Dashboard com métricas em tempo real
- Venda rápida de ingressos
- Seleção de método de pagamento
- Modal de pagamento PIX com QR Code
- Modal de pagamento TEF com feedback em tempo real
- Impressão térmica de ingressos
- Histórico de vendas
- Reimprimir ingressos
- Cancelar vendas (com validação)
- Fechamento de caixa completo
- Gestão de ingressos (criar, editar, excluir)
- Gestão de usuários
- Gestão de API Keys
- Página de cortesias
- Relatório de cortesias
- Relatórios avançados
- Portaria com validação de QR Codes
- Badges para identificar vendas online vs física
- Monitoramento de filas em tempo real
- Sidebar com navegação completa
- Proteção de rotas por autenticação

#### Frontend Site Público (E-commerce)
- Catálogo de ingressos disponíveis
- Carrinho de compras funcional
- Página de checkout
- Múltiplos métodos de pagamento
- Sistema de autenticação de clientes
- Página de registro de conta
- Página de login
- Recuperação de senha
- Área do cliente (Minha Conta)
- Histórico de compras
- Reimpressão de ingressos em PDF
- Persistência de sessão (localStorage)
- Design responsivo
- Gradientes modernos
- Animações suaves

#### Infraestrutura
- PostgreSQL como banco principal
- Redis para cache e filas
- Prisma ORM com TypeScript
- Schema com 16 models
- Migrations automáticas
- Docker Compose para desenvolvimento
- PM2 para gerenciamento de processos
- Nginx como proxy reverso
- Scripts de backup automático
- Monitoramento de logs

#### Segurança
- Senhas hasheadas com bcrypt (salt 10)
- JWT com expiração configurável
- API Keys com rate limiting
- CORS configurável
- Validação de dados com TypeScript
- Sanitização de inputs
- Logs de auditoria
- Certificados SSL/TLS
- Proteção contra SQL Injection (Prisma)

#### Documentação
- README.md completo
- DOCUMENTACAO.md detalhada (100+ páginas)
- QUICKSTART.md para início rápido
- .env.example com todas as variáveis
- Comentários inline no código
- Documentação de API
- Diagramas de arquitetura
- Guia de troubleshooting
- FAQ completo

### 🔧 Configuração
- Variáveis de ambiente centralizadas
- Modo mock para desenvolvimento (TEF/PIX)
- Modo real para produção
- Configuração de email (SMTP)
- Configuração fiscal (certificado A1)
- Suporte Windows e Linux

### 📝 Scripts
- `npm start` - Iniciar backend
- `npm run dev-worker` - Iniciar worker fiscal
- `create-database.js` - Criar banco de dados
- `create-admin.js` - Criar usuário admin
- `backup-database.sh` - Backup PostgreSQL

### 🎨 Design
- Interface moderna com Tailwind CSS
- Componentes reutilizáveis
- Design system consistente
- Responsivo (mobile, tablet, desktop)
- Ícones intuitivos
- Feedback visual claro

---

## [Unreleased]

### 🚀 Planejado para próximas versões

#### v1.1.0
- [ ] Dashboard do cliente completo
- [ ] Sistema de pontos/cashback
- [ ] Programa de fidelidade
- [ ] Notificações push
- [ ] Integração WhatsApp Business
- [ ] Multi-idioma (PT, EN, ES)

#### v1.2.0
- [ ] App mobile (React Native)
- [ ] Sistema de reservas
- [ ] Ingressos com data/hora específica
- [ ] Mapa de assentos
- [ ] Eventos especiais

#### v1.3.0
- [ ] Integração com outros gateways de pagamento
  - PagSeguro
  - PayPal
  - Stripe
- [ ] Sistema de afiliados
- [ ] Marketing por email
- [ ] Análise de dados avançada (ML)

#### v2.0.0
- [ ] Multi-tenancy (múltiplos aquários)
- [ ] White-label (marca personalizada)
- [ ] API GraphQL
- [ ] Sistema de permissões granulares
- [ ] Auditoria completa (blockchain?)

---

## Tipos de Mudanças

- `✨ Adicionado` - Novas funcionalidades
- `🔧 Modificado` - Mudanças em funcionalidades existentes
- `🐛 Corrigido` - Correções de bugs
- `🗑️ Removido` - Funcionalidades removidas
- `🔒 Segurança` - Correções de vulnerabilidades
- `📝 Documentação` - Mudanças apenas em documentação
- `⚡ Performance` - Melhorias de desempenho

---

## Versionamento

Este projeto segue [Semantic Versioning](https://semver.org/lang/pt-BR/):

- **MAJOR** (X.0.0) - Mudanças incompatíveis na API
- **MINOR** (0.X.0) - Novas funcionalidades compatíveis
- **PATCH** (0.0.X) - Correções de bugs

---

**Última atualização:** 16/02/2026

## [1.0.2] - 2026-03-05

### Modificado

#### Dashboard Admin (PDV)
- Ranking de operadores com filtros de periodo: `Hoje`, `7 dias`, `30 dias`.
- Comparativo do periodo atual vs anterior por operador:
  - `delta_vendas`
  - `delta_total`
- Atualizacao do card de ranking com leitura executiva para acompanhamento de desempenho.

#### Exportacao XLSX
- Exportacao do ranking de operadores com multiabas:
  - `RankingOperadores`
  - `ResumoExecutivo`
- Aba `ResumoExecutivo` com blocos:
  - Periodo
  - Totais
  - Destaques
  - Top 3 operadores por faturamento
  - Top 3 por quantidade de vendas
- Melhorias visuais na planilha:
  - formato monetario (`R$`) em campos financeiros
  - destaque de deltas (verde positivo, vermelho negativo)
  - autofiltro, ajuste de largura e linhas zebrada
- Coluna tecnica de ordenacao removida do arquivo final exportado.

#### Backend
- Endpoint `POST /relatorios/catalogo/xlsx-custom` agora aceita payload com `sheets[]`
  para gerar um unico XLSX com varias abas.
- Mantida compatibilidade com o formato antigo (`data` unico).
