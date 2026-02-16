import { FastifyRequest, FastifyReply } from 'fastify';
import { AuthService, JWTPayload } from '../services/auth/AuthService';

declare module 'fastify' {
  interface FastifyRequest {
    user?: JWTPayload;
  }
}

/**
 * Middleware de autenticação
 * Verifica se o token JWT é válido
 */
export async function authenticateToken(
  request: FastifyRequest,
  reply: FastifyReply
) {
  try {
    const authHeader = request.headers.authorization;

    if (!authHeader) {
      return reply.status(401).send({
        error: 'Token não fornecido',
        message: 'Acesso negado. Faça login para continuar.'
      });
    }

    const token = authHeader.replace('Bearer ', '');

    const payload = AuthService.verifyToken(token);
    request.user = payload;

  } catch (error) {
    return reply.status(401).send({
      error: 'Token inválido',
      message: error instanceof Error ? error.message : 'Token inválido ou expirado'
    });
  }
}

/**
 * Middleware de autorização
 * Verifica se o usuário tem a role necessária
 */
export function authorize(...allowedRoles: string[]) {
  return async function(request: FastifyRequest, reply: FastifyReply) {
    const user = request.user;

    if (!user) {
      return reply.status(401).send({
        error: 'Não autenticado',
        message: 'Faça login para acessar este recurso'
      });
    }

    if (!allowedRoles.includes(user.role)) {
      return reply.status(403).send({
        error: 'Acesso negado',
        message: `Você não tem permissão para acessar este recurso. Necessário: ${allowedRoles.join(' ou ')}`
      });
    }
  };
}

/**
 * Helper para verificar se usuário é ADMIN
 */
export const requireAdmin = authorize('ADMIN');

/**
 * Helper para verificar se usuário é CASHIER ou ADMIN
 */
export const requireCashier = authorize('CASHIER', 'ADMIN');

/**
 * Helper para verificar se usuário é GATE ou ADMIN
 */
export const requireGate = authorize('GATE', 'ADMIN');
