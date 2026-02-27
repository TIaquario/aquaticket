import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const getRequiredEnv = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(name + ' nao configurado. Defina ' + name + ' no ambiente.');
  }
  return value;
};

const JWT_SECRET: string = getRequiredEnv('JWT_SECRET');
const JWT_EXPIRES_IN = '12h'; // Token expira em 12 horas (um turno de trabalho)
const SALT_ROUNDS = 10;

export interface JWTPayload {
  userId: string;
  email: string;
  role: string;
  name: string;
}

export class AuthService {
  /**
   * Hash de senha usando bcrypt
   */
  static async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, SALT_ROUNDS);
  }

  /**
   * Verifica se a senha corresponde ao hash
   */
  static async verifyPassword(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(password, hash);
  }

  /**
   * Valida senha gerencial de um usuario ADMIN ativo.
   * Retorna dados do admin que autorizou quando valido.
   */
  static async verifyActiveAdminPassword(password: string): Promise<{
    id: string;
    email: string;
    name: string;
    role: string;
  } | null> {
    const normalized = password?.trim();
    if (!normalized) return null;

    const admins = await prisma.user.findMany({
      where: {
        role: 'ADMIN',
        isActive: true,
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        passwordHash: true,
      },
    });

    for (const admin of admins) {
      const ok = await bcrypt.compare(normalized, admin.passwordHash);
      if (ok) {
        return {
          id: admin.id,
          email: admin.email,
          name: admin.name,
          role: admin.role,
        };
      }
    }

    return null;
  }

  /**
   * Gera JWT token
   */
  static generateToken(payload: JWTPayload): string {
    return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
  }

  /**
   * Verifica e decodifica JWT token
   */
  static verifyToken(token: string): JWTPayload {
    try {
      return jwt.verify(token, JWT_SECRET) as unknown as JWTPayload;
    } catch (error) {
      throw new Error('Token inválido ou expirado');
    }
  }

  /**
   * Autentica usuário (login)
   */
  static async login(email: string, password: string) {
    const user = await prisma.user.findUnique({
      where: { email }
    });

    if (!user) {
      throw new Error('Credenciais inválidas');
    }

    if (!user.isActive) {
      throw new Error('Usuário inativo. Contate o administrador.');
    }

    const isValidPassword = await this.verifyPassword(password, user.passwordHash);

    if (!isValidPassword) {
      throw new Error('Credenciais inválidas');
    }

    // Atualizar último login
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() }
    });

    const token = this.generateToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      name: user.name
    });

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role
      }
    };
  }

  /**
   * Cria novo usuário (apenas ADMIN pode criar)
   */
  static async createUser(data: {
    email: string;
    name: string;
    password: string;
    role: 'ADMIN' | 'CASHIER' | 'GATE';
  }) {
    const existingUser = await prisma.user.findUnique({
      where: { email: data.email }
    });

    if (existingUser) {
      throw new Error('Email já cadastrado');
    }

    const passwordHash = await this.hashPassword(data.password);

    const user = await prisma.user.create({
      data: {
        email: data.email,
        name: data.name,
        passwordHash,
        role: data.role,
        isActive: true
      }
    });

    return {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      createdAt: user.createdAt
    };
  }

  /**
   * Busca usuário por ID
   */
  static async getUserById(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true
      }
    });

    if (!user) {
      throw new Error('Usuário não encontrado');
    }

    return user;
  }

  /**
   * Lista todos os usuários (apenas ADMIN)
   */
  static async listUsers() {
    return prisma.user.findMany({
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true
      },
      orderBy: { createdAt: 'desc' }
    });
  }

  /**
   * Atualiza status de usuário (ativar/desativar)
   */
  static async updateUserStatus(userId: string, isActive: boolean) {
    return prisma.user.update({
      where: { id: userId },
      data: { isActive },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true
      }
    });
  }

  static async updateUserProfile(
    userId: string,
    data: { name?: string; email?: string; role?: 'ADMIN' | 'CASHIER' | 'GATE' }
  ) {
    const current = await prisma.user.findUnique({ where: { id: userId } });
    if (!current) {
      throw new Error('Usuario nao encontrado');
    }

    const nextEmail = data.email?.trim().toLowerCase();
    if (nextEmail && nextEmail !== current.email) {
      const duplicated = await prisma.user.findUnique({ where: { email: nextEmail } });
      if (duplicated) throw new Error('Email ja cadastrado');
    }

    return prisma.user.update({
      where: { id: userId },
      data: {
        ...(data.name !== undefined ? { name: data.name.trim() } : {}),
        ...(nextEmail !== undefined ? { email: nextEmail } : {}),
        ...(data.role !== undefined ? { role: data.role } : {}),
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
      },
    });
  }

  static async adminResetUserPassword(userId: string, newPassword: string) {
    if (!newPassword || newPassword.trim().length < 6) {
      throw new Error('Nova senha deve ter no minimo 6 caracteres');
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new Error('Usuario nao encontrado');
    }

    const newPasswordHash = await this.hashPassword(newPassword.trim());
    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newPasswordHash, isActive: true },
    });

    return { success: true, message: 'Senha redefinida com sucesso' };
  }

  /**
   * Altera senha do usuário
   */
  static async changePassword(userId: string, oldPassword: string, newPassword: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId }
    });

    if (!user) {
      throw new Error('Usuário não encontrado');
    }

    const isValidOldPassword = await this.verifyPassword(oldPassword, user.passwordHash);

    if (!isValidOldPassword) {
      throw new Error('Senha atual incorreta');
    }

    const newPasswordHash = await this.hashPassword(newPassword);

    await prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newPasswordHash }
    });

    return { success: true, message: 'Senha alterada com sucesso' };
  }
}

