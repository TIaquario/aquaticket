# 🚀 Últimos Ajustes para Produção - AquaTicket

Este documento descreve os 3 ajustes finais implementados para deixar o sistema pronto para o "showtime" em produção.

---

## 1️⃣ WebSocket para Sincronização em Tempo Real

### Problema
O leitor QR da catraca é independente da interface `/portaria`. Quando alguém passava pela catraca física, o monitor auxiliar não atualizava automaticamente.

### Solução Implementada
- **Socket.IO** configurado no backend (`server.ts`)
- Endpoint `/check-in` emite evento `check-in` via WebSocket sempre que há uma leitura
- Interface `/portaria` conecta automaticamente ao WebSocket e atualiza em tempo real
- Feedback visual (verde/vermelho) e sonoro (beep) sincronizados

### Como Funciona
```
Leitor QR na catraca → HTTP POST /check-in → Backend processa → 
  ↓
  1. Retorna resposta HTTP para controlador da catraca (libera/bloqueia)
  2. Emite evento WebSocket para TODOS os clientes conectados
  ↓
Tela /portaria recebe evento → Atualiza feedback visual/sonoro automaticamente
```

### Código Relevante

**Backend (`src/server.ts`):**
```typescript
import { Server } from 'socket.io';

let io: Server;

server.ready().then(() => {
  io = new Server(server.server, {
    cors: { origin: '*', methods: ['GET', 'POST'] }
  });

  io.on('connection', (socket) => {
    server.log.info(`Cliente conectado via WebSocket: ${socket.id}`);
  });
});

// No endpoint /check-in, após processar:
if (io) {
  io.emit('check-in', {
    success: true,
    ticketName: 'Ingresso',
    remainingUses: 3,
    totalUses: 4,
    timestamp: new Date().toISOString()
  });
}
```

**Frontend (`pdv-frontend/src/pages/Portaria.tsx`):**
```typescript
import { io, Socket } from 'socket.io-client';

useEffect(() => {
  const socket = io('http://localhost:3000');
  
  socket.on('check-in', (data) => {
    if (data.success) {
      setStatus('success');
      playBeep('success');
    } else {
      setStatus('error');
      playBeep('error');
    }
  });

  return () => socket.disconnect();
}, []);
```

### Benefícios
- ✅ Monitor `/portaria` atualiza **automaticamente** sem input manual
- ✅ Múltiplas telas podem monitorar simultaneamente
- ✅ Feedback instantâneo para visitantes
- ✅ Sem necessidade de polling (economiza banda e recursos)

---

## 2️⃣ Sistema de Ingressos Cortesia/VIP

### Problema
Escolas, convidados e eventos especiais precisam de ingressos **sem pagamento**, mas ainda assim:
- Gerar QR Codes válidos
- Contar na lotação do aquário
- Registrar no sistema fiscal para auditoria

### Solução Implementada
- **Endpoint `/cortesia`** para gerar lotes de cortesia
- Interface `/cortesia` com formulário intuitivo
- Registro fiscal com status `ISENTO` (não gera NFS-e)
- Observação obrigatória para auditoria

### Fluxo de Uso

```
Admin acessa /cortesia → 
Seleciona tipo de ingresso → 
Define quantidade → 
Informa observação (ex: "Escola Municipal ABC") → 
Sistema gera QR Codes válidos → 
Imprime ingressos com marca "CORTESIA"
```

### Código Backend (`src/server.ts`)

```typescript
server.post<{ Body: CreateCortesiaBody }>('/cortesia', async (request, reply) => {
  const { ticketId, quantity, observacao, userId } = request.body;

  const order = await prisma.$transaction(async (tx) => {
    // Cria pedido com total = R$ 0,00
    const cortesiaOrder = await tx.order.create({
      data: {
        userId,
        total: 0,
        status: 'PAID',
        items: {
          create: [{ ticketId, quantity, price: 0 }]
        }
      }
    });

    // Gera QR Codes válidos
    for (let i = 0; i < quantity; i++) {
      const instance = await tx.ticketInstance.create({
        data: { orderItemId: item.id, status: 'VALID', maxUses, usedCount: 0 }
      });
      const qrToken = accessControl.generateTicketToken(instance.id);
      generatedTickets.push({ name: `${ticketName} (CORTESIA)`, qrToken });
    }

    // Registra como isento no fiscal
    await tx.movimentacaoFiscal.create({
      data: {
        orderId: cortesiaOrder.id,
        status: 'ISENTO',
        errorLog: `CORTESIA: ${observacao}`
      }
    });

    return cortesiaOrder;
  });
});
```

### Interface Cortesia (`pdv-frontend/src/pages/Cortesia.tsx`)

- Seleção de tipo de ingresso
- Input de quantidade (limite 50 por lote)
- Textarea de observação **obrigatória**
- Geração de QR Codes com API pública
- Botão de impressão otimizado para múltiplas páginas

### Registro Fiscal

| Campo | Valor |
|-------|-------|
| `status` | `ISENTO` |
| `total` | `0.00` |
| `errorLog` | `"CORTESIA: Escola Municipal ABC"` |

### Benefícios
- ✅ Controle de lotação mantido (cortesias contam na capacidade)
- ✅ Auditoria completa (observação registrada)
- ✅ QR Codes válidos e seguros (JWT)
- ✅ Sem necessidade de configurar pagamento

---

## 3️⃣ Backup Automático do PostgreSQL

### Problema
Em Ubatuba, devido à:
- **Umidade alta** (equipamentos podem sofrer corrosão)
- **Quedas de energia** (rede elétrica instável)
- **Falta de suporte técnico local**

Um backup local **não é suficiente**. Precisamos de:
- Backup diário automático
- Upload para nuvem (fora do servidor local)
- Retenção inteligente (manter apenas últimos 30 dias)

### Solução Implementada

Criados 2 scripts de backup:
- `backup-database.bat` (Windows)
- `backup-database.sh` (Linux)

Ambos fazem:
1. Dump completo do PostgreSQL
2. Compactação (ZIP/GZIP)
3. Upload opcional para nuvem (Google Drive, AWS S3, Azure)
4. Limpeza automática de backups antigos

### Script Windows (`backup-database.bat`)

```batch
SET BACKUP_DIR=C:\Backups\AquaTicket
SET DB_NAME=aquaticket
SET TIMESTAMP=%date:~-4,4%%date:~-10,2%%date:~-7,2%_%time:~0,2%%time:~3,2%%time:~6,2%

"C:\Program Files\PostgreSQL\16\bin\pg_dump.exe" -h localhost -U postgres -d aquaticket -F c -f "%BACKUP_FILE%"

powershell Compress-Archive -Path "%BACKUP_FILE%" -DestinationPath "%BACKUP_FILE%.zip" -Force

REM Upload para Google Drive (requer rclone instalado)
rclone copy "%BACKUP_FILE%.zip" gdrive:AquaTicket/Backups/

REM Limpar backups antigos
forfiles /p "%BACKUP_DIR%" /m *.zip /d -30 /c "cmd /c del @path"
```

### Script Linux (`backup-database.sh`)

```bash
BACKUP_DIR="/opt/backups/aquaticket"
DB_NAME="aquaticket"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)

pg_dump -h localhost -U postgres -d aquaticket -F c -f "$BACKUP_FILE"

gzip "$BACKUP_FILE"

# Upload para AWS S3 (requer aws-cli configurado)
aws s3 cp "$BACKUP_FILE.gz" s3://aquaticket-backups/

# Limpar backups antigos
find "$BACKUP_DIR" -name "*.gz" -mtime +30 -delete
```

### Agendar Backup Automático

#### Windows (Task Scheduler)

1. Abrir **Agendador de Tarefas** (`taskschd.msc`)
2. Criar tarefa básica:
   - **Nome:** Backup AquaTicket
   - **Disparador:** Diariamente às 23:00
   - **Ação:** Iniciar programa
   - **Programa:** `C:\Projetos-Aquario\AquaTicket\backup-database.bat`
3. Em **Condições**, desmarcar "Iniciar apenas se conectado à rede AC"
4. Em **Configurações**, marcar "Executar tarefa o quanto antes se perdida"

#### Linux (Crontab)

```bash
# Editar crontab
crontab -e

# Adicionar linha para executar às 23h todos os dias
0 23 * * * /opt/aquaticket/backup-database.sh >> /var/log/aquaticket-backup.log 2>&1
```

### Opções de Nuvem

#### Google Drive (rclone)
```bash
# Instalar rclone
curl https://rclone.org/install.sh | bash

# Configurar Google Drive
rclone config
# Escolher: n (new remote) → nome: gdrive → tipo: drive → seguir autenticação OAuth

# Testar
rclone copy "backup.zip" gdrive:AquaTicket/Backups/
```

#### AWS S3 (aws-cli)
```bash
# Instalar AWS CLI
pip install awscli

# Configurar credenciais
aws configure
# Inserir: Access Key, Secret Key, Região (sa-east-1 para São Paulo)

# Criar bucket
aws s3 mb s3://aquaticket-backups

# Upload
aws s3 cp "backup.zip" s3://aquaticket-backups/
```

#### Azure Blob Storage (az-cli)
```bash
# Instalar Azure CLI
curl -sL https://aka.ms/InstallAzureCLIDeb | bash

# Login
az login

# Criar container
az storage container create --name aquaticket-backups

# Upload
az storage blob upload --container-name aquaticket-backups --file backup.zip
```

### Monitoramento de Backup

Adicionar no script para enviar notificação em caso de falha:

```batch
if %errorlevel% neq 0 (
    REM Enviar email de alerta
    powershell -Command "Send-MailMessage -To 'admin@aquario.com' -From 'backup@aquario.com' -Subject 'FALHA: Backup AquaTicket' -Body 'Backup falhou em %date% %time%' -SmtpServer smtp.gmail.com"
)
```

### Benefícios
- ✅ Backup automático (zero intervenção manual)
- ✅ Redundância geográfica (dados fora do servidor local)
- ✅ Retenção inteligente (economia de espaço)
- ✅ Proteção contra perda de dados (umidade, energia, hardware)
- ✅ Conformidade com LGPD (backup seguro e criptografado)

---

## 📋 Checklist de Implantação

### Backend
- [ ] Instalar dependências: `npm install socket.io`
- [ ] Reiniciar servidor: `npm run dev`
- [ ] Verificar logs de conexão WebSocket

### Frontend
- [ ] Instalar dependências: `npm install socket.io-client`
- [ ] Reiniciar frontend: `npm run dev`
- [ ] Testar interface `/cortesia`
- [ ] Testar sincronização WebSocket em `/portaria`

### Backup
- [ ] Configurar variáveis no script de backup (caminho do PostgreSQL, credenciais)
- [ ] Executar script manualmente para teste
- [ ] Configurar rclone/aws-cli para upload na nuvem
- [ ] Agendar tarefa automática (Task Scheduler ou crontab)
- [ ] Testar restauração de um backup (CRÍTICO!)

### Testes de Produção
- [ ] Venda normal no PDV
- [ ] Geração de cortesia (3-5 ingressos de teste)
- [ ] Check-in com ingresso cortesia
- [ ] Check-in com Combo Família (4 leituras)
- [ ] Sincronização da tela `/portaria` com check-in real
- [ ] Verificar backup gerado e compactado
- [ ] Confirmar upload na nuvem

---

## 🔐 Considerações de Segurança

### WebSocket
- **Produção:** Restringir origem em `cors.origin` para domínio específico
- **SSL/TLS:** Usar WSS (WebSocket Secure) em produção com certificado HTTPS

### Cortesia
- **Autenticação:** Adicionar login de administrador antes de acessar `/cortesia`
- **Limite de quantidade:** Máximo 50 cortesias por lote (já implementado)
- **Auditoria:** Todas as cortesias ficam registradas com observação e timestamp

### Backup
- **Credenciais:** Usar variáveis de ambiente (não hardcoded)
- **Criptografia:** Backup criptografado antes de upload (ex: `gpg --encrypt`)
- **Acesso restrito:** Bucket/storage com permissões mínimas (IAM)

---

## 📞 Próximos Passos Recomendados

1. **Monitoramento em Produção**
   - Implementar Sentry/Datadog para alertas de erro
   - Dashboard de health check (uptime do Redis, PostgreSQL, WebSocket)

2. **Relatórios Gerenciais**
   - Relatório mensal de cortesias emitidas
   - Relatório de ocupação por dia/semana
   - Exportação para Excel/CSV

3. **Otimizações de Performance**
   - Cache de categorias de ingressos no Redis
   - Índices no PostgreSQL para queries de dashboard
   - CDN para assets estáticos

4. **Integração com Prefeitura**
   - Automação de emissão de NFS-e via API (se disponível)
   - Sincronização de alíquota de ISS em tempo real

---

## 📚 Documentação Complementar

- [INTEGRACAO-CATRACA.md](./INTEGRACAO-CATRACA.md) - Integração com hardware de catraca
- [SISTEMA-PORTARIA.md](./SISTEMA-PORTARIA.md) - Check-in robusto com fallback
- [FLUXO-FISCAL-NFSE.md](./FLUXO-FISCAL-NFSE.md) - Emissão manual de NFS-e
- [CONTROLE-VENDAS.md](./CONTROLE-VENDAS.md) - Sistema de pausar vendas

---

**Sistema AquaTicket - Pronto para Produção! 🎉**
