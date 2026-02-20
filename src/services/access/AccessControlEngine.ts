import * as jwt from 'jsonwebtoken';
import * as qrcode from 'qrcode';

const getAccessSecret = (): string => {
  const accessSecret = process.env.ACCESS_CONTROL_SECRET?.trim();
  const jwtSecret = process.env.JWT_SECRET?.trim();
  const secret = accessSecret || jwtSecret;
  if (!secret) {
    throw new Error('ACCESS_CONTROL_SECRET ou JWT_SECRET nao configurado no ambiente.');
  }
  return secret;
};

const JWT_SECRET: string = getAccessSecret();

interface TicketTokenPayload {
  ticketInstanceId: string;
}

export class AccessControlEngine {
  public generateTicketToken(ticketInstanceId: string): string {
    const payload: TicketTokenPayload = { ticketInstanceId };
    return jwt.sign(payload, JWT_SECRET, { expiresIn: '1y' });
  }

  public verifyTicketToken(token: string): TicketTokenPayload {
    try {
      return jwt.verify(token, JWT_SECRET) as unknown as TicketTokenPayload;
    } catch (error) {
      console.error('Falha na verificacao do JWT:', error);
      throw new Error('QR Code invalido ou expirado.');
    }
  }

  public async generateQRCode(token: string): Promise<string> {
    try {
      return await qrcode.toDataURL(token);
    } catch (error) {
      console.error('Falha ao gerar QR Code:', error);
      throw new Error('Nao foi possivel gerar o QR Code.');
    }
  }
}

