import { FastifyRequest, FastifyReply } from 'fastify';
import jwt from 'jsonwebtoken';

const getRequiredEnv = (name: string): string => {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(name + ' nao configurado. Defina ' + name + ' no ambiente.');
  }
  return value;
};

const JWT_SECRET: string = getRequiredEnv('JWT_SECRET');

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
    return jwt.verify(token, JWT_SECRET) as unknown as CustomerTokenPayload;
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

