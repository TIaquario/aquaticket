import 'dotenv/config';
import fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import path from 'path';
import fs from 'fs';
import { Server } from 'socket.io';
import { prisma } from './lib/prisma';
import { AccessControlEngine } from './services/access/AccessControlEngine';
import Redis from 'ioredis';
import { Queue } from 'bullmq';
import { AuthService } from './services/auth/AuthService';
import { authenticateToken, requireAdmin, requireCashier, requireGate } from './middleware/auth';
import { OrderCancellationService } from './services/OrderCancellationService';
import { FechamentoCaixaService } from './services/FechamentoCaixaService';
import { ReprintService } from './services/ReprintService';
import { ReportsService } from './services/ReportsService';
import { ExportService } from './services/ExportService';
import { reportsAdvancedService } from './services/ReportsAdvancedService';
import { ticketConfigService } from './services/TicketConfigService';
import { queuesMonitorService } from './services/QueuesMonitorService';
import { ecommerceService } from './services/EcommerceService';
import { PaymentService } from './services/payment/PaymentService';
import { PaymentMethod, PaymentStatus } from './services/payment/PaymentGateway';
import { pinpadService } from './services/hardware/PinpadService';
import { getCliSitefService } from './services/payment/CliSitefService';
import { CustomerAuthService } from './services/CustomerAuthService';
import { authenticateCustomer, generateCustomerToken } from './middleware/customerAuth';
import { publicRoutes } from './routes/public.routes';

const server = fastify({ logger: true });
const accessControl = new AccessControlEngine();
const redis = new Redis({ host: 'localhost', port: 6379 });
const paymentService = new PaymentService();

let io: Server;

// Filas BullMQ
const dbUpdateQueue = new Queue('dbUpdateQueue', { connection: { host: 'localhost', port: 6379 } });
const fiscalQueue = new Queue('fiscalQueue', { connection: { host: 'localhost', port: 6379 } });

// Registrar o plugin de CORS
server.register(cors, {
  origin: '*', // Em produção, restrinja para o domínio do seu frontend
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
});

// Registrar plugin para servir arquivos estáticos (relatórios)
server.register(fastifyStatic, {
  root: path.join(process.cwd(), 'reports'),
  prefix: '/reports/files/',
});

// Registrar rotas públicas da API
server.register(publicRoutes);

// Configurar Socket.IO para WebSocket
server.ready().then(() => {
  io = new Server(server.server, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST']
    }
  });

  io.on('connection', (socket) => {
    server.log.info(`Cliente conectado via WebSocket: ${socket.id}`);
    
    socket.on('disconnect', () => {
      server.log.info(`Cliente desconectado: ${socket.id}`);
    });
  });
});

// Tipagens para as requisições
interface CheckInBody {
  qrCodeToken: string;
}

interface OrderItemRequest {
  ticketId: string;
  quantity: number;
}

interface CreateOrderBody {
  items: OrderItemRequest[];
  userId: string; // Em um sistema real, isso viria do token de autenticação do operador
  paymentMethod: string;
}

interface CreateCortesiaBody {
  ticketId: string;
  quantity: number;
  observacao: string;
}

// ==================== ROTAS DE AUTENTICAÇÃO ====================

// POST /login - Login público
server.post('/login', async (request, reply) => {
  const { email, password } = request.body as any;
  try {
    const result = await AuthService.login(email, password);
    return reply.status(200).send(result);
  } catch (error) {
    return reply.status(401).send({ error: (error as Error).message });
  }
});

// GET /me - Dados do usuário logado
server.get('/me', { preHandler: authenticateToken }, async (request, reply) => {
  try {
    const user = await AuthService.getUserById(request.user!.userId);
    return reply.status(200).send(user);
  } catch (error) {
    return reply.status(404).send({ error: (error as Error).message });
  }
});

// POST /users - Criar usuário (apenas ADMIN)
server.post('/users', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { email, name, password, role } = request.body as any;
  try {
    const user = await AuthService.createUser({ email, name, password, role });
    return reply.status(201).send(user);
  } catch (error) {
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// GET /users - Listar usuários (apenas ADMIN)
server.get('/users', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const users = await AuthService.listUsers();
    return reply.status(200).send(users);
  } catch (error) {
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// PATCH /users/:id/status - Ativar/desativar usuário (apenas ADMIN)
server.patch('/users/:id/status', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as any;
  const { isActive } = request.body as any;
  try {
    const user = await AuthService.updateUserStatus(id, isActive);
    return reply.status(200).send(user);
  } catch (error) {
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// POST /change-password - Alterar senha
server.post('/change-password', { preHandler: authenticateToken }, async (request, reply) => {
  const { oldPassword, newPassword } = request.body as any;
  try {
    const result = await AuthService.changePassword(request.user!.userId, oldPassword, newPassword);
    return reply.status(200).send(result);
  } catch (error) {
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// ==================== ROTAS PÚBLICAS ====================

// Endpoint para buscar as categorias de ingresso (novo)
server.get('/ticket-categories', async (request, reply) => {
  try {
    const tickets = await prisma.ticket.findMany({
      orderBy: { name: 'asc' }
    });
    return reply.status(200).send(tickets);
  } catch (error) {
    server.log.error(error);
    return reply.status(500).send({ error: 'Falha ao buscar categorias de ingresso.' });
  }
});

// Endpoint para Métricas em Tempo Real
server.get('/dashboard/metrics', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const visitantesAtuais = await redis.get('visitantes:atuais') || '0';
    
    const vendasHoje = await prisma.order.aggregate({
      where: {
        status: 'PAID',
        createdAt: { gte: today }
      },
      _sum: { total: true },
      _count: true
    });

    const vendasPorHora = await prisma.$queryRaw<Array<{ hora: number; total: number; count: number }>>`
      SELECT 
        EXTRACT(HOUR FROM "createdAt") as hora,
        SUM(total) as total,
        COUNT(*) as count
      FROM "Order"
      WHERE status = 'PAID' 
        AND "createdAt" >= ${today}
      GROUP BY EXTRACT(HOUR FROM "createdAt")
      ORDER BY hora ASC
    `;

    const capacidadeMaxima = parseInt(await redis.get('capacidade:maxima') || '500');
    const visitantesAtivos = parseInt(visitantesAtuais);
    const percentualOcupacao = (visitantesAtivos / capacidadeMaxima) * 100;

    const vendasPausadas = await redis.get('vendas:pausadas') === 'true';

    // Buscar usuário E-commerce
    const ecommerceUser = await prisma.user.findUnique({
      where: { email: 'ecommerce@aquaticket.com' },
      select: { id: true }
    });

    // Métricas de vendas online vs física
    let vendasOnline = { total: 0, quantidade: 0 };
    let vendasFisica = { total: 0, quantidade: 0 };

    if (ecommerceUser) {
      const vendasOnlineData = await prisma.order.aggregate({
        where: {
          status: 'PAID',
          createdAt: { gte: today },
          userId: ecommerceUser.id
        },
        _sum: { total: true },
        _count: true
      });

      const vendasFisicaData = await prisma.order.aggregate({
        where: {
          status: 'PAID',
          createdAt: { gte: today },
          userId: { not: ecommerceUser.id }
        },
        _sum: { total: true },
        _count: true
      });

      vendasOnline = {
        total: vendasOnlineData._sum.total || 0,
        quantidade: vendasOnlineData._count || 0
      };

      vendasFisica = {
        total: vendasFisicaData._sum.total || 0,
        quantidade: vendasFisicaData._count || 0
      };
    }

    return reply.status(200).send({
      visitantesAtuais: visitantesAtivos,
      capacidadeMaxima,
      percentualOcupacao: Math.round(percentualOcupacao),
      vendasHoje: {
        total: vendasHoje._sum.total || 0,
        quantidade: vendasHoje._count || 0
      },
      vendasOnline,
      vendasFisica,
      vendasPorHora: vendasPorHora.map(v => ({
        hora: Number(v.hora),
        total: Number(v.total),
        quantidade: Number(v.count)
      })),
      vendasPausadas
    });
  } catch (error) {
    server.log.error(error);
    return reply.status(500).send({ error: 'Falha ao buscar métricas.' });
  }
});

// Endpoint para Log de Transmissão SEFAZ
server.get('/fiscal/status', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const movimentacoes = await prisma.movimentacaoFiscal.findMany({
      take: 50,
      orderBy: { createdAt: 'desc' },
      include: {
        Order: {
          select: {
            id: true,
            total: true,
            createdAt: true
          }
        }
      }
    });

    const movimentacoesFormatadas = movimentacoes.map(m => ({
      id: m.id,
      orderId: m.orderId,
      status: m.status,
      contingencia: m.contingencia,
      errorLog: m.errorLog,
      createdAt: m.createdAt,
      updatedAt: m.updatedAt,
      order: m.Order
    }));

    const statusSummary = {
      total: movimentacoes.length,
      contingencia: movimentacoes.filter(m => m.contingencia).length,
      falha: movimentacoes.filter(m => m.status === 'FALHA').length,
      enviado: movimentacoes.filter(m => m.status === 'ENVIADO').length,
      processando: movimentacoes.filter(m => m.status === 'PROCESSANDO').length
    };

    return reply.status(200).send({
      movimentacoes: movimentacoesFormatadas,
      summary: statusSummary
    });
  } catch (error) {
    server.log.error(error);
    return reply.status(500).send({ error: 'Falha ao buscar status fiscal.' });
  }
});

// Endpoint para listar vendas pendentes de NFS-e
server.get('/fiscal/pendentes-nfse', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const vendasPendentes = await prisma.movimentacaoFiscal.findMany({
      where: {
        status: 'PENDENTE_NFS'
      },
      include: {
        Order: {
          include: {
            OrderItem: {
              include: {
                Ticket: true
              }
            }
          }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: 100
    });

    const formatadas = vendasPendentes.map(m => ({
      id: m.id,
      orderId: m.orderId,
      createdAt: m.createdAt,
      order: {
        id: m.Order.id,
        total: m.Order.total,
        createdAt: m.Order.createdAt,
        items: m.Order.OrderItem.map((item: any) => ({
          ticketName: item.Ticket?.name || 'Desconhecido',
          quantity: item.quantity,
          price: item.price
        }))
      }
    }));

    return reply.status(200).send({
      total: formatadas.length,
      vendas: formatadas
    });
  } catch (error) {
    server.log.error(error);
    return reply.status(500).send({ error: 'Falha ao buscar vendas pendentes.' });
  }
});

// Endpoint para marcar NFS-e como emitida
server.post<{ Body: { movimentacaoId: string; numeroNfse: string } }>('/fiscal/marcar-nfse-emitida', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const { movimentacaoId, numeroNfse } = request.body;
    
    if (!movimentacaoId || !numeroNfse) {
      return reply.status(400).send({ error: 'Dados inválidos.' });
    }

    await prisma.movimentacaoFiscal.update({
      where: { id: movimentacaoId },
      data: {
        status: 'ENVIADO',
        xml: `NFS-e: ${numeroNfse}`,
        errorLog: null
      }
    });

    return reply.status(200).send({ success: true, message: 'NFS-e registrada com sucesso.' });
  } catch (error) {
    server.log.error(error);
    return reply.status(500).send({ error: 'Falha ao registrar NFS-e.' });
  }
});

// Endpoint para Pausar/Retomar Vendas
server.post<{ Body: { pausar: boolean } }>('/dashboard/toggle-vendas', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const { pausar } = request.body;
    await redis.set('vendas:pausadas', pausar ? 'true' : 'false');
    return reply.status(200).send({ 
      success: true, 
      message: pausar ? 'Vendas pausadas com sucesso' : 'Vendas retomadas com sucesso' 
    });
  } catch (error) {
    server.log.error(error);
    return reply.status(500).send({ error: 'Falha ao alterar status de vendas.' });
  }
});

// Endpoint para Atualizar Capacidade Máxima
server.post<{ Body: { capacidade: number } }>('/dashboard/capacidade', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const { capacidade } = request.body;
    if (!capacidade || capacidade <= 0) {
      return reply.status(400).send({ error: 'Capacidade inválida.' });
    }
    await redis.set('capacidade:maxima', capacidade.toString());
    return reply.status(200).send({ success: true, capacidade });
  } catch (error) {
    server.log.error(error);
    return reply.status(500).send({ error: 'Falha ao atualizar capacidade.' });
  }
});


// Endpoint para CHECK-IN com fallback PostgreSQL
server.post<{ Body: CheckInBody }>('/check-in', async (request, reply) => {
  const { qrCodeToken } = request.body;
  if (!qrCodeToken) {
    return reply.status(400).send({ error: 'QR Code token não fornecido.' });
  }
  
  try {
    const { ticketInstanceId } = accessControl.verifyTicketToken(qrCodeToken);
    const redisKey = `ticket:${ticketInstanceId}`;
    const usedCountKey = `ticket:${ticketInstanceId}:usedCount`;

    let ticketData: any = null;
    let currentUsedCount = 0;
    let isRedisAvailable = true;

    try {
      const redisTicketData = await redis.get(redisKey);
      
      if (redisTicketData) {
        ticketData = JSON.parse(redisTicketData);
        currentUsedCount = parseInt(await redis.get(usedCountKey) || '0');
      } else {
        isRedisAvailable = false;
      }
    } catch (redisError) {
      server.log.warn(`Redis indisponível: ${(redisError as Error).message}. Usando fallback PostgreSQL.`);
      isRedisAvailable = false;
    }

    if (!isRedisAvailable || !ticketData) {
      server.log.info(`Usando FALLBACK PostgreSQL para ticket ${ticketInstanceId}`);
      
      const instance = await prisma.ticketInstance.findUnique({
        where: { id: ticketInstanceId },
        include: {
          OrderItem: {
            include: {
              Ticket: true
            }
          }
        }
      });

      if (!instance) {
        return reply.status(404).send({ success: false, message: 'Ingresso inválido ou não encontrado.' });
      }

      if (instance.status === 'INVALID') {
        return reply.status(403).send({ success: false, message: 'Ingresso cancelado ou inválido.' });
      }

      if (instance.usedCount >= instance.maxUses) {
        return reply.status(409).send({ 
          success: false, 
          message: `Ingresso totalmente utilizado. Última entrada: ${instance.checkInAt?.toLocaleString('pt-BR') || 'N/A'}`,
          usedCount: instance.usedCount,
          maxUses: instance.maxUses
        });
      }

      const newUsedCount = instance.usedCount + 1;
      const newStatus = newUsedCount >= instance.maxUses ? 'USED' : 'VALID';

      await prisma.ticketInstance.update({
        where: { id: ticketInstanceId },
        data: {
          usedCount: newUsedCount,
          status: newStatus,
          checkInAt: instance.usedCount === 0 ? new Date() : undefined,
          updatedAt: new Date()
        }
      });

      const remainingUses = instance.maxUses - newUsedCount;
      const ticketName = instance.OrderItem.Ticket?.name || 'Ingresso';

      // Emitir evento WebSocket para fallback também
      if (io) {
        io.emit('check-in', {
          success: true,
          ticketName,
          remainingUses,
          totalUses: instance.maxUses,
          timestamp: new Date().toISOString(),
          fallbackMode: true
        });
      }

      return reply.status(200).send({
        success: true,
        message: `${ticketName} - Bem-vindo(a)! ${remainingUses > 0 ? `Restam ${remainingUses} entrada(s).` : 'Todas as entradas foram utilizadas.'}`,
        ticketName,
        remainingUses,
        totalUses: instance.maxUses,
        usedCount: newUsedCount,
        checkInTime: new Date().toISOString(),
        fallbackMode: true
      });
    }

    if (ticketData.status !== 'VALID_TO_ENTER') {
      return reply.status(409).send({ success: false, message: 'Ingresso já totalmente utilizado.' });
    }

    if (currentUsedCount >= ticketData.maxUses) {
      await redis.set(redisKey, JSON.stringify({ ...ticketData, status: 'USED' }));
      return reply.status(409).send({ 
        success: false, 
        message: `Ingresso totalmente utilizado (${currentUsedCount}/${ticketData.maxUses} entradas já usadas).` 
      });
    }

    const newUsedCount = await redis.incr(usedCountKey);
    
    await dbUpdateQueue.add('updateTicketUsage', { 
      ticketInstanceId, 
      usedCount: newUsedCount,
      maxUses: ticketData.maxUses
    });
    
    await redis.incr('visitantes:atuais');

    const remainingUses = ticketData.maxUses - newUsedCount;
    
    if (remainingUses === 0) {
      await redis.set(redisKey, JSON.stringify({ ...ticketData, status: 'USED' }));
    }

    // Emitir evento WebSocket para atualizar tela /portaria em tempo real
    if (io) {
      io.emit('check-in', {
        success: true,
        ticketName: ticketData.ticketName || 'Ingresso',
        remainingUses,
        totalUses: ticketData.maxUses,
        timestamp: new Date().toISOString()
      });
    }
    
    return reply.status(200).send({ 
      success: true, 
      message: `Check-in realizado com sucesso! ${remainingUses > 0 ? `Restam ${remainingUses} entrada(s).` : 'Todas as entradas foram utilizadas.'}`,
      remainingUses,
      totalUses: ticketData.maxUses,
      usedCount: newUsedCount,
      checkInTime: new Date().toISOString(),
      fallbackMode: false
    });

  } catch (error) {
    server.log.error(error);
    
    // Emitir evento de erro para WebSocket
    if (io) {
      io.emit('check-in', {
        success: false,
        message: (error as Error).message,
        timestamp: new Date().toISOString()
      });
    }
    
    return reply.status(401).send({ success: false, message: (error as Error).message });
  }
});


// Endpoint para CRIAR VENDA (novo)
server.post<{ Body: CreateOrderBody }>('/orders', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { items, userId, paymentMethod } = request.body;

  if (!items || items.length === 0 || !userId) {
    return reply.status(400).send({ error: 'Dados do pedido inválidos.' });
  }
  
  if (!paymentMethod) {
    return reply.status(400).send({ error: 'Forma de pagamento é obrigatória.' });
  }

  const vendasPausadas = await redis.get('vendas:pausadas') === 'true';
  if (vendasPausadas) {
    return reply.status(403).send({ error: 'Vendas pausadas temporariamente devido à capacidade máxima.' });
  }

  try {
    const ticketDetails = await prisma.ticket.findMany({
      where: { id: { in: items.map(i => i.ticketId) } },
    });

    const total = items.reduce((acc, item) => {
      const detail = ticketDetails.find(t => t.id === item.ticketId);
      return acc + (detail?.price || 0) * item.quantity;
    }, 0);

    let generatedTickets: { name: string; qrToken: string }[] = [];

    const order = await prisma.$transaction(async (tx) => {
      const newOrder = await tx.order.create({
        data: {
          userId,
          total,
          status: 'PAID',
          OrderItem: {
            create: items.map(item => ({
              ticketId: item.ticketId,
              quantity: item.quantity,
              price: ticketDetails.find(t => t.id === item.ticketId)?.price || 0,
            })),
          },
          Transaction: {
            create: {
              paymentMethod,
              amount: total,
              status: 'APPROVED',
            }
          }
        },
        include: { OrderItem: true },
      });

      for (const item of newOrder.OrderItem) {
        if (item.ticketId) {
          const ticketDetail = ticketDetails.find(t => t.id === item.ticketId);
          const ticketName = ticketDetail?.name || 'Ingresso';
          const ticketsPerUnit = ticketDetail?.ticketsPerUnit || 1;
          
          for (let i = 0; i < item.quantity; i++) {
            const instance = await tx.ticketInstance.create({
              data: { 
                orderItemId: item.id, 
                status: 'VALID',
                maxUses: ticketsPerUnit,
                usedCount: 0
              },
            });
            const qrToken = accessControl.generateTicketToken(instance.id);
            generatedTickets.push({ name: ticketName, qrToken });
          }
        }
      }
      return newOrder;
    });

    await fiscalQueue.add('processarNfce', { orderId: order.id });
    
    return reply.status(201).send({
      orderId: order.id,
      tickets: generatedTickets,
    });

  } catch (error) {
    server.log.error(error);
    return reply.status(500).send({ error: 'Falha ao criar o pedido.' });
  }
});


// Endpoint para GERAR CORTESIA/VIP (sem pagamento)
server.post<{ Body: CreateCortesiaBody }>('/cortesia', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { ticketId, quantity, observacao } = request.body;

  if (!ticketId || !quantity || quantity <= 0) {
    return reply.status(400).send({ error: 'Dados inválidos para gerar cortesia.' });
  }

  try {
    server.log.info({ ticketId, quantity, observacao }, 'Iniciando geração de cortesia');

    const ticketDetail = await prisma.ticket.findUnique({
      where: { id: ticketId }
    });

    if (!ticketDetail) {
      server.log.warn({ ticketId }, 'Tipo de ingresso não encontrado');
      return reply.status(404).send({ error: 'Tipo de ingresso não encontrado.' });
    }

    // Garantir que existe um usuário de sistema para cortesias
    let systemUser = await prisma.user.findUnique({
      where: { email: 'sistema@cortesia.local' }
    });

    if (!systemUser) {
      const passwordHash = await import('bcrypt').then(bcrypt => bcrypt.hash('123456', 10));
      systemUser = await prisma.user.create({
        data: {
          email: 'sistema@cortesia.local',
          name: 'Sistema de Cortesias',
          passwordHash,
          role: 'ADMIN'
        }
      });
      server.log.info('Usuário de sistema criado para cortesias');
    }

    const ticketsPerUnit = ticketDetail.ticketsPerUnit || 1;
    const generatedTickets: { name: string; qrToken: string }[] = [];

    const order = await prisma.$transaction(async (tx) => {
      const cortesiaOrder = await tx.order.create({
        data: {
          userId: systemUser.id,
          total: 0,
          status: 'PAID',
          OrderItem: {
            create: [{
              ticketId,
              quantity,
              price: 0,
            }]
          }
        },
        include: { OrderItem: true }
      });

      for (const item of cortesiaOrder.OrderItem) {
        for (let i = 0; i < item.quantity; i++) {
          const instance = await tx.ticketInstance.create({
            data: {
              orderItemId: item.id,
              status: 'VALID',
              maxUses: ticketsPerUnit,
              usedCount: 0
            }
          });
          
          const qrToken = accessControl.generateTicketToken(instance.id);
          generatedTickets.push({ name: `${ticketDetail.name} (CORTESIA)`, qrToken });
        }
      }

      await tx.movimentacaoFiscal.create({
        data: {
          orderId: cortesiaOrder.id,
          status: 'ISENTO',
          contingencia: false,
          errorLog: `CORTESIA: ${observacao}`
        }
      });

      return cortesiaOrder;
    });

    server.log.info({ orderId: order.id, quantity }, `Cortesia gerada: ${quantity}x ${ticketDetail.name}`);

    return reply.status(201).send({
      orderId: order.id,
      tickets: generatedTickets,
      message: `${quantity} cortesia(s) gerada(s) com sucesso!`
    });

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Erro desconhecido';
    const errorStack = error instanceof Error ? error.stack : '';
    server.log.error({ error, errorMessage, errorStack }, 'Erro ao gerar cortesia');
    return reply.status(500).send({ 
      error: 'Falha ao gerar cortesia.', 
      details: errorMessage 
    });
  }
});


// Endpoint para RELATÓRIO DE CORTESIAS
server.get('/relatorio/cortesias', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    // Buscar usuário de sistema de cortesias
    const systemUser = await prisma.user.findUnique({
      where: { email: 'sistema@cortesia.local' }
    });

    if (!systemUser) {
      return reply.status(200).send({
        total: 0,
        cortesias: [],
        message: 'Nenhuma cortesia emitida ainda.'
      });
    }

    // Buscar pedidos de cortesia
    const cortesias = await prisma.order.findMany({
      where: {
        userId: systemUser.id,
        total: 0
      },
      include: {
        OrderItem: {
          include: {
            Ticket: true,
            TicketInstance: true
          }
        },
        MovimentacaoFiscal: true
      },
      orderBy: {
        createdAt: 'desc'
      }
    });

    const relatorioFormatado = cortesias.map(cortesia => ({
      id: cortesia.id,
      data: cortesia.createdAt,
      items: cortesia.OrderItem.map(item => ({
        tipo: item.Ticket?.name || 'Desconhecido',
        quantidade: item.quantity,
        ticketsGerados: item.TicketInstance.length,
        usado: item.TicketInstance.filter(t => t.status === 'USED').length
      })),
      observacao: cortesia.MovimentacaoFiscal?.errorLog?.replace('CORTESIA: ', '') || 'N/A',
      status: cortesia.status
    }));

    const totalCortesias = cortesias.length;
    const totalIngressos = cortesias.reduce((acc, c) => 
      acc + c.OrderItem.reduce((sum, i) => sum + i.quantity, 0), 0
    );
    const totalUsados = cortesias.reduce((acc, c) => 
      acc + c.OrderItem.reduce((sum, i) => 
        sum + i.TicketInstance.filter(t => t.status === 'USED').length, 0
      ), 0
    );

    return reply.status(200).send({
      total: totalCortesias,
      totalIngressos,
      totalUsados,
      totalPendentes: totalIngressos - totalUsados,
      cortesias: relatorioFormatado
    });

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Erro desconhecido';
    server.log.error({ error }, `Erro ao gerar relatório de cortesias: ${errorMessage}`);
    return reply.status(500).send({ 
      error: 'Falha ao gerar relatório de cortesias.' 
    });
  }
});


// ==================== ROTAS DE CANCELAMENTO ====================

// GET /orders/:id/cancel-info - Buscar informações para confirmação de cancelamento
server.get('/orders/:id/cancel-info', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  try {
    const result = await OrderCancellationService.getOrderForCancellation(id);
    return reply.status(200).send(result);
  } catch (error) {
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// POST /orders/:id/cancel - Cancelar um pedido
server.post('/orders/:id/cancel', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const { reason } = request.body as { reason: string };
  
  if (!reason || reason.trim() === '') {
    return reply.status(400).send({ error: 'Motivo do cancelamento é obrigatório' });
  }

  try {
    const result = await OrderCancellationService.cancelOrder({
      orderId: id,
      userId: request.user!.userId,
      reason,
    });
    
    server.log.info({ orderId: id, userId: request.user!.userId }, 'Pedido cancelado com sucesso');
    
    return reply.status(200).send({
      message: 'Pedido cancelado com sucesso',
      ...result,
    });
  } catch (error) {
    server.log.error({ error, orderId: id }, 'Erro ao cancelar pedido');
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// GET /orders/canceled - Listar pedidos cancelados (ADMIN)
server.get('/orders/canceled', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { startDate?: string; endDate?: string; limit?: string };
  try {
    const startDate = query.startDate ? new Date(query.startDate) : undefined;
    const endDate = query.endDate ? new Date(query.endDate) : undefined;
    const limit = query.limit ? parseInt(query.limit) : 50;
    
    const result = await OrderCancellationService.listCanceledOrders(startDate, endDate, limit);
    return reply.status(200).send(result);
  } catch (error) {
    return reply.status(500).send({ error: (error as Error).message });
  }
});


// ==================== ROTAS DE FECHAMENTO DE CAIXA ====================

// GET /caixa/resumo - Resumo do turno atual
server.get('/caixa/resumo', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  try {
    const resumo = await FechamentoCaixaService.getResumoTurno(request.user!.userId);
    return reply.status(200).send(resumo);
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar resumo do turno');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /caixa/fechar - Fechar caixa do turno
server.post('/caixa/fechar', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { observacoes } = request.body as { observacoes?: string };
  
  try {
    const result = await FechamentoCaixaService.fecharCaixa(request.user!.userId, observacoes);
    
    server.log.info({ userId: request.user!.userId, fechamentoId: result.fechamento.id }, 'Caixa fechado com sucesso');
    
    return reply.status(200).send({
      message: 'Caixa fechado com sucesso',
      ...result,
    });
  } catch (error) {
    server.log.error({ error }, 'Erro ao fechar caixa');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /caixa/historico - Histórico de fechamentos
server.get('/caixa/historico', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const query = request.query as { startDate?: string; endDate?: string; limit?: string; all?: string };
  
  try {
    const startDate = query.startDate ? new Date(query.startDate) : undefined;
    const endDate = query.endDate ? new Date(query.endDate) : undefined;
    const limit = query.limit ? parseInt(query.limit) : 50;
    
    // Se o usuário for ADMIN e passar ?all=true, lista todos os fechamentos
    const userId = request.user!.role === 'ADMIN' && query.all === 'true' 
      ? undefined 
      : request.user!.userId;
    
    const result = await FechamentoCaixaService.listarFechamentos(userId, startDate, endDate, limit);
    return reply.status(200).send(result);
  } catch (error) {
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /caixa/fechamento/:id - Detalhes de um fechamento específico
server.get('/caixa/fechamento/:id', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  
  try {
    const result = await FechamentoCaixaService.getFechamento(id);
    
    // Verificar se o usuário tem permissão (apenas ADMIN ou dono do fechamento)
    if (request.user!.role !== 'ADMIN' && result.fechamento.userId !== request.user!.userId) {
      return reply.status(403).send({ error: 'Acesso negado' });
    }
    
    return reply.status(200).send(result);
  } catch (error) {
    return reply.status(404).send({ error: (error as Error).message });
  }
});


// ==================== ROTAS DE REIMPRESSÃO ====================

// GET /orders/recent - Lista pedidos recentes para reimpressão
server.get('/orders/recent', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const query = request.query as { limit?: string; all?: string };
  
  try {
    const limit = query.limit ? parseInt(query.limit) : 20;
    
    // Se o usuário for ADMIN e passar ?all=true, lista todos os pedidos
    const result = request.user!.role === 'ADMIN' && query.all === 'true'
      ? await ReprintService.getAllRecentOrders(limit)
      : await ReprintService.getRecentOrders(request.user!.userId, limit);
    
    return reply.status(200).send(result);
  } catch (error) {
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /orders/:id/reprint - Buscar dados para reimpressão
server.get('/orders/:id/reprint', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  
  try {
    const order = await ReprintService.getOrderForReprint(id);
    
    // Verificar se o usuário tem permissão (apenas ADMIN ou dono do pedido)
    if (request.user!.role !== 'ADMIN' && order.userId !== request.user!.userId) {
      return reply.status(403).send({ error: 'Acesso negado' });
    }
    
    return reply.status(200).send(order);
  } catch (error) {
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// POST /orders/:id/reprint - Registrar reimpressão
server.post('/orders/:id/reprint', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const { reason } = request.body as { reason?: string };
  
  try {
    const order = await ReprintService.getOrderForReprint(id);
    
    // Verificar permissão
    if (request.user!.role !== 'ADMIN' && order.userId !== request.user!.userId) {
      return reply.status(403).send({ error: 'Acesso negado' });
    }
    
    const log = await ReprintService.logReprint(id, request.user!.userId, reason);
    
    server.log.info({ orderId: id, userId: request.user!.userId, reason }, 'Reimpressão registrada');
    
    return reply.status(200).send({
      message: 'Reimpressão registrada com sucesso',
      order,
      log,
    });
  } catch (error) {
    return reply.status(400).send({ error: (error as Error).message });
  }
});


// ==================== ROTAS DE RELATÓRIOS ====================

// GET /relatorios/vendas - Relatório de vendas por período
server.get('/relatorios/vendas', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { startDate: string; endDate: string; agruparPor?: 'dia' | 'semana' | 'mes'; format?: 'json' | 'csv' };
  
  try {
    const startDate = new Date(query.startDate);
    startDate.setHours(0, 0, 0, 0);
    
    const endDate = new Date(query.endDate);
    endDate.setHours(23, 59, 59, 999);
    
    const agruparPor = query.agruparPor || 'dia';
    
    server.log.info({ startDate, endDate, agruparPor }, 'Gerando relatório de vendas');
    
    const data = await ReportsService.getRelatorioVendas(startDate, endDate, agruparPor);
    
    server.log.info({ resultCount: data.length }, 'Relatório gerado');
    
    if (query.format === 'csv') {
      const csv = await ExportService.exportVendasCSV(data);
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename=vendas_${query.startDate}_${query.endDate}.csv`);
      return reply.send(csv);
    }
    
    return reply.status(200).send(data);
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar relatório de vendas');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /relatorios/visitantes-hora - Relatório de visitantes por hora
server.get('/relatorios/visitantes-hora', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { startDate: string; endDate: string; format?: 'json' | 'csv' };
  
  try {
    const startDate = new Date(query.startDate);
    startDate.setHours(0, 0, 0, 0);
    
    const endDate = new Date(query.endDate);
    endDate.setHours(23, 59, 59, 999);
    
    const data = await ReportsService.getRelatorioVisitantesPorHora(startDate, endDate);
    
    if (query.format === 'csv') {
      const csv = await ExportService.exportVisitantesPorHoraCSV(data);
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename=visitantes_hora_${query.startDate}_${query.endDate}.csv`);
      return reply.send(csv);
    }
    
    return reply.status(200).send(data);
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar relatório de visitantes');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /relatorios/tributario - Relatório tributário
server.get('/relatorios/tributario', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { startDate: string; endDate: string; format?: 'json' | 'csv' };
  
  try {
    const startDate = new Date(query.startDate);
    startDate.setHours(0, 0, 0, 0);
    
    const endDate = new Date(query.endDate);
    endDate.setHours(23, 59, 59, 999);
    
    const data = await ReportsService.getRelatorioTributario(startDate, endDate);
    
    if (query.format === 'csv') {
      const csv = await ExportService.exportTributarioCSV(data);
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename=tributario_${query.startDate}_${query.endDate}.csv`);
      return reply.send(csv);
    }
    
    return reply.status(200).send(data);
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar relatório tributário');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /relatorios/vendas-operador - Relatório de vendas por operador
server.get('/relatorios/vendas-operador', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as { startDate: string; endDate: string; format?: 'json' | 'csv' };
  
  try {
    const startDate = new Date(query.startDate);
    startDate.setHours(0, 0, 0, 0);
    
    const endDate = new Date(query.endDate);
    endDate.setHours(23, 59, 59, 999);
    
    const data = await ReportsService.getRelatorioVendasPorOperador(startDate, endDate);
    
    if (query.format === 'csv') {
      const csv = await ExportService.exportVendasPorOperadorCSV(data);
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', `attachment; filename=vendas_operador_${query.startDate}_${query.endDate}.csv`);
      return reply.send(csv);
    }
    
    return reply.status(200).send(data);
  } catch (error) {
    server.log.error({ error }, 'Erro ao gerar relatório de vendas por operador');
    return reply.status(500).send({ error: (error as Error).message });
  }
});


// ============================================================================
// ROTAS DE PAGAMENTO
// ============================================================================

// POST /payment/initiate - Iniciar pagamento (PIX ou TEF)
server.post('/payment/initiate', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = request.body as {
    orderId: string;
    amount: number;
    method: string;
    description?: string;
  };

  console.log('🔔 [PAYMENT] Recebido pedido de pagamento:', body);

  try {
    const paymentMethod = body.method.toUpperCase() as PaymentMethod;

    console.log(`💳 [PAYMENT] Método: ${paymentMethod}, Valor: R$ ${body.amount}`);

    if (!Object.values(PaymentMethod).includes(paymentMethod)) {
      console.error('❌ [PAYMENT] Método inválido:', body.method);
      return reply.status(400).send({ error: 'Método de pagamento inválido' });
    }

    // Dinheiro não precisa de integração
    if (paymentMethod === PaymentMethod.CASH) {
      console.log('💵 [PAYMENT] Dinheiro - aprovação imediata');
      return reply.status(200).send({
        transactionId: `cash_${Date.now()}`,
        status: PaymentStatus.APPROVED,
        message: 'Pagamento em dinheiro confirmado',
      });
    }

    console.log(`🚀 [PAYMENT] Iniciando pagamento via ${paymentMethod}...`);
    const response = await paymentService.initiatePayment({
      orderId: body.orderId,
      amount: body.amount,
      method: paymentMethod,
      description: body.description,
    });

    console.log('✅ [PAYMENT] Resposta:', response);
    return reply.status(200).send(response);
  } catch (error) {
    console.error('❌ [PAYMENT] Erro:', error);
    server.log.error({ error }, 'Erro ao iniciar pagamento');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /payment/status/:transactionId - Consultar status de pagamento
server.get('/payment/status/:transactionId', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const { transactionId } = request.params as { transactionId: string };

  try {
    const response = await paymentService.queryPayment(transactionId);
    return reply.status(200).send(response);
  } catch (error) {
    server.log.error({ error }, 'Erro ao consultar status de pagamento');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /payment/cancel - Cancelar pagamento
server.post('/payment/cancel', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = request.body as {
    transactionId: string;
    orderId: string;
    reason?: string;
  };

  try {
    const response = await paymentService.cancelPayment({
      transactionId: body.transactionId,
      orderId: body.orderId,
      reason: body.reason,
    });

    return reply.status(200).send(response);
  } catch (error) {
    server.log.error({ error }, 'Erro ao cancelar pagamento');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /payment/tef/reprint - Reimpressão de comprovante TEF
server.post('/payment/tef/reprint', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = request.body as { transactionId: string };

  try {
    const receipt = await paymentService.reprintReceipt(body.transactionId);
    return reply.status(200).send({ receipt });
  } catch (error) {
    server.log.error({ error }, 'Erro ao reimprimir comprovante');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /payment/tef/admin-cancel - Cancelamento administrativo TEF (com senha)
server.post('/payment/tef/admin-cancel', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const body = request.body as {
    transactionId: string;
    password: string;
  };

  try {
    const response = await paymentService.administrativeCancel(
      body.transactionId,
      body.password
    );

    return reply.status(200).send(response);
  } catch (error) {
    server.log.error({ error }, 'Erro ao realizar cancelamento administrativo');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /payment/tef/close-batch - Fechamento de lote TEF
server.post('/payment/tef/close-batch', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const response = await paymentService.closeTefBatch();
    return reply.status(200).send(response);
  } catch (error) {
    server.log.error({ error }, 'Erro ao fechar lote TEF');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /payment/tef/pending - Consultar transações TEF pendentes
server.get('/payment/tef/pending', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  try {
    const pending = await paymentService.queryPendingTefTransactions();
    return reply.status(200).send({ transactions: pending });
  } catch (error) {
    server.log.error({ error }, 'Erro ao consultar transações pendentes');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /payment/tef/approve - Aprovar transação TEF manualmente
server.post('/payment/tef/approve', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = request.body as { transactionId: string };

  console.log('✅ [PAYMENT TEF] Aprovando transação manualmente:', body.transactionId);

  try {
    const response = await paymentService.approveTransaction(body.transactionId);
    console.log('✅ [PAYMENT TEF] Transação aprovada:', response);
    return reply.status(200).send(response);
  } catch (error) {
    console.error('❌ [PAYMENT TEF] Erro ao aprovar transação:', error);
    server.log.error({ error }, 'Erro ao aprovar transação TEF');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /payment/tef/decline - Recusar transação TEF manualmente
server.post('/payment/tef/decline', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = request.body as { transactionId: string };

  console.log('❌ [PAYMENT TEF] Recusando transação manualmente:', body.transactionId);

  try {
    const response = await paymentService.declineTransaction(body.transactionId);
    console.log('❌ [PAYMENT TEF] Transação recusada:', response);
    return reply.status(200).send(response);
  } catch (error) {
    console.error('❌ [PAYMENT TEF] Erro ao recusar transação:', error);
    server.log.error({ error }, 'Erro ao recusar transação TEF');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// ============================================================================
// ROTAS CLISITEF - Integração com DLL CliSiTef32I
// ============================================================================

// POST /payment/clisitef/transacao - Realizar transação TEF via CliSiTef
server.post('/payment/clisitef/transacao', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = request.body as {
    tipo: 'CREDITO' | 'DEBITO';
    valor: number;
    cupomFiscal?: string;
    operador?: string;
  };

  console.log('💳 [CLISITEF] Iniciando transação:', body);

  try {
    const cliSitef = getCliSitefService();
    
    // Configurar (se ainda não foi configurado)
    await cliSitef.configurar();

    // Realizar pagamento
    const resultado = await cliSitef.realizarPagamento(
      body.tipo,
      body.valor,
      body.cupomFiscal,
      body.operador
    );

    console.log('✅ [CLISITEF] Resultado:', resultado);
    
    if (resultado.sucesso) {
      // Auto-confirmar se sucesso
      await cliSitef.confirmarTransacao(true, body.cupomFiscal);
    }

    return reply.status(200).send(resultado);
  } catch (error) {
    console.error('❌ [CLISITEF] Erro na transação:', error);
    return reply.status(500).send({ 
      sucesso: false,
      codigo: -1,
      mensagem: (error as Error).message 
    });
  }
});

// POST /payment/clisitef/confirmar - Confirmar transação TEF
server.post('/payment/clisitef/confirmar', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = request.body as {
    confirma: boolean;
    cupomFiscal?: string;
  };

  console.log(`💳 [CLISITEF] ${body.confirma ? 'Confirmando' : 'Desfazendo'} transação...`);

  try {
    const cliSitef = getCliSitefService();
    await cliSitef.confirmarTransacao(body.confirma, body.cupomFiscal);

    return reply.status(200).send({ 
      sucesso: true,
      mensagem: body.confirma ? 'Transação confirmada' : 'Transação desfeita'
    });
  } catch (error) {
    console.error('❌ [CLISITEF] Erro ao confirmar/desfazer:', error);
    return reply.status(500).send({ 
      sucesso: false,
      mensagem: (error as Error).message 
    });
  }
});

// ============================================================================
// ROTAS ANTIGAS (PinPad direto) - Manter para compatibilidade
// ============================================================================

// POST /hardware/pinpad/read-card - Leitura de cartão via PinPad (DEPRECATED - usar CliSiTef)
server.post('/hardware/pinpad/read-card', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  const body = request.body as {
    amount: number;
    transactionType: 'CREDITO' | 'DEBITO';
  };

  console.log('⚠️  [PINPAD] Rota deprecated - use /payment/clisitef/transacao');
  console.log('💳 [PINPAD] Iniciando leitura de cartão:', body);

  try {
    const cardData = await pinpadService.iniciarLeituraCartao(body.amount, body.transactionType);
    
    console.log('✅ [PINPAD] Cartão lido com sucesso:', cardData.pan);
    return reply.status(200).send({ success: true, cardData });
  } catch (error) {
    console.error('❌ [PINPAD] Erro ao ler cartão:', error);
    return reply.status(500).send({ 
      success: false, 
      error: (error as Error).message 
    });
  }
});

// POST /hardware/pinpad/cancel - Cancelar operação de leitura
server.post('/hardware/pinpad/cancel', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  console.log('❌ [PINPAD] Cancelando operação...');

  try {
    await pinpadService.cancelarOperacao();
    
    return reply.status(200).send({ success: true, message: 'Operação cancelada' });
  } catch (error) {
    console.error('❌ [PINPAD] Erro ao cancelar:', error);
    return reply.status(500).send({ 
      success: false, 
      error: (error as Error).message 
    });
  }
});

// GET /hardware/pinpad/status - Status do PinPad
server.get('/hardware/pinpad/status', { preHandler: [authenticateToken, requireCashier] }, async (request, reply) => {
  try {
    const status = pinpadService.getStatus();
    
    return reply.status(200).send(status);
  } catch (error) {
    return reply.status(500).send({ 
      isConnected: false,
      isReading: false,
      lastError: (error as Error).message
    });
  }
});

// POST /payment/pix/webhook - Webhook para confirmação de PIX
server.post('/payment/pix/webhook', async (request, reply) => {
  const body = request.body as { transactionId: string };

  try {
    await paymentService.handlePixWebhook(body.transactionId);
    return reply.status(200).send({ success: true });
  } catch (error) {
    server.log.error({ error }, 'Erro ao processar webhook PIX');
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// ============================================================================
// RELATÓRIOS AVANÇADOS - Para Gestão e Contabilidade
// ============================================================================

// GET /reports/advanced/sales - Relatório de vendas por período
server.get('/reports/advanced/sales', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    startDate: string;
    endDate: string;
    format?: 'json' | 'csv' | 'pdf';
  };

  console.log('[Reports] Gerando relatório de vendas:', query);

  try {
    const startDate = new Date(query.startDate);
    const endDate = new Date(query.endDate);
    const format = query.format || 'json';

    if (format === 'json') {
      const data = await reportsAdvancedService.getSalesReport({ startDate, endDate });
      return reply.status(200).send(data);
    } else if (format === 'csv') {
      const filepath = await reportsAdvancedService.exportSalesReportCSV({ startDate, endDate });
      const filename = path.basename(filepath);
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      reply.header('Content-Type', 'text/csv');
      return reply.sendFile(filename);
    } else if (format === 'pdf') {
      const filepath = await reportsAdvancedService.exportSalesReportPDF({ startDate, endDate });
      const filename = path.basename(filepath);
      const fileStream = fs.createReadStream(filepath);
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      reply.header('Content-Type', 'application/pdf');
      return reply.send(fileStream);
    }
  } catch (error) {
    console.error('[Reports] Erro ao gerar relatório de vendas:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /reports/advanced/visitors-curve - Curva de visitantes por hora
server.get('/reports/advanced/visitors-curve', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    date: string;
    format?: 'json' | 'csv' | 'pdf';
  };

  console.log('[Reports] Gerando curva de visitantes:', query);

  try {
    const date = new Date(query.date);
    const format = query.format || 'json';

    if (format === 'json') {
      const data = await reportsAdvancedService.getVisitorsCurve(date);
      return reply.status(200).send(data);
    } else if (format === 'csv') {
      const filepath = await reportsAdvancedService.exportVisitorsCurveCSV(date);
      const filename = path.basename(filepath);
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      reply.header('Content-Type', 'text/csv');
      return reply.sendFile(filename);
    } else if (format === 'pdf') {
      const filepath = await reportsAdvancedService.exportVisitorsCurvePDF(date);
      const filename = path.basename(filepath);
      const fileStream = fs.createReadStream(filepath);
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      reply.header('Content-Type', 'application/pdf');
      return reply.send(fileStream);
    }
  } catch (error) {
    console.error('[Reports] Erro ao gerar curva de visitantes:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /reports/advanced/tax-summary - Resumo tributário mensal
server.get('/reports/advanced/tax-summary', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const query = request.query as {
    year: string;
    month: string;
    format?: 'json' | 'csv' | 'pdf';
  };

  console.log('[Reports] Gerando resumo tributário:', query);

  try {
    const year = parseInt(query.year);
    const month = parseInt(query.month);
    const format = query.format || 'json';

    console.log('[Reports] Params parsed:', { year, month, format });

    if (format === 'json') {
      const data = await reportsAdvancedService.getTaxSummary(year, month);
      return reply.status(200).send(data);
    } else if (format === 'csv') {
      const filepath = await reportsAdvancedService.exportTaxSummaryCSV(year, month);
      const filename = path.basename(filepath);
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      reply.header('Content-Type', 'text/csv');
      return reply.sendFile(filename);
    } else if (format === 'pdf') {
      console.log('[Reports] Iniciando geração de PDF...');
      const filepath = await reportsAdvancedService.exportTaxSummaryPDF(year, month);
      console.log('[Reports] PDF gerado em:', filepath);
      const filename = path.basename(filepath);
      const fileStream = fs.createReadStream(filepath);
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      reply.header('Content-Type', 'application/pdf');
      return reply.send(fileStream);
    }
  } catch (error) {
    console.error('[Reports] Erro ao gerar resumo tributário:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// ============================================================================
// ROTAS DE GERENCIAMENTO DE INGRESSOS
// ============================================================================

// GET /tickets/config - Lista todos os ingressos
server.get('/tickets/config', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const tickets = await ticketConfigService.getAllTickets();
    return reply.status(200).send(tickets);
  } catch (error) {
    console.error('[TicketConfig] Erro ao listar ingressos:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /tickets/config/:id - Busca ingresso por ID
server.get('/tickets/config/:id', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };

  try {
    const ticket = await ticketConfigService.getTicketById(id);
    
    if (!ticket) {
      return reply.status(404).send({ error: 'Ingresso não encontrado' });
    }

    return reply.status(200).send(ticket);
  } catch (error) {
    console.error('[TicketConfig] Erro ao buscar ingresso:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /tickets/config - Cria novo ingresso
server.post('/tickets/config', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const data = request.body as {
    name: string;
    description?: string;
    price: number;
    stock: number;
    ticketsPerUnit?: number;
  };

  try {
    const ticket = await ticketConfigService.createTicket(data);
    return reply.status(201).send(ticket);
  } catch (error) {
    console.error('[TicketConfig] Erro ao criar ingresso:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// PUT /tickets/config/:id - Atualiza ingresso
server.put('/tickets/config/:id', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const data = request.body as {
    name?: string;
    description?: string;
    price?: number;
    stock?: number;
    ticketsPerUnit?: number;
  };

  try {
    const ticket = await ticketConfigService.updateTicket(id, data);
    return reply.status(200).send(ticket);
  } catch (error) {
    console.error('[TicketConfig] Erro ao atualizar ingresso:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// DELETE /tickets/config/:id - Exclui ingresso
server.delete('/tickets/config/:id', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };

  try {
    await ticketConfigService.deleteTicket(id);
    return reply.status(204).send();
  } catch (error) {
    console.error('[TicketConfig] Erro ao excluir ingresso:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// PATCH /tickets/config/:id/stock - Ajusta estoque
server.patch('/tickets/config/:id/stock', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const { quantity } = request.body as { quantity: number };

  try {
    const ticket = await ticketConfigService.adjustStock(id, quantity);
    return reply.status(200).send(ticket);
  } catch (error) {
    console.error('[TicketConfig] Erro ao ajustar estoque:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// POST /tickets/config/:id/duplicate - Duplica ingresso
server.post('/tickets/config/:id/duplicate', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const { newName } = request.body as { newName: string };

  try {
    const ticket = await ticketConfigService.duplicateTicket(id, newName);
    return reply.status(201).send(ticket);
  } catch (error) {
    console.error('[TicketConfig] Erro ao duplicar ingresso:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// GET /api/public/tickets - Lista ingressos disponíveis (PÚBLICO)
server.get('/api/public/tickets', async (request, reply) => {
  try {
    const tickets = await prisma.ticket.findMany({
      where: { stock: { gt: 0 } },
      orderBy: { name: 'asc' },
    });
    return reply.status(200).send(tickets);
  } catch (error) {
    console.error('[Public API] Erro ao listar ingressos:', error);
    return reply.status(500).send({ error: 'Erro ao carregar ingressos' });
  }
});

// ============================================================================
// ROTAS DE MONITORAMENTO DE FILAS (BULLMQ)
// ============================================================================

// GET /queues/health - Status de saúde de todas as filas
server.get('/queues/health', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const health = await queuesMonitorService.getAllQueuesHealth();
    return reply.status(200).send(health);
  } catch (error) {
    console.error('[Queues] Erro ao obter saúde das filas:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /queues/metrics - Métricas detalhadas de todas as filas
server.get('/queues/metrics', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const metrics = await queuesMonitorService.getAllQueuesMetrics();
    return reply.status(200).send(metrics);
  } catch (error) {
    console.error('[Queues] Erro ao obter métricas das filas:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// GET /queues/:name/failed - Lista jobs falhados de uma fila
server.get('/queues/:name/failed', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { name } = request.params as { name: string };
  const { limit } = request.query as { limit?: string };

  try {
    const failedJobs = await queuesMonitorService.getFailedJobs(name, limit ? parseInt(limit) : 10);
    return reply.status(200).send(failedJobs);
  } catch (error) {
    console.error('[Queues] Erro ao obter jobs falhados:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /queues/:name/retry/:jobId - Reprocessa um job falhado
server.post('/queues/:name/retry/:jobId', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { name, jobId } = request.params as { name: string; jobId: string };

  try {
    await queuesMonitorService.retryFailedJob(name, jobId);
    return reply.status(200).send({ message: 'Job reenviado para processamento' });
  } catch (error) {
    console.error('[Queues] Erro ao reprocessar job:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// DELETE /queues/:name/failed - Limpa todos os jobs falhados de uma fila
server.delete('/queues/:name/failed', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { name } = request.params as { name: string };

  try {
    await queuesMonitorService.clearFailedJobs(name);
    return reply.status(200).send({ message: 'Jobs falhados removidos' });
  } catch (error) {
    console.error('[Queues] Erro ao limpar jobs falhados:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// POST /queues/:name/pause - Pausa uma fila
server.post('/queues/:name/pause', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { name } = request.params as { name: string };

  try {
    await queuesMonitorService.pauseQueue(name);
    return reply.status(200).send({ message: `Fila "${name}" pausada` });
  } catch (error) {
    console.error('[Queues] Erro ao pausar fila:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// POST /queues/:name/resume - Retoma uma fila pausada
server.post('/queues/:name/resume', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { name } = request.params as { name: string };

  try {
    await queuesMonitorService.resumeQueue(name);
    return reply.status(200).send({ message: `Fila "${name}" retomada` });
  } catch (error) {
    console.error('[Queues] Erro ao retomar fila:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// GET /queues/redis/info - Informações do Redis
server.get('/queues/redis/info', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const redisInfo = await queuesMonitorService.getRedisInfo();
    return reply.status(200).send(redisInfo);
  } catch (error) {
    console.error('[Queues] Erro ao obter info do Redis:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// ============================================================================
// API PÚBLICA - E-COMMERCE (SEM AUTENTICAÇÃO JWT, USA API KEY)
// ============================================================================

// POST /api/public/tickets/purchase - Compra externa de ingressos
server.post('/api/public/tickets/purchase', async (request, reply) => {
  const data = request.body as {
    apiKey: string;
    customerName: string;
    customerEmail: string;
    customerPhone?: string;
    customerDocument?: string;
    items: Array<{ ticketId: string; quantity: number }>;
    paymentMethod: 'PIX' | 'CREDIT' | 'DEBIT';
    transactionId?: string;
    metadata?: Record<string, any>;
  };

  console.log('[API Public] Requisição de compra externa recebida');

  try {
    const response = await ecommerceService.createPublicOrder(data);
    return reply.status(201).send(response);
  } catch (error) {
    console.error('[API Public] Erro ao processar compra:', error);
    return reply.status(400).send({
      success: false,
      error: (error as Error).message,
    });
  }
});

// POST /api/webhooks/payment - Webhook para confirmação de pagamento
server.post('/api/webhooks/payment', async (request, reply) => {
  const data = request.body as {
    orderId: string;
    status: 'approved' | 'rejected' | 'pending';
    transactionId: string;
    paymentMethod: string;
    amount: number;
    metadata?: Record<string, any>;
  };

  console.log('[Webhook] Confirmação de pagamento recebida:', data);

  try {
    // Buscar pedido
    const order = await prisma.order.findUnique({
      where: { id: data.orderId },
    });

    if (!order) {
      return reply.status(404).send({ error: 'Pedido não encontrado' });
    }

    if (data.status === 'approved') {
      // Atualizar status do pedido para PAID
      await prisma.order.update({
        where: { id: data.orderId },
        data: { status: 'PAID' },
      });

      // Criar/atualizar transação
      await prisma.transaction.create({
        data: {
          orderId: data.orderId,
          paymentMethod: data.paymentMethod,
          amount: data.amount,
          status: 'approved',
          fiscalData: data.metadata || {},
        },
      });

      return reply.status(200).send({ success: true, message: 'Pagamento confirmado' });
    } else if (data.status === 'rejected') {
      // Cancelar pedido
      await prisma.order.update({
        where: { id: data.orderId },
        data: { status: 'CANCELED', cancelReason: 'Pagamento rejeitado' },
      });

      return reply.status(200).send({ success: true, message: 'Pedido cancelado' });
    }

    return reply.status(200).send({ success: true, message: 'Status registrado' });
  } catch (error) {
    console.error('[Webhook] Erro ao processar webhook:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// ============================================================================
// AUTENTICAÇÃO DE CLIENTES (E-COMMERCE) - TEMPORARIAMENTE DESABILITADO
// ============================================================================
/*
// POST /api/customers/register - Registrar novo cliente
server.post('/api/customers/register', async (request, reply) => {
  const data = request.body as {
    email: string;
    password: string;
    name: string;
    phone?: string;
    document?: string;
  };

  try {
    const customer = await CustomerAuthService.register(data);
    const token = generateCustomerToken({
      customerId: customer.id,
      email: customer.email,
      name: customer.name,
    });

    return reply.status(201).send({
      success: true,
      customer,
      token,
    });
  } catch (error) {
    console.error('[Customer Auth] Erro no registro:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// POST /api/customers/login - Login de cliente
server.post('/api/customers/login', async (request, reply) => {
  const data = request.body as {
    email: string;
    password: string;
  };

  try {
    const customer = await CustomerAuthService.login(data.email, data.password);
    const token = generateCustomerToken({
      customerId: customer.id,
      email: customer.email,
      name: customer.name,
    });

    return reply.status(200).send({
      success: true,
      customer,
      token,
    });
  } catch (error) {
    console.error('[Customer Auth] Erro no login:', error);
    return reply.status(401).send({ error: (error as Error).message });
  }
});

// POST /api/customers/forgot-password - Solicitar recuperação de senha
server.post('/api/customers/forgot-password', async (request, reply) => {
  const data = request.body as { email: string };

  try {
    await CustomerAuthService.requestPasswordReset(data.email);
    return reply.status(200).send({
      success: true,
      message: 'Se o email existir, você receberá instruções para recuperação.',
    });
  } catch (error) {
    console.error('[Customer Auth] Erro na recuperação:', error);
    return reply.status(500).send({ error: 'Erro ao processar solicitação' });
  }
});

// POST /api/customers/reset-password - Resetar senha com token
server.post('/api/customers/reset-password', async (request, reply) => {
  const data = request.body as {
    token: string;
    newPassword: string;
  };

  try {
    await CustomerAuthService.resetPassword(data.token, data.newPassword);
    return reply.status(200).send({
      success: true,
      message: 'Senha redefinida com sucesso',
    });
  } catch (error) {
    console.error('[Customer Auth] Erro ao resetar senha:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// GET /api/customers/profile - Buscar perfil do cliente (autenticado)
server.get('/api/customers/profile', { preHandler: [authenticateCustomer] }, async (request, reply) => {
  const customer = (request as any).customer;

  try {
    const profile = await CustomerAuthService.getProfile(customer.customerId);
    return reply.status(200).send(profile);
  } catch (error) {
    console.error('[Customer Auth] Erro ao buscar perfil:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// PUT /api/customers/profile - Atualizar perfil do cliente (autenticado)
server.put('/api/customers/profile', { preHandler: [authenticateCustomer] }, async (request, reply) => {
  const customer = (request as any).customer;
  const data = request.body as {
    name?: string;
    phone?: string;
    document?: string;
    dateOfBirth?: string;
  };

  try {
    const updated = await CustomerAuthService.updateProfile(customer.customerId, {
      ...data,
      dateOfBirth: data.dateOfBirth ? new Date(data.dateOfBirth) : undefined,
    });

    return reply.status(200).send(updated);
  } catch (error) {
    console.error('[Customer Auth] Erro ao atualizar perfil:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});
*/

// ============================================================================
// GERENCIAMENTO DE API KEYS (SOMENTE ADMIN)
// ============================================================================

// GET /api/keys - Listar todas as API Keys
server.get('/api/keys', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  try {
    const keys = await ecommerceService.listApiKeys();
    return reply.status(200).send(keys);
  } catch (error) {
    console.error('[API Keys] Erro ao listar chaves:', error);
    return reply.status(500).send({ error: (error as Error).message });
  }
});

// POST /api/keys - Criar nova API Key
server.post('/api/keys', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { name, description } = request.body as { name: string; description?: string };
  const user = (request as any).user;

  try {
    const key = await ecommerceService.generateApiKey(name, user.email, description);
    return reply.status(201).send({ key, message: 'API Key criada com sucesso' });
  } catch (error) {
    console.error('[API Keys] Erro ao criar chave:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// PATCH /api/keys/:id/revoke - Revogar API Key
server.patch('/api/keys/:id/revoke', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };

  try {
    await ecommerceService.revokeApiKey(id);
    return reply.status(200).send({ message: 'API Key revogada' });
  } catch (error) {
    console.error('[API Keys] Erro ao revogar chave:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// PATCH /api/keys/:id/activate - Ativar API Key
server.patch('/api/keys/:id/activate', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };

  try {
    await ecommerceService.activateApiKey(id);
    return reply.status(200).send({ message: 'API Key ativada' });
  } catch (error) {
    console.error('[API Keys] Erro ao ativar chave:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// PATCH /api/keys/:id/rate-limit - Atualizar rate limit
server.patch('/api/keys/:id/rate-limit', { preHandler: [authenticateToken, requireAdmin] }, async (request, reply) => {
  const { id } = request.params as { id: string };
  const { rateLimit } = request.body as { rateLimit: number };

  try {
    await ecommerceService.updateRateLimit(id, rateLimit);
    return reply.status(200).send({ message: 'Rate limit atualizado' });
  } catch (error) {
    console.error('[API Keys] Erro ao atualizar rate limit:', error);
    return reply.status(400).send({ error: (error as Error).message });
  }
});

// DEBUG: Endpoint para verificar vendas online
server.get('/debug/orders', async (request, reply) => {
  try {
    const ecommerceUser = await prisma.user.findUnique({
      where: { email: 'ecommerce@aquaticket.com' },
      select: { id: true, name: true, email: true }
    });

    const allOrders = await prisma.order.findMany({
      include: {
        User: {
          select: { id: true, name: true, email: true }
        },
        OrderItem: {
          include: {
            Ticket: true
          }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: 10
    });

    return reply.status(200).send({
      ecommerceUser,
      totalOrders: allOrders.length,
      orders: allOrders
    });
  } catch (error) {
    return reply.status(500).send({ error: (error as Error).message });
  }
});


const start = async () => {
  try {
    await server.listen({ port: 3000 });
    server.log.info(`Servidor escutando na porta 3000`);
  } catch (err) {
    server.log.error(err);
    process.exit(1);
  }
};

start();
