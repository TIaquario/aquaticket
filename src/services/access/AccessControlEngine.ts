import * as jwt from 'jsonwebtoken';
import * as qrcode from 'qrcode';
import crypto from 'crypto';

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
  private readonly qrFormat = (process.env.ACCESS_QR_FORMAT || 'NUMERIC').trim().toUpperCase();

  private extractJwtToken(rawToken: string): { token: string; source: string } {
    const source = String(rawToken || '').trim();
    if (!source) return { token: '', source: 'empty' };

    const jwtPattern = /([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)/;
    const directJwt = source.match(jwtPattern)?.[1];
    if (directJwt) return { token: directJwt, source: 'direct-jwt' };

    if (/^bearer\s+/i.test(source)) {
      const bearerToken = source.replace(/^bearer\s+/i, '').trim();
      const bearerJwt = bearerToken.match(jwtPattern)?.[1];
      if (bearerJwt) return { token: bearerJwt, source: 'bearer' };
    }

    try {
      const asUrl = new URL(source);
      const candidates = [
        { key: 'token', value: asUrl.searchParams.get('token') },
        { key: 'qrCodeToken', value: asUrl.searchParams.get('qrCodeToken') },
        { key: 'jwt', value: asUrl.searchParams.get('jwt') },
        { key: 't', value: asUrl.searchParams.get('t') },
      ].filter((entry): entry is { key: string; value: string } => Boolean(entry.value && entry.value.trim()));

      for (const candidate of candidates) {
        const jwtCandidate = candidate.value.match(jwtPattern)?.[1];
        if (jwtCandidate) return { token: jwtCandidate, source: `url-query:${candidate.key}` };
      }

      if (asUrl.hash) {
        const hashQuery = asUrl.hash.startsWith('#') ? asUrl.hash.slice(1) : asUrl.hash;
        const hashParams = new URLSearchParams(hashQuery);
        const hashCandidates = [
          { key: 'token', value: hashParams.get('token') },
          { key: 'qrCodeToken', value: hashParams.get('qrCodeToken') },
          { key: 'jwt', value: hashParams.get('jwt') },
          { key: 't', value: hashParams.get('t') },
        ].filter((entry): entry is { key: string; value: string } => Boolean(entry.value && entry.value.trim()));

        for (const candidate of hashCandidates) {
          const jwtCandidate = candidate.value.match(jwtPattern)?.[1];
          if (jwtCandidate) return { token: jwtCandidate, source: `url-hash:${candidate.key}` };
        }
      }
    } catch {
      // Ignore URL parse failures and fallback below.
    }

    return { token: source, source: 'raw-fallback' };
  }

  public generateTicketToken(ticketInstanceId: string): string {
    if (this.qrFormat === 'JWT') {
      const payload: TicketTokenPayload = { ticketInstanceId };
      return jwt.sign(payload, JWT_SECRET, { expiresIn: '1y' });
    }

    // Compatibilidade com leitores legados (ex.: catraca/monitor que espera inteiro).
    // Gera um token numerico de 9 digitos, deterministico por ticket.
    const hex = crypto.createHash('sha256').update(ticketInstanceId).digest('hex').slice(0, 12);
    const base = parseInt(hex, 16);
    const numeric = 100000000 + (base % 900000000);
    return String(numeric);
  }

  public generateJwtTicketToken(ticketInstanceId: string): string {
    const payload: TicketTokenPayload = { ticketInstanceId };
    return jwt.sign(payload, JWT_SECRET, { expiresIn: '1y' });
  }

  public verifyTicketToken(token: string): TicketTokenPayload {
    const extracted = this.extractJwtToken(token);
    const fallbackInstanceIdPattern = /^[a-z0-9]{20,40}$/i;
    try {
      const payload = jwt.verify(extracted.token, JWT_SECRET) as unknown as TicketTokenPayload;
      console.log(`[Portaria] Token extraido com sucesso | origem=${extracted.source}`);
      return payload;
    } catch (error) {
      if (!extracted.token.includes('.') && fallbackInstanceIdPattern.test(extracted.token)) {
        console.log(`[Portaria] Token recebido como ID direto | origem=${extracted.source}`);
        return { ticketInstanceId: extracted.token };
      }
      console.error(`[Portaria] Falha na verificacao do JWT | origem=${extracted.source}`);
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

