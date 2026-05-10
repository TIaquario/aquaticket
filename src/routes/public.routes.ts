import { FastifyInstance, FastifyRequest } from 'fastify';
import { PrismaClient } from '@prisma/client';
import { EcommerceService } from '../services/EcommerceService';
import { CustomerAuthService } from '../services/CustomerAuthService';
import { authenticateCustomer } from '../middleware/customerAuth';
import { PublicSiteThemeService } from '../services/PublicSiteThemeService';
import { SettingsService } from '../services/SettingsService';
import { PublicSiteThemeAnalyticsService } from '../services/PublicSiteThemeAnalyticsService';

const prisma = new PrismaClient();

// Extensões de tipo para Fastify
declare module 'fastify' {
  interface FastifyRequest {
    customer?: { customerId: string; email: string };
  }
}

/**
 * Rotas públicas da API do Site Público
 * Prefixo: /api/public
 */
export async function publicRoutes(server: FastifyInstance) {
  const normalizePaymentMethod = (raw: string): 'PIX' | 'CREDITO' | 'DEBITO' | null => {
    const value = String(raw || '').trim().toUpperCase();
    if (value === 'PIX') return 'PIX';
    if (value === 'CREDIT' || value === 'CREDITO' || value === 'CREDIT_CARD') return 'CREDITO';
    if (value === 'DEBIT' || value === 'DEBITO') return 'DEBITO';
    return null;
  };

  const getEnabledSiteMethods = async (): Promise<Array<'PIX' | 'CREDITO' | 'DEBITO'>> => {
    const settings = await SettingsService.getOperationalSettings();
    const configured = Array.isArray((settings as any).sitePaymentMethodsEnabled)
      ? (settings as any).sitePaymentMethodsEnabled
      : ['PIX', 'CREDITO', 'DEBITO'];
    const normalized = configured
      .map((entry: string) => normalizePaymentMethod(entry))
      .filter((entry: 'PIX' | 'CREDITO' | 'DEBITO' | null): entry is 'PIX' | 'CREDITO' | 'DEBITO' => !!entry);
    return normalized.length > 0 ? Array.from(new Set(normalized)) : ['PIX', 'CREDITO', 'DEBITO'];
  };

  server.get('/api/public/site-theme', async (_request, reply) => {
    try {
      const theme = await PublicSiteThemeService.getTheme();
      return reply.send(theme);
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao carregar tema do site publico' });
    }
  });

  server.post('/api/public/theme-analytics', async (request, reply) => {
    try {
      const body = request.body as { eventType?: string; variantId?: string };
      const eventType = String(body?.eventType || '').trim();
      if (!eventType) {
        return reply.status(400).send({ error: 'eventType obrigatorio' });
      }
      await PublicSiteThemeAnalyticsService.track(eventType, String(body?.variantId || 'control'));
      return reply.send({ ok: true });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao registrar analytics do tema' });
    }
  });

  server.get<{ Querystring: { date?: string } }>('/api/public/operational-status', async (request, reply) => {
    try {
      const queryDate = request.query?.date;
      let status;
      if (queryDate) {
        const dateRaw = String(queryDate).trim();
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) {
          return reply.status(400).send({ error: 'Parametro "date" invalido. Use YYYY-MM-DD.' });
        }
        const [year, month, day] = dateRaw.split('-').map((v) => Number(v));
        const at = new Date(year, month - 1, day, 12, 0, 0, 0);
        if (
          Number.isNaN(at.getTime()) ||
          at.getFullYear() !== year ||
          at.getMonth() !== month - 1 ||
          at.getDate() !== day
        ) {
          return reply.status(400).send({ error: 'Parametro "date" invalido. Use uma data real no formato YYYY-MM-DD.' });
        }
        status = await EcommerceService.getPublicVisitDateStatus(at);
      } else {
        status = await EcommerceService.getPublicSalesStatusNow();
      }
      const sitePaymentMethodsEnabled = await getEnabledSiteMethods();
      const dateConstraints = await EcommerceService.getPublicDateConstraints();
      return reply.send({ ...status, sitePaymentMethodsEnabled, dateConstraints });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({
        isOpen: false,
        reason: 'SITE_DISABLED',
        message: 'Nao foi possivel verificar disponibilidade de vendas online.',
        sitePaymentMethodsEnabled: ['PIX', 'CREDITO', 'DEBITO'],
        dateConstraints: {
          minDate: new Date().toISOString().slice(0, 10),
          maxDate: null,
          openWeekDays: [0, 1, 2, 3, 4, 5, 6],
          blockedDates: [],
        },
      });
    }
  });
  
  // ==================== INGRESSOS ====================
  
  /**
   * GET /api/public/tickets
   * Lista todos os ingressos disponíveis para venda
   */
  server.get<{ Querystring: { date?: string } }>('/api/public/tickets', async (request, reply) => {
    try {
      const queryDate = request.query?.date ? String(request.query.date).trim() : '';
      const tickets = await EcommerceService.listAvailableTickets(queryDate || undefined);
      return reply.send(tickets);
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ 
        error: 'Erro ao listar ingressos',
        message: error instanceof Error ? error.message : 'Erro desconhecido'
      });
    }
  });

  /**
   * GET /api/public/tickets/:id
   * Busca detalhes de um ingresso específico
   */
  server.get<{ Params: { id: string } }>('/api/public/tickets/:id', async (request, reply) => {
    try {
      const { id } = request.params;
      const ticket = await EcommerceService.getTicketDetails(id);
      
      if (!ticket) {
        return reply.status(404).send({ error: 'Ingresso não encontrado' });
      }
      
      return reply.send(ticket);
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao buscar ingresso' });
    }
  });

  // ==================== AUTENTICAÇÃO ====================

  /**
   * POST /api/public/auth/register
   * Registro de novo cliente
   */
  server.post<{
    Body: {
      name: string;
      email: string;
      password: string;
      phone?: string;
      document?: string;
    }
  }>('/api/public/auth/register', async (request, reply) => {
    try {
      const { name, email, password, phone, document } = request.body;

      server.log.info({ name, email, phone, document }, 'Tentativa de registro');

      // Validações
      if (!name || !email || !password) {
        return reply.status(400).send({ 
          error: 'Campos obrigatórios faltando',
          required: ['name', 'email', 'password']
        });
      }

      if (password.length < 6) {
        return reply.status(400).send({ 
          error: 'Senha deve ter no mínimo 6 caracteres' 
        });
      }

      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        return reply.status(400).send({ error: 'Email inválido' });
      }

      server.log.info('Chamando CustomerAuthService.register');
      const result = await CustomerAuthService.register({
        name,
        email,
        password,
        phone,
        document
      });

      server.log.info({ customerId: result.customer.id }, 'Registro bem-sucedido');

      return reply.status(201).send(result);
    } catch (error) {
      server.log.error({ error, message: error instanceof Error ? error.message : 'Unknown', stack: error instanceof Error ? error.stack : undefined }, 'Erro ao criar conta');
      
      if (error instanceof Error) {
        if (error.message.includes('já existe') || error.message.includes('já cadastrado')) {
          return reply.status(409).send({ error: error.message });
        }
      }
      
      return reply.status(500).send({ 
        error: 'Erro ao criar conta',
        message: error instanceof Error ? error.message : 'Erro desconhecido'
      });
    }
  });

  /**
   * POST /api/public/auth/login
   * Login de cliente
   */
  server.post<{
    Body: {
      email: string;
      password: string;
    }
  }>('/api/public/auth/login', async (request, reply) => {
    try {
      const { email, password } = request.body;

      if (!email || !password) {
        return reply.status(400).send({ 
          error: 'Email e senha são obrigatórios' 
        });
      }

      const result = await CustomerAuthService.login(email, password);
      return reply.send(result);
    } catch (error) {
      server.log.error(error);
      
      if (error instanceof Error) {
        const message = error.message.toLowerCase();
        if (
          message.includes('invalid_credentials') ||
          message.includes('email ou senha') ||
          message.includes('inval') ||
          message.includes('incorret') ||
          message.includes('nao encontrado')
        ) {
          return reply.status(401).send({ error: 'Email ou senha incorretos' });
        }
        if (message.includes('account_inactive') || message.includes('inativ') || message.includes('desativad')) {
          return reply.status(403).send({ error: 'Conta desativada. Entre em contato com o suporte.' });
        }
      }
      
      return reply.status(500).send({ error: 'Erro ao fazer login' });
    }
  });

  /**
   * POST /api/public/auth/forgot-password
   * Solicitar recuperação de senha
   */
  server.post<{
    Body: {
      email: string;
    }
  }>('/api/public/auth/forgot-password', async (request, reply) => {
    try {
      const { email } = request.body;

      if (!email) {
        return reply.status(400).send({ error: 'Email é obrigatório' });
      }

      await CustomerAuthService.requestPasswordReset(email);
      
      // Sempre retorna sucesso para não expor se email existe
      return reply.send({ 
        message: 'Se o email existir, você receberá instruções para redefinir sua senha' 
      });
    } catch (error) {
      server.log.error(error);
      // Sempre retorna sucesso para segurança
      return reply.send({ 
        message: 'Se o email existir, você receberá instruções para redefinir sua senha' 
      });
    }
  });

  /**
   * POST /api/public/auth/reset-password
   * Redefinir senha com token
   */
  server.post<{
    Body: {
      token: string;
      newPassword: string;
    }
  }>('/api/public/auth/reset-password', async (request, reply) => {
    try {
      const { token, newPassword } = request.body;

      if (!token || !newPassword) {
        return reply.status(400).send({ 
          error: 'Token e nova senha são obrigatórios' 
        });
      }

      if (newPassword.length < 6) {
        return reply.status(400).send({ 
          error: 'Senha deve ter no mínimo 6 caracteres' 
        });
      }

      await CustomerAuthService.resetPassword(token, newPassword);
      
      return reply.send({ 
        message: 'Senha redefinida com sucesso' 
      });
    } catch (error) {
      server.log.error(error);
      
      if (error instanceof Error) {
        if (error.message.includes('inválido') || error.message.includes('expirado')) {
          return reply.status(400).send({ error: error.message });
        }
      }
      
      return reply.status(500).send({ error: 'Erro ao redefinir senha' });
    }
  });

  // ==================== PERFIL (PROTEGIDO) ====================

  /**
   * GET /api/public/profile
   * Buscar perfil do cliente autenticado
   */
  server.get('/api/public/profile', {
    preHandler: authenticateCustomer
  }, async (request, reply) => {
    try {
      if (!request.customer) {
        return reply.status(401).send({ error: 'Não autenticado' });
      }
      
      const customerId = request.customer.customerId;
      const profile = await CustomerAuthService.getProfile(customerId);
      
      return reply.send(profile);
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao buscar perfil' });
    }
  });

  /**
   * PUT /api/public/profile
   * Atualizar perfil do cliente
   */
  server.put<{
    Body: {
      name?: string;
      phone?: string;
      document?: string;
    }
  }>('/api/public/profile', {
    preHandler: authenticateCustomer
  }, async (request, reply) => {
    try {
      if (!request.customer) {
        return reply.status(401).send({ error: 'Não autenticado' });
      }
      
      const customerId = request.customer.customerId;
      const data = request.body;

      const updated = await CustomerAuthService.updateProfile(customerId, data);
      
      return reply.send(updated);
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao atualizar perfil' });
    }
  });

  // ==================== COMPRAS ====================

  /**
   * POST /api/public/purchase
   * Realizar compra de ingressos (cliente autenticado)
   */
  server.post<{
    Body: {
      tickets: Array<{ ticketId: string; quantity: number }>;
      paymentMethod: 'PIX' | 'CREDIT' | 'DEBIT' | 'CREDITO' | 'DEBITO' | 'CREDIT_CARD';
      visitDate?: string;
      customerData?: {
        name: string;
        email: string;
        phone: string;
        document?: string;
      };
    }
  }>('/api/public/purchase', {
    preHandler: authenticateCustomer
  }, async (request, reply) => {
    try {
      server.log.info('=== Iniciando compra ===');
      
      if (!request.customer) {
        return reply.status(401).send({ error: 'Não autenticado' });
      }
      
      const customerId = request.customer.customerId;
      const { tickets, paymentMethod, customerData, visitDate } = request.body;

      server.log.info({ customerId, tickets, paymentMethod, hasCustomerData: !!customerData }, 'Dados da compra');

      // Validações
      if (!tickets || tickets.length === 0) {
        return reply.status(400).send({ 
          error: 'Nenhum ingresso selecionado' 
        });
      }

      if (!paymentMethod) {
        return reply.status(400).send({ 
          error: 'Método de pagamento é obrigatório' 
        });
      }

      // Buscar dados do cliente se não fornecidos
      let finalCustomerData = customerData;
      if (!customerData) {
        server.log.info('Buscando dados do cliente...');
        const customer = await CustomerAuthService.getProfile(customerId);
        server.log.info({ customer }, 'Cliente encontrado');
        
        finalCustomerData = {
          name: customer.name,
          email: customer.email,
          phone: customer.phone || '',
          document: customer.document || undefined
        };
      }

      if (!finalCustomerData) {
        return reply.status(400).send({ 
          error: 'Dados do cliente são obrigatórios' 
        });
      }

      await EcommerceService.assertVisitDateOrThrow(visitDate || null);

      // Prioriza API Key enviada no header; fallback apenas por variavel de ambiente.
      const headerApiKey = request.headers['x-api-key'];
      const apiKey =
        (typeof headerApiKey === 'string' ? headerApiKey.trim() : '') ||
        process.env.SITE_PUBLIC_API_KEY?.trim() ||
        '';

      if (!apiKey) {
        return reply.status(503).send({
          error: 'SITE_PUBLIC_API_KEY não configurada no servidor.',
        });
      }

      server.log.info({ apiKey, finalCustomerData }, 'Chamando EcommerceService.createPurchase');
      
      const rawMethod = String(paymentMethod || '').trim().toUpperCase();
      const normalizedForValidation = normalizePaymentMethod(rawMethod);
      if (!normalizedForValidation) {
        return reply.status(400).send({ error: 'Metodo de pagamento invalido. Use PIX, CREDIT ou DEBIT.' });
      }
      const enabledMethods = await getEnabledSiteMethods();
      if (!enabledMethods.includes(normalizedForValidation)) {
        return reply.status(400).send({ error: 'Metodo de pagamento desabilitado para o site publico.' });
      }
      const normalizedPaymentMethod =
        rawMethod === 'CREDIT_CARD' || rawMethod === 'CREDIT' || rawMethod === 'CREDITO'
          ? 'CREDIT'
          : rawMethod === 'DEBIT' || rawMethod === 'DEBITO'
          ? 'DEBIT'
          : 'PIX';

      const result = await EcommerceService.createPurchase({
        apiKey,
        tickets,
        paymentMethod: normalizedPaymentMethod,
        customerName: finalCustomerData.name,
        customerEmail: finalCustomerData.email,
        customerPhone: finalCustomerData.phone,
        customerDocument: finalCustomerData.document,
        metadata: { customerId, visitDate: visitDate || null }
      });

      server.log.info({ orderId: result.orderId }, 'Compra concluída com sucesso');

      return reply.status(201).send(result);
    } catch (error) {
      server.log.error({ error, message: error instanceof Error ? error.message : 'Unknown', stack: error instanceof Error ? error.stack : undefined }, 'ERRO na compra');
      
      if (error instanceof Error) {
        const message = error.message.toLowerCase();
        if (
          message.includes('estoque') ||
          message.includes('quantidade') ||
          message.includes('obrigator') ||
          message.includes('nao encontrado') ||
          message.includes('não encontrado') ||
          message.includes('nao disponivel') ||
          message.includes('não disponivel') ||
          message.includes('venda') ||
          message.includes('inativ') ||
          message.includes('invalid') ||
          message.includes('falha')
        ) {
          return reply.status(400).send({ error: error.message });
        }
      }
      
      return reply.status(500).send({
        error: 'Erro ao processar compra',
        details: error instanceof Error ? error.message : 'Erro desconhecido',
      });
    }
  });

  /**
   * GET /api/public/orders
   * Listar pedidos do cliente autenticado
   */
  server.get('/api/public/orders', {
    preHandler: authenticateCustomer
  }, async (request, reply) => {
    try {
      if (!request.customer) {
        return reply.status(401).send({ error: 'Não autenticado' });
      }
      
      const customerId = request.customer.customerId;
      
      const orders = await prisma.customerOrder.findMany({
        where: { customerId },
        include: {
          Order: {
            include: {
              OrderItem: {
                include: {
                  Ticket: true,
                  TicketInstance: true
                }
              },
              Transaction: true
            }
          }
        },
        orderBy: { createdAt: 'desc' }
      });

      return reply.send(orders);
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao buscar pedidos' });
    }
  });

  /**
   * GET /api/public/orders/:id
   * Buscar detalhes de um pedido específico
   */
  server.get<{ Params: { id: string } }>('/api/public/orders/:id', {
    preHandler: authenticateCustomer
  }, async (request, reply) => {
    try {
      if (!request.customer) {
        return reply.status(401).send({ error: 'Não autenticado' });
      }
      
      const customerId = request.customer.customerId;
      const { id } = request.params;

      const order = await prisma.customerOrder.findFirst({
        where: { 
          orderId: id,
          customerId 
        },
        include: {
          Order: {
            include: {
              OrderItem: {
                include: {
                  Ticket: true,
                  TicketInstance: true
                }
              },
              Transaction: true
            }
          }
        }
      });

      if (!order) {
        return reply.status(404).send({ error: 'Pedido não encontrado' });
      }

      return reply.send(order);
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao buscar pedido' });
    }
  });

  /**
   * GET /api/public/orders/:id/tickets
   * Baixar PDF dos ingressos de um pedido
   */
  server.get<{ Params: { id: string } }>('/api/public/orders/:id/tickets', {
    preHandler: authenticateCustomer
  }, async (request, reply) => {
    try {
      if (!request.customer) {
        return reply.status(401).send({ error: 'Não autenticado' });
      }
      
      const customerId = request.customer.customerId;
      const { id } = request.params;

      // Verificar se o pedido pertence ao cliente
      const order = await prisma.customerOrder.findFirst({
        where: { 
          orderId: id,
          customerId 
        },
        include: {
          Order: {
            include: {
              OrderItem: {
                include: {
                  Ticket: true,
                  TicketInstance: true
                }
              },
              Transaction: true,
            }
          }
        }
      });

      if (!order) {
        return reply.status(404).send({ error: 'Pedido não encontrado' });
      }

      // Retornar o pedido completo com todos os dados
      return reply.send({ Order: order.Order });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao buscar ingressos' });
    }
  });

  // ==================== INFORMAÇÕES GERAIS ====================

  /**
   * GET /api/public/info
   * Informações gerais do aquário
   */
  server.get('/api/public/info', async (request, reply) => {
    return reply.send({
      name: 'Aquário de Ubatuba',
      description: 'O maior aquário da América Latina',
      address: {
        street: 'Rua Guarani, 859',
        city: 'Ubatuba',
        state: 'SP',
        zipCode: '11680-000'
      },
      contact: {
        phone: '(12) 3833-5000',
        email: 'contato@aquariodeubatuba.com.br',
        website: 'https://aquariodeubatuba.com.br'
      },
      hours: {
        weekdays: '10:00 - 18:00',
        weekends: '09:00 - 19:00'
      },
      social: {
        facebook: 'aquariodeubatuba',
        instagram: '@aquariodeubatuba',
        youtube: 'aquariodeubatuba'
      }
    });
  });

  /**
   * GET /api/public/health
   * Health check da API pública
   */
  server.get('/api/public/health', async (request, reply) => {
    return reply.send({ 
      status: 'ok',
      timestamp: new Date().toISOString(),
      service: 'aquaticket-public-api',
      version: '1.0.0'
    });
  });
}
