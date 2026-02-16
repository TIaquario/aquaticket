import * as jwt from 'jsonwebtoken';
import * as qrcode from 'qrcode';

// Em um ambiente de produção, esta chave DEVE ser carregada de variáveis de ambiente
// e ser um segredo complexo e longo.
const JWT_SECRET = process.env.ACCESS_CONTROL_SECRET || 'super-secret-key-for-dev';

// Define a estrutura do payload do nosso token
interface TicketTokenPayload {
  ticketInstanceId: string;
}

export class AccessControlEngine {
  /**
   * Gera um token JWT seguro para uma instância de ingresso.
   * @param ticketInstanceId O ID da instância do ingresso.
   * @returns O token JWT assinado.
   */
  public generateTicketToken(ticketInstanceId: string): string {
    const payload: TicketTokenPayload = { ticketInstanceId };
    
    // O token expira em 1 ano, mas poderia ser mais curto ou não ter expiração
    return jwt.sign(payload, JWT_SECRET, { expiresIn: '1y' });
  }

  /**
   * Verifica a validade de um token JWT.
   * @param token O token JWT a ser verificado.
   * @returns O payload decodificado se o token for válido.
   * @throws Lança um erro se o token for inválido ou expirado.
   */
  public verifyTicketToken(token: string): TicketTokenPayload {
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as TicketTokenPayload;
      return decoded;
    } catch (error) {
      console.error('Falha na verificação do JWT:', error);
      throw new Error('QR Code inválido ou expirado.');
    }
  }

  /**
   * Gera a representação em Data URL de um QR Code para um token.
   * @param token O token JWT.
   * @returns Uma string Data URL (Base64) da imagem do QR Code.
   */
  public async generateQRCode(token: string): Promise<string> {
    try {
      return await qrcode.toDataURL(token);
    } catch (error) {
      console.error('Falha ao gerar QR Code:', error);
      throw new Error('Não foi possível gerar o QR Code.');
    }
  }
}
