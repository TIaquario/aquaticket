import { FastifyRequest, FastifyReply } from 'fastify';
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'sua-chave-secreta-super-segura';

export interface CustomerTokenPayload {
  customerId: string;
  email: string;
  name: string;
}

/**
 * Gerar token JWT para cliente
 */
export function generateCustomerToken(payload: CustomerTokenPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '7d' }); // Token válido por 7 dias
}

/**
 * Verificar e decodificar token JWT do cliente
 */
export function verifyCustomerToken(token: string): CustomerTokenPayload {
  try {
    return jwt.verify(token, JWT_SECRET) as CustomerTokenPayload;
  } catch (error) {
    throw new Error('Token inválido ou expirado');
  }
}

/**
 * Middleware para autenticar cliente via token JWT
 */
export async function authenticateCustomer(request: FastifyRequest, reply: FastifyReply) {
  try {
    const authHeader = request.headers.authorization;

    if (!authHeader) {
      return reply.status(401).send({ error: 'Token não fornecido' });
    }

    const token = authHeader.replace('Bearer ', '');
    const payload = verifyCustomerToken(token);

    // Adicionar dados do cliente ao request
    (request as any).customer = payload;
  } catch (error) {
    return reply.status(401).send({ error: 'Token inválido ou expirado' });
  }
}
