import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { EmailService } from './EmailService';

const prisma = new PrismaClient();
const emailService = new EmailService();
const getRequiredEnv = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(name + ' nao configurado. Defina ' + name + ' no ambiente.');
  }
  return value;
};

const JWT_SECRET: string = getRequiredEnv('JWT_SECRET');

export class CustomerAuthService {
  /**
   * Gerar token JWT para cliente
   */
  private static generateToken(payload: { customerId: string; email: string; name: string }): string {
    return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' });
  }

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
        totalSpent: true,
        createdAt: true,
      },
    });

    // Gerar token JWT
    const token = this.generateToken({
      customerId: customer.id,
      email: customer.email,
      name: customer.name,
    });

    // Enviar email de boas-vindas
    await this.sendWelcomeEmail(customer.email, customer.name);

    return { customer, token };
  }

  /**
   * Login de cliente
   */
  static async login(email: string, password: string) {
    const customer = await prisma.customer.findUnique({
      where: { email },
    });

    if (!customer) {
      throw new Error('INVALID_CREDENTIALS');
    }

    if (!customer.isActive) {
      throw new Error('ACCOUNT_INACTIVE');
    }

    // Verificar senha
    const validPassword = await bcrypt.compare(password, customer.passwordHash);
    if (!validPassword) {
      throw new Error('INVALID_CREDENTIALS');
    }

    // Atualizar último login
    await prisma.customer.update({
      where: { id: customer.id },
      data: { lastLoginAt: new Date() },
    });

    // Gerar token JWT
    const token = this.generateToken({
      customerId: customer.id,
      email: customer.email,
      name: customer.name,
    });

    return {
      customer: {
        id: customer.id,
        email: customer.email,
        name: customer.name,
        phone: customer.phone,
        document: customer.document,
        emailVerified: customer.emailVerified,
        loyaltyPoints: customer.loyaltyPoints,
        totalSpent: customer.totalSpent,
      },
      token,
    };
  }

  /**
   * Login/registro social (OAuth) por email.
   * Se já existir cliente com o email, autentica.
   * Se não existir, cria conta automaticamente marcada como verificada.
   */
  static async loginWithSocialProfile(data: {
    provider: 'google' | 'facebook' | 'apple';
    email: string;
    name: string;
    phone?: string;
  }) {
    const normalizedEmail = String(data.email || '').trim().toLowerCase();
    const normalizedName = String(data.name || '').trim();
    if (!normalizedEmail || !normalizedName) {
      throw new Error('Dados insuficientes para login social');
    }

    let customer = await prisma.customer.findUnique({
      where: { email: normalizedEmail },
    });

    if (!customer) {
      const randomPassword = crypto.randomBytes(24).toString('hex');
      const passwordHash = await bcrypt.hash(randomPassword, 10);
      customer = await prisma.customer.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          name: normalizedName,
          phone: data.phone || null,
          emailVerified: true,
          emailVerifiedAt: new Date(),
          isActive: true,
        },
      });
    } else {
      if (!customer.isActive) {
        throw new Error('ACCOUNT_INACTIVE');
      }
      customer = await prisma.customer.update({
        where: { id: customer.id },
        data: {
          lastLoginAt: new Date(),
          ...(customer.emailVerified ? {} : { emailVerified: true, emailVerifiedAt: new Date() }),
        },
      });
    }

    const token = this.generateToken({
      customerId: customer.id,
      email: customer.email,
      name: customer.name,
    });

    return {
      customer: {
        id: customer.id,
        email: customer.email,
        name: customer.name,
        phone: customer.phone,
        document: customer.document,
        emailVerified: customer.emailVerified,
        loyaltyPoints: customer.loyaltyPoints,
        totalSpent: customer.totalSpent,
      },
      token,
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
        CustomerAddress: true,
        CustomerOrder: {
          include: {
            Order: {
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





