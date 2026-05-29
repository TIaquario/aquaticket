import fs from 'fs';
import https from 'https';

type NfseAdnEnv = 'HOMOLOGACAO' | 'PRODUCAO';

export interface NfseAdnConfig {
  enabled: boolean;
  environment: NfseAdnEnv;
  baseUrlHomolog: string;
  baseUrlProd: string;
  certPath?: string;
  keyPath?: string;
  pfxPath?: string;
  pfxPassphrase?: string;
  cnpjConsulta?: string;
  timeoutMs?: number;
}

interface ApiResponse<T = unknown> {
  status: number;
  data: T | string;
  headers?: Record<string, string>;
}

export class NfseAdnClient {
  private readonly config: NfseAdnConfig;

  constructor(config: NfseAdnConfig) {
    this.config = {
      ...config,
      timeoutMs: Number(config.timeoutMs || 15000),
    };
  }

  private getBaseUrl(): string {
    const env = this.config.environment || 'HOMOLOGACAO';
    const base = env === 'PRODUCAO' ? this.config.baseUrlProd : this.config.baseUrlHomolog;
    return String(base || '').trim().replace(/\/+$/, '');
  }

  private createHttpsAgent(): https.Agent {
    const certPath = String(this.config.certPath || '').trim();
    const keyPath = String(this.config.keyPath || '').trim();
    const pfxPath = String(this.config.pfxPath || '').trim();
    const passphrase = String(this.config.pfxPassphrase || '');

    if (pfxPath) {
      if (!fs.existsSync(pfxPath)) throw new Error(`Arquivo PFX da NFS-e nao encontrado: ${pfxPath}`);
      const pfx = fs.readFileSync(pfxPath);
      return new https.Agent({ pfx, passphrase, minVersion: 'TLSv1.2' });
    }

    if (certPath && keyPath) {
      if (!fs.existsSync(certPath)) throw new Error(`Arquivo CRT da NFS-e nao encontrado: ${certPath}`);
      if (!fs.existsSync(keyPath)) throw new Error(`Arquivo KEY da NFS-e nao encontrado: ${keyPath}`);
      const cert = fs.readFileSync(certPath);
      const key = fs.readFileSync(keyPath);
      return new https.Agent({ cert, key, minVersion: 'TLSv1.2' });
    }

    throw new Error('Configuracao mTLS incompleta para NFS-e. Informe PFX ou CRT+KEY.');
  }

  private async request<T = unknown>(
    method: 'GET' | 'POST' | 'HEAD',
    url: string,
    body?: unknown,
    contentType = 'application/json',
  ): Promise<ApiResponse<T>> {
    const agent = this.createHttpsAgent();
    const timeoutMs = Number(this.config.timeoutMs || 15000);
    const hasBody = body !== undefined && body !== null && method !== 'GET' && method !== 'HEAD';
    const rawBody =
      !hasBody
        ? ''
        : typeof body === 'string'
          ? body
          : contentType.toLowerCase().includes('json')
            ? JSON.stringify(body)
            : String(body);

    return await new Promise<ApiResponse<T>>((resolve, reject) => {
      const req = https.request(
        url,
        {
          method,
          agent,
          headers: {
            Accept: 'application/json, text/plain, application/xml, text/xml',
            ...(hasBody ? { 'Content-Type': contentType } : {}),
            ...(hasBody ? { 'Content-Length': Buffer.byteLength(rawBody).toString() } : {}),
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
          res.on('end', () => {
            const raw = Buffer.concat(chunks).toString('utf-8');
            const status = Number(res.statusCode || 0);
            const responseHeaders: Record<string, string> = {};
            Object.entries(res.headers || {}).forEach(([key, value]) => {
              responseHeaders[key.toLowerCase()] = Array.isArray(value) ? value.join('; ') : String(value ?? '');
            });

            if (!raw) {
              resolve({ status, data: {} as T, headers: responseHeaders });
              return;
            }

            const respContentType = String(responseHeaders['content-type'] || '').toLowerCase();
            if (respContentType.includes('application/json')) {
              try {
                const parsed = JSON.parse(raw) as T;
                resolve({ status, data: parsed, headers: responseHeaders });
                return;
              } catch {
                reject(new Error(`Resposta NFS-e invalida (status ${status}): ${raw.slice(0, 500)}`));
                return;
              }
            }

            resolve({ status, data: raw, headers: responseHeaders });
          });
        },
      );

      req.setTimeout(timeoutMs, () => {
        req.destroy(new Error(`Timeout na API NFS-e (${timeoutMs}ms)`));
      });
      req.on('error', reject);
      if (hasBody) req.write(rawBody);
      req.end();
    });
  }

  async healthCheck() {
    const base = this.getBaseUrl();
    if (!base) throw new Error('URL base da NFS-e nao configurada.');
    const cnpj = String(this.config.cnpjConsulta || '').replace(/\D/g, '');
    const query = new URLSearchParams();
    if (cnpj) query.set('cnpjConsulta', cnpj);
    query.set('lote', 'true');
    const url = `${base}/DFe/1?${query.toString()}`;
    return await this.request('GET', url);
  }

  async consultarPorNsu(nsu: number | string, cnpjConsulta?: string, lote = true) {
    const base = this.getBaseUrl();
    const query = new URLSearchParams();
    const cnpj = String(cnpjConsulta || this.config.cnpjConsulta || '').replace(/\D/g, '');
    if (cnpj) query.set('cnpjConsulta', cnpj);
    query.set('lote', lote ? 'true' : 'false');
    const url = `${base}/DFe/${encodeURIComponent(String(nsu))}?${query.toString()}`;
    return await this.request('GET', url);
  }

  async consultarEventos(chaveAcesso: string) {
    const base = this.getBaseUrl();
    const chave = String(chaveAcesso || '').trim();
    if (!chave) throw new Error('Chave de acesso obrigatoria.');
    const url = `${base}/NFSe/${encodeURIComponent(chave)}/Eventos`;
    return await this.request('GET', url);
  }

  async emitirNfse(payload: unknown, contentType = 'application/json') {
    const base = this.getBaseUrl();
    const url = `${base}/nfse`;
    return await this.request('POST', url, payload, contentType);
  }

  async consultarNfsePorChave(chaveAcesso: string) {
    const base = this.getBaseUrl();
    const chave = String(chaveAcesso || '').trim();
    if (!chave) throw new Error('Chave de acesso obrigatoria.');
    const url = `${base}/nfse/${encodeURIComponent(chave)}`;
    return await this.request('GET', url);
  }

  async consultarDpsPorId(id: string) {
    const base = this.getBaseUrl();
    const safeId = String(id || '').trim();
    if (!safeId) throw new Error('ID da DPS e obrigatorio.');
    const url = `${base}/dps/${encodeURIComponent(safeId)}`;
    return await this.request('GET', url);
  }

  async registrarEvento(chaveAcesso: string, payload: unknown, contentType = 'application/json') {
    const base = this.getBaseUrl();
    const chave = String(chaveAcesso || '').trim();
    if (!chave) throw new Error('Chave de acesso obrigatoria.');
    const url = `${base}/nfse/${encodeURIComponent(chave)}/eventos`;
    return await this.request('POST', url, payload, contentType);
  }
}

