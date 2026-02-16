import { FastifyInstance } from 'fastify';
import { EcommerceService } from '../services/EcommerceService';
import { CustomerAuthService } from '../services/CustomerAuthService';
import { authenticateCustomer } from '../middleware/customerAuth';

/**
 * Rotas públicas da API do Site Público
 * Prefixo: /api/public
 */
export async function publicRoutes(server: FastifyInstance) {
  
  // ==================== INGRESSOS ====================
  
  /**
   * GET /api/public/tickets
   * Lista todos os ingressos disponíveis para venda
   */
  server.get('/api/public/tickets', async (request, reply) => {
    try {
      const tickets = await EcommerceService.listAvailableTickets();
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

      const result = await CustomerAuthService.register({
        name,
        email,
        password,
        phone,
        document
      });

      return reply.status(201).send(result);
    } catch (error) {
      server.log.error(error);
      
      if (error instanceof Error) {
        if (error.message.includes('já existe')) {
          return reply.status(409).send({ error: error.message });
        }
      }
      
      return reply.status(500).send({ error: 'Erro ao criar conta' });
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
        if (error.message.includes('não encontrado') || error.message.includes('incorreta')) {
          return reply.status(401).send({ error: 'Email ou senha incorretos' });
        }
        if (error.message.includes('inativa')) {
          return reply.status(403).send({ error: error.message });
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
      paymentMethod: 'PIX' | 'CREDIT_CARD';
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
      const customerId = request.customer.customerId;
      const { tickets, paymentMethod, customerData } = request.body;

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
        const customer = await CustomerAuthService.getProfile(customerId);
        finalCustomerData = {
          name: customer.name,
          email: customer.email,
          phone: customer.phone || '',
          document: customer.document
        };
      }

      // Criar uma API Key temporária para a compra (ou usar a do cliente)
      const apiKey = 'customer_purchase_' + customerId;

      const result = await EcommerceService.createPurchase({
        apiKey,
        tickets,
        paymentMethod,
        customerName: finalCustomerData.name,
        customerEmail: finalCustomerData.email,
        customerPhone: finalCustomerData.phone,
        customerDocument: finalCustomerData.document,
        metadata: { customerId }
      });

      return reply.status(201).send(result);
    } catch (error) {
      server.log.error(error);
      
      if (error instanceof Error) {
        if (error.message.includes('estoque')) {
          return reply.status(400).send({ error: error.message });
        }
      }
      
      return reply.status(500).send({ error: 'Erro ao processar compra' });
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
      const customerId = request.customer.customerId;
      
      const orders = await server.prisma.customerOrder.findMany({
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
      const customerId = request.customer.customerId;
      const { id } = request.params;

      const order = await server.prisma.customerOrder.findFirst({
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
      const customerId = request.customer.customerId;
      const { id } = request.params;

      // Verificar se o pedido pertence ao cliente
      const order = await server.prisma.customerOrder.findFirst({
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
              }
            }
          }
        }
      });

      if (!order) {
        return reply.status(404).send({ error: 'Pedido não encontrado' });
      }

      // TODO: Gerar PDF com os ingressos
      // Por enquanto, retornar dados dos ingressos
      const tickets = order.Order.OrderItem.flatMap(item => 
        item.TicketInstance.map(instance => ({
          name: item.Ticket?.name,
          qrCode: instance.qrCode,
          status: instance.status
        }))
      );

      return reply.send({ tickets });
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
