import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { EmailService } from './EmailService';

const prisma = new PrismaClient();
const emailService = new EmailService();

export class CustomerAuthService {
  /**
   * Registrar novo cliente
   */
  static async register(data: {
    email: string;
    password: string;
    name: string;
    phone?: string;
    document?: string;
  }) {
    // Verificar se email já existe
    const existing = await prisma.customer.findUnique({
      where: { email: data.email },
    });

    if (existing) {
      throw new Error('Email já cadastrado');
    }

    // Hash da senha
    const passwordHash = await bcrypt.hash(data.password, 10);

    // Criar cliente
    const customer = await prisma.customer.create({
      data: {
        email: data.email,
        passwordHash,
        name: data.name,
        phone: data.phone,
        document: data.document,
      },
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        document: true,
        emailVerified: true,
        loyaltyPoints: true,
        createdAt: true,
      },
    });

    // Enviar email de boas-vindas
    await this.sendWelcomeEmail(customer.email, customer.name);

    return customer;
  }

  /**
   * Login de cliente
   */
  static async login(email: string, password: string) {
    const customer = await prisma.customer.findUnique({
      where: { email },
    });

    if (!customer) {
      throw new Error('Email ou senha inválidos');
    }

    if (!customer.isActive) {
      throw new Error('Conta desativada. Entre em contato com o suporte.');
    }

    // Verificar senha
    const validPassword = await bcrypt.compare(password, customer.passwordHash);
    if (!validPassword) {
      throw new Error('Email ou senha inválidos');
    }

    // Atualizar último login
    await prisma.customer.update({
      where: { id: customer.id },
      data: { lastLoginAt: new Date() },
    });

    return {
      id: customer.id,
      email: customer.email,
      name: customer.name,
      phone: customer.phone,
      document: customer.document,
      emailVerified: customer.emailVerified,
      loyaltyPoints: customer.loyaltyPoints,
      totalSpent: customer.totalSpent,
    };
  }

  /**
   * Solicitar recuperação de senha
   */
  static async requestPasswordReset(email: string) {
    const customer = await prisma.customer.findUnique({
      where: { email },
    });

    if (!customer) {
      // Não revelar se o email existe ou não por segurança
      return { success: true };
    }

    // Gerar token único
    const resetToken = crypto.randomBytes(32).toString('hex');
    const expiry = new Date();
    expiry.setHours(expiry.getHours() + 2); // Expira em 2 horas

    await prisma.customer.update({
      where: { id: customer.id },
      data: {
        resetPasswordToken: resetToken,
        resetPasswordExpiry: expiry,
      },
    });

    // Enviar email com link
    await this.sendPasswordResetEmail(email, customer.name, resetToken);

    return { success: true };
  }

  /**
   * Resetar senha
   */
  static async resetPassword(token: string, newPassword: string) {
    const customer = await prisma.customer.findUnique({
      where: { resetPasswordToken: token },
    });

    if (!customer) {
      throw new Error('Token inválido ou expirado');
    }

    if (customer.resetPasswordExpiry && customer.resetPasswordExpiry < new Date()) {
      throw new Error('Token expirado');
    }

    // Atualizar senha
    const passwordHash = await bcrypt.hash(newPassword, 10);

    await prisma.customer.update({
      where: { id: customer.id },
      data: {
        passwordHash,
        resetPasswordToken: null,
        resetPasswordExpiry: null,
      },
    });

    return { success: true };
  }

  /**
   * Atualizar perfil
   */
  static async updateProfile(
    customerId: string,
    data: {
      name?: string;
      phone?: string;
      document?: string;
      dateOfBirth?: Date;
    }
  ) {
    const customer = await prisma.customer.update({
      where: { id: customerId },
      data,
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        document: true,
        dateOfBirth: true,
        emailVerified: true,
        loyaltyPoints: true,
        totalSpent: true,
      },
    });

    return customer;
  }

  /**
   * Buscar perfil completo
   */
  static async getProfile(customerId: string) {
    const customer = await prisma.customer.findUnique({
      where: { id: customerId },
      select: {
        id: true,
        email: true,
        name: true,
        phone: true,
        document: true,
        dateOfBirth: true,
        emailVerified: true,
        loyaltyPoints: true,
        totalSpent: true,
        createdAt: true,
        addresses: true,
        orders: {
          include: {
            order: {
              include: {
                OrderItem: {
                  include: {
                    Ticket: true,
                    TicketInstance: true,
                  },
                },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 10,
        },
      },
    });

    if (!customer) {
      throw new Error('Cliente não encontrado');
    }

    return customer;
  }

  /**
   * Enviar email de boas-vindas
   */
  private static async sendWelcomeEmail(email: string, name: string) {
    try {
      await emailService.sendEmail({
        to: email,
        subject: 'Bem-vindo ao Aquário de Ubatuba! 🐠',
        html: `
          <h1>Olá, ${name}!</h1>
          <p>Seja bem-vindo ao <strong>Aquário de Ubatuba</strong>!</p>
          <p>Sua conta foi criada com sucesso. Agora você pode:</p>
          <ul>
            <li>✅ Comprar ingressos online</li>
            <li>✅ Ver histórico de compras</li>
            <li>✅ Reimprimir ingressos</li>
            <li>✅ Acumular pontos de fidelidade</li>
          </ul>
          <p>Obrigado por escolher o Aquário de Ubatuba!</p>
        `,
      });
    } catch (error) {
      console.error('[CustomerAuth] Erro ao enviar email de boas-vindas:', error);
    }
  }

  /**
   * Enviar email de recuperação de senha
   */
  private static async sendPasswordResetEmail(email: string, name: string, token: string) {
    const resetLink = `http://localhost:5174/reset-password?token=${token}`;

    try {
      await emailService.sendEmail({
        to: email,
        subject: 'Recuperação de Senha - Aquário de Ubatuba',
        html: `
          <h1>Olá, ${name}!</h1>
          <p>Você solicitou a recuperação de senha.</p>
          <p>Clique no link abaixo para redefinir sua senha:</p>
          <p><a href="${resetLink}" style="background: #3b82f6; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">Redefinir Senha</a></p>
          <p><small>Este link expira em 2 horas.</small></p>
          <p>Se você não solicitou esta recuperação, ignore este email.</p>
        `,
      });
    } catch (error) {
      console.error('[CustomerAuth] Erro ao enviar email de recuperação:', error);
    }
  }
}
