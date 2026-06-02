import fs from 'fs';
import https from 'https';
import zlib from 'zlib';
import { create } from 'xmlbuilder2';
import forge from 'node-forge';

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
  url?: string;
  tried?: Array<{ url: string; status: number }>;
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

  private buildBaseCandidates(base: string): string[] {
    const cleaned = String(base || '')
      .trim()
      .replace(/\/+$/, '')
      .replace(/\/docs\/?$/i, '');
    if (!cleaned) return [];

    const out = new Set<string>();
    out.add(cleaned);

    const hasApi = /\/api(\/|$)/i.test(cleaned);
    const hasSefin = /\/sefinnacional(\/|$)/i.test(cleaned);

    if (!hasApi && hasSefin) {
      out.add(cleaned.replace(/\/sefinnacional$/i, '/API/SefinNacional'));
    }
    if (!hasApi && !hasSefin) {
      out.add(`${cleaned}/API/SefinNacional`);
    }
    if (hasApi && !hasSefin) {
      out.add(`${cleaned}/SefinNacional`);
    }
    // Compatibilidade observada em produção restrita: alguns ambientes aceitam
    // apenas /SefinNacional (sem /API) para emissão.
    if (/\/api\/sefinnacional$/i.test(cleaned)) {
      out.add(cleaned.replace(/\/api\/sefinnacional$/i, '/SefinNacional'));
      out.add(cleaned.replace(/\/api\/sefinnacional$/i, '/sefinnacional'));
    }

    // DFe/Distribuição pertence ao ADN. Se a base vier de SEFIN, tenta ADN correspondente.
    if (/sefin\.producaorestrita\.nfse\.gov\.br/i.test(cleaned)) {
      out.add('https://adn.producaorestrita.nfse.gov.br');
    }
    if (/sefin\.nfse\.gov\.br/i.test(cleaned)) {
      out.add('https://adn.nfse.gov.br');
    }

    return Array.from(out).map((value) => value.replace(/\/+$/, ''));
  }

  private buildDfeUrlCandidates(baseCandidates: string[], nsu: string, query: URLSearchParams): string[] {
    const out = new Set<string>();
    for (const base of baseCandidates) {
      const clean = String(base || '').replace(/\/+$/, '');
      if (!clean) continue;
      out.add(`${clean}/DFe/${encodeURIComponent(nsu)}?${query.toString()}`);
      out.add(`${clean}/contribuintes/DFe/${encodeURIComponent(nsu)}?${query.toString()}`);
    }
    return Array.from(out);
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

  private toXmlNode(value: unknown): unknown {
    if (value === null || value === undefined) return '';
    if (Array.isArray(value)) return value.map((item) => this.toXmlNode(item));
    if (typeof value === 'object') {
      const out: Record<string, unknown> = {};
      for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
        if (child === undefined || child === null) continue;
        out[key] = this.toXmlNode(child);
      }
      return out;
    }
    return String(value);
  }

  private buildDpsXmlFromPayload(payload: Record<string, unknown>): string | null {
    const dps = payload.dps;
    if (!dps || typeof dps !== 'object' || Array.isArray(dps)) return null;
    const dpsObj = dps as Record<string, unknown>;
    const versao = String(dpsObj.versao || '').trim() || '1.00';
    const dpsBody: Record<string, unknown> = { ...dpsObj };
    delete dpsBody.versao;

    const rawId = String(dpsBody.id || '').trim();
    delete dpsBody.id;

    const infDpsBody: Record<string, unknown> = { ...dpsBody };
    if (!rawId && !infDpsBody.infDPS) return null;

    const normalizedInfDps =
      infDpsBody.infDPS && typeof infDpsBody.infDPS === 'object' && !Array.isArray(infDpsBody.infDPS)
        ? (infDpsBody.infDPS as Record<string, unknown>)
        : infDpsBody;

    // Sanitiza atributos antigos/inválidos que podem vir de payload salvo.
    delete (normalizedInfDps as Record<string, unknown>)['@versao'];
    delete (normalizedInfDps as Record<string, unknown>)['@version'];
    delete (normalizedInfDps as Record<string, unknown>).versao;

    const inferIdFromFields = (): string => {
      const inf = normalizedInfDps as Record<string, unknown>;
      const prestador = (inf.prestador && typeof inf.prestador === 'object' && !Array.isArray(inf.prestador))
        ? (inf.prestador as Record<string, unknown>)
        : {};
      const codigoMunicipio = String(prestador.codigoMunicipio || inf.codigoMunicipio || '').replace(/\D/g, '').padStart(7, '0').slice(-7);
      const docDigits = String(prestador.cpfCnpj || inf.cpfCnpj || '').replace(/\D/g, '');
      const tipoInscricao = docDigits.length <= 11 ? '1' : '2';
      const inscricaoFederal = docDigits.padStart(14, '0').slice(-14);
      const serieRaw = String(inf.serie || dpsObj.serie || '').replace(/\D/g, '');
      const numeroRaw = String(inf.numero || dpsObj.numero || '').replace(/\D/g, '');
      const serie = serieRaw.padStart(5, '0').slice(-5);
      const numero = numeroRaw.padStart(15, '0').slice(-15);
      if (!codigoMunicipio || !inscricaoFederal || !serie || !numero) return '';
      return `DPS${codigoMunicipio}${tipoInscricao}${inscricaoFederal}${serie}${numero}`;
    };

    const computedId = inferIdFromFields();
    const finalId =
      computedId
      || rawId
      || String((normalizedInfDps as Record<string, unknown>)['@Id'] || '').trim()
      || String((normalizedInfDps as Record<string, unknown>)['@id'] || '').trim()
      || String((normalizedInfDps as Record<string, unknown>).id || '').trim()
      || 'DPS000000020000000000000000000000000000000000';

    // Schema nacional espera o identificador em atributo do infDPS.
    (normalizedInfDps as Record<string, unknown>)['@Id'] = finalId;
    delete (normalizedInfDps as Record<string, unknown>)['@id'];
    delete (normalizedInfDps as Record<string, unknown>).id;

    // Normalização mínima para layout nacional (ordem e aliases comuns).
    const envTpAmb = (this.config.environment || 'HOMOLOGACAO') === 'PRODUCAO' ? '1' : '2';
    const prestadorObj =
      normalizedInfDps.prestador && typeof normalizedInfDps.prestador === 'object' && !Array.isArray(normalizedInfDps.prestador)
        ? (normalizedInfDps.prestador as Record<string, unknown>)
        : {};
    const prestDoc = String(prestadorObj.cpfCnpj || '').replace(/\D/g, '');
    const prestMunicipio = String(prestadorObj.codigoMunicipio || normalizedInfDps.cLocEmi || '').replace(/\D/g, '');
    const sanitizeCep = (raw: unknown, fallback = '11680000'): string => {
      const digits = String(raw || '').replace(/\D/g, '').slice(0, 8);
      return digits || fallback;
    };
    const prestCep = sanitizeCep(prestadorObj.cep, '11680000');
    const sanitizeFone = (raw: unknown, fallback = '64999999999'): string => {
      const digits = String(raw || '').replace(/\D/g, '');
      return digits || fallback;
    };
    const prestFone = sanitizeFone(prestadorObj.telefone, '64999999999');
    const prestEmail = String(prestadorObj.email || '').trim() || 'fiscal@aquaticket.local';
    const prestNome = String(prestadorObj.razaoNome || prestadorObj.xNome || 'PRESTADOR').trim();
    const regTribRaw = normalizedInfDps.regTrib;
    const opSimpNacRaw = (regTribRaw && typeof regTribRaw === 'object'
      ? (regTribRaw as Record<string, unknown>).opSimpNac
      : undefined) ?? (normalizedInfDps.optanteSimplesNacional ? '3' : '1');
    const opSimpNac = ['1', '2', '3'].includes(String(opSimpNacRaw)) ? String(opSimpNacRaw) : '1';
    const regEspTribRaw = (regTribRaw && typeof regTribRaw === 'object'
      ? (regTribRaw as Record<string, unknown>).regEspTrib
      : undefined) ?? '0';
    const regEspTrib = ['0', '1', '2', '3', '4', '5', '6', '9'].includes(String(regEspTribRaw))
      ? String(regEspTribRaw)
      : '0';
    const regApTribSNRaw = (regTribRaw && typeof regTribRaw === 'object'
      ? (regTribRaw as Record<string, unknown>).regApTribSN
      : undefined) ?? (opSimpNac === '3' ? '1' : undefined);
    const regApTribSN = regApTribSNRaw && ['1', '2', '3'].includes(String(regApTribSNRaw))
      ? String(regApTribSNRaw)
      : undefined;
    const prestNode: Record<string, unknown> = {
      ...(prestDoc.length === 14 ? { CNPJ: prestDoc } : {}),
      ...(prestDoc.length === 11 ? { CPF: prestDoc } : {}),
      ...(prestadorObj.inscricaoMunicipal ? { IM: String(prestadorObj.inscricaoMunicipal) } : {}),
      xNome: prestNome || 'PRESTADOR',
      end: {
        endNac: {
          cMun: prestMunicipio || '3555406',
          CEP: prestCep || '11680000',
        },
        xLgr: String(prestadorObj.logradouro || 'RUA NAO INFORMADA'),
        nro: String(prestadorObj.numero || 'S/N'),
        ...(prestadorObj.xCpl || prestadorObj.complemento ? { xCpl: String(prestadorObj.xCpl || prestadorObj.complemento) } : {}),
        xBairro: String(prestadorObj.bairro || 'CENTRO'),
      },
      fone: prestFone,
      email: prestEmail,
      regTrib: {
        opSimpNac,
        ...(regApTribSN ? { regApTribSN } : {}),
        regEspTrib,
      },
    };

    const tomadorObj =
      normalizedInfDps.tomador && typeof normalizedInfDps.tomador === 'object' && !Array.isArray(normalizedInfDps.tomador)
        ? (normalizedInfDps.tomador as Record<string, unknown>)
        : (normalizedInfDps.toma && typeof normalizedInfDps.toma === 'object' && !Array.isArray(normalizedInfDps.toma)
          ? (normalizedInfDps.toma as Record<string, unknown>)
          : {});
    const tomadorDoc = String(tomadorObj.cpfCnpj || '').replace(/\D/g, '');
    const tomadorEndereco =
      tomadorObj.endereco && typeof tomadorObj.endereco === 'object' && !Array.isArray(tomadorObj.endereco)
        ? (tomadorObj.endereco as Record<string, unknown>)
        : {};
    const tomaNode: Record<string, unknown> | undefined = Object.keys(tomadorObj).length
      ? {
          ...(tomadorDoc.length === 14 ? { CNPJ: tomadorDoc } : {}),
          ...(tomadorDoc.length === 11 ? { CPF: tomadorDoc } : {}),
          ...(tomadorDoc.length !== 14 && tomadorDoc.length !== 11 ? { cNaoNIF: '0' } : {}),
          ...(tomadorObj.inscricaoMunicipal ? { IM: String(tomadorObj.inscricaoMunicipal) } : {}),
          xNome: String(tomadorObj.razaoNome || tomadorObj.xNome || 'CONSUMIDOR NAO IDENTIFICADO'),
          ...(Object.keys(tomadorEndereco).length
            ? {
                end: {
                  endNac: {
                    cMun: String(tomadorEndereco.codigoMunicipio || '3555406').replace(/\D/g, ''),
                    CEP: sanitizeCep(tomadorEndereco.cep, '11680000'),
                  },
                  xLgr: String(tomadorEndereco.logradouro || 'NAO INFORMADO'),
                  nro: String(tomadorEndereco.numero || 'S/N'),
                  ...(tomadorEndereco.complemento ? { xCpl: String(tomadorEndereco.complemento) } : {}),
                  xBairro: String(tomadorEndereco.bairro || 'CENTRO'),
                },
              }
            : {}),
          ...(tomadorObj.telefone ? { fone: sanitizeFone(tomadorObj.telefone, '64999999999') } : {}),
          ...(tomadorObj.email ? { email: String(tomadorObj.email) } : {}),
        }
      : undefined;

    const servLegacy =
      normalizedInfDps.servico && typeof normalizedInfDps.servico === 'object' && !Array.isArray(normalizedInfDps.servico)
        ? (normalizedInfDps.servico as Record<string, unknown>)
        : undefined;
    const infoAdicional = String(
      normalizedInfDps.informacoesAdicionais
      || (servLegacy?.informacoesAdicionais as string | undefined)
      || '',
    ).trim();
    const servNode = (() => {
      if (normalizedInfDps.serv && typeof normalizedInfDps.serv === 'object' && !Array.isArray(normalizedInfDps.serv)) {
        return normalizedInfDps.serv as Record<string, unknown>;
      }
      if (!servLegacy) return undefined;

      const cLocPrestacao = String(servLegacy.codigoMunicipioPrestacao || normalizedInfDps.cLocEmi || prestadorObj.codigoMunicipio || '3555406')
        .replace(/\D/g, '');
      const rawCodNac = String(
        servLegacy.codigoServicoMunicipio
        || servLegacy.itemListaServico
        || servLegacy.codigoTributacaoMunicipio
        || '',
      );
      const cTribNacDigits = rawCodNac.replace(/\D/g, '').padEnd(6, '0').slice(0, 6) || '120000';
      const cTribMun = String(servLegacy.codigoTributacaoMunicipio || '').replace(/\D/g, '');
      const xDescServ = String(servLegacy.discriminacao || servLegacy.descricao || 'Servico prestado');

      return {
        locPrest: {
          cLocPrestacao: cLocPrestacao || '3555406',
        },
        cServ: {
          cTribNac: cTribNacDigits,
          ...(cTribMun ? { cTribMun } : {}),
          xDescServ,
        },
        ...(infoAdicional ? { infoCompl: { xInfComp: infoAdicional } } : {}),
      } as Record<string, unknown>;
    })();
    const valoresNode = (() => {
      if (normalizedInfDps.valores && typeof normalizedInfDps.valores === 'object' && !Array.isArray(normalizedInfDps.valores)) {
        return normalizedInfDps.valores as Record<string, unknown>;
      }
      const toMoney = (value: unknown): string => {
        const n = Number(value);
        return Number.isFinite(n) ? n.toFixed(2) : '0.00';
      };
      const toAliq = (value: unknown): string => {
        const n = Number(value);
        return Number.isFinite(n) ? n.toFixed(2) : '0.00';
      };
      const vServ = toMoney(
        servLegacy?.valorServicos
        ?? normalizedInfDps.valorServicos
        ?? normalizedInfDps.total
        ?? 0,
      );
      const tribIssqn = String(
        servLegacy?.tribISSQN
        ?? normalizedInfDps.tribISSQN
        ?? '1',
      );
      const tpRetIssqn = String(
        servLegacy?.tpRetISSQN
        ?? normalizedInfDps.issRetido
        ?? normalizedInfDps.tpRetISSQN
        ?? '1',
      );
      const pAliq = toAliq(
        servLegacy?.aliquota
        ?? normalizedInfDps.aliquota
        ?? 0,
      );
      return {
        vServPrest: {
          vServ,
        },
        trib: {
          tribMun: {
            tribISSQN: ['1', '2', '3', '4'].includes(tribIssqn) ? tribIssqn : '1',
            tpRetISSQN: ['1', '2', '3'].includes(tpRetIssqn) ? tpRetIssqn : '1',
            pAliq,
          },
          totTrib: {
            indTotTrib: '0',
          },
        },
      } as Record<string, unknown>;
    })();

    const intermNode =
      normalizedInfDps.intermediario && typeof normalizedInfDps.intermediario === 'object' && !Array.isArray(normalizedInfDps.intermediario)
        ? (normalizedInfDps.intermediario as Record<string, unknown>)
        : (normalizedInfDps.interm && typeof normalizedInfDps.interm === 'object' && !Array.isArray(normalizedInfDps.interm)
          ? (normalizedInfDps.interm as Record<string, unknown>)
          : undefined);
    const orderedInfDps: Record<string, unknown> = {
      '@Id': finalId,
      tpAmb: String(normalizedInfDps.tpAmb || envTpAmb),
      dhEmi: this.formatTsDateTimeUtc(normalizedInfDps.dhEmi || normalizedInfDps.dataEmissao),
      verAplic: String(normalizedInfDps.verAplic || 'AQUATICKET_1.0'),
      serie: String(normalizedInfDps.serie || dpsObj.serie || '900'),
      nDPS: String(normalizedInfDps.nDPS || normalizedInfDps.numero || dpsObj.numero || '1'),
      dCompet: String(normalizedInfDps.dCompet || normalizedInfDps.competencia || new Date().toISOString().slice(0, 10)).slice(0, 10),
      tpEmit: String(normalizedInfDps.tpEmit || '1'),
      cLocEmi: String(normalizedInfDps.cLocEmi || prestadorObj.codigoMunicipio || '3555406').replace(/\D/g, ''),
      prest: prestNode,
      ...(tomaNode ? { toma: tomaNode } : {}),
      ...(intermNode ? { interm: intermNode } : {}),
      ...(servNode ? { serv: servNode } : {}),
      ...(valoresNode ? { valores: valoresNode } : {}),
    };

    // Mantém demais campos existentes (sem sobrescrever os normalizados acima).
    for (const [key, value] of Object.entries(normalizedInfDps)) {
      if (value === undefined || value === null) continue;
      if (key === '@Id' || key === '@id' || key === 'id') continue;
      if (key === 'tpAmb' || key === 'dhEmi' || key === 'dataEmissao' || key === 'verAplic' || key === 'dCompet' || key === 'competencia') continue;
      if (key === 'serie' || key === 'numero' || key === 'nDPS') continue;
      if (key === 'tpEmit' || key === 'cLocEmi' || key === 'prest' || key === 'prestador' || key === 'toma' || key === 'tomador' || key === 'serv' || key === 'servico' || key === 'interm' || key === 'intermediario' || key === 'valores') continue;
      // Campos legados do payload interno que não pertencem ao layout nacional em infDPS raiz.
      if (
        key === 'naturezaOperacao'
        || key === 'regimeEspecialTributacao'
        || key === 'optanteSimplesNacional'
        || key === 'incentivadorCultural'
        || key === 'status'
        || key === 'informacoesAdicionais'
      ) continue;
      orderedInfDps[key] = value;
    }
    const doc = create()
      .dec({ version: '1.0', encoding: 'UTF-8' })
      .ele({
        DPS: {
          '@xmlns': 'http://www.sped.fazenda.gov.br/nfse',
          '@versao': versao,
          infDPS: this.toXmlNode(orderedInfDps) as Record<string, unknown>,
        },
      });
    return doc.end({ prettyPrint: false });
  }

  private buildCancelEventoXml(chaveAcesso: string, motivo: string): string {
    const agora = new Date().toISOString();
    const doc = create()
      .dec({ version: '1.0', encoding: 'UTF-8' })
      .ele('PedidoRegistroEvento', { xmlns: 'http://www.sped.fazenda.gov.br/nfse' });
    doc.ele('evento')
      .ele('tipoEvento').txt('CANCELAMENTO').up()
      .ele('chaveAcesso').txt(chaveAcesso).up()
      .ele('dataHoraEvento').txt(agora).up()
      .ele('numeroSequencial').txt('1').up()
      .ele('motivoCancelamento').txt(motivo || 'Cancelamento operacional');
    return doc.end({ prettyPrint: false });
  }

  private formatTsDateTimeUtc(input?: unknown): string {
    const raw = String(input || '').trim();
    if (raw && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(raw)) {
      return raw;
    }
    const parsed = raw ? new Date(raw) : new Date();
    const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
    return this.formatDateWithOffset(date, -180);
  }

  private formatDateWithOffset(date: Date, offsetMinutes: number): string {
    const shifted = new Date(date.getTime() + offsetMinutes * 60_000);
    const yyyy = shifted.getUTCFullYear();
    const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(shifted.getUTCDate()).padStart(2, '0');
    const hh = String(shifted.getUTCHours()).padStart(2, '0');
    const mi = String(shifted.getUTCMinutes()).padStart(2, '0');
    const ss = String(shifted.getUTCSeconds()).padStart(2, '0');
    const sign = offsetMinutes >= 0 ? '+' : '-';
    const abs = Math.abs(offsetMinutes);
    const oh = String(Math.floor(abs / 60)).padStart(2, '0');
    const om = String(abs % 60).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}${sign}${oh}:${om}`;
  }

  private trySignDpsXml(xml: string): string {
    try {
      const pfxPath = String(this.config.pfxPath || '').trim();
      const passphrase = String(this.config.pfxPassphrase || '');
      if (!pfxPath || !fs.existsSync(pfxPath)) return xml;
      if (/<\s*(ds:)?Signature\b/i.test(xml)) return xml;

      const pfxDer = fs.readFileSync(pfxPath);
      const p12Asn1 = forge.asn1.fromDer(pfxDer.toString('binary'));
      const p12 = forge.pkcs12.pkcs12FromAsn1(p12Asn1, false, passphrase);

      const certBags = p12.getBags({ bagType: forge.pki.oids.certBag });
      const keyBagsShrouded = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag });
      const keyBagsPlain = p12.getBags({ bagType: forge.pki.oids.keyBag });
      const certData = certBags[forge.pki.oids.certBag];
      const keyData =
        keyBagsShrouded[forge.pki.oids.pkcs8ShroudedKeyBag]
        || keyBagsPlain[forge.pki.oids.keyBag];
      if (!certData?.length || !keyData?.length) return xml;

      const cert = certData[0].cert;
      const privateKey = keyData[0].key;
      if (!cert || !privateKey) return xml;

      const infMatch = xml.match(/<infDPS\b([^>]*)>([\s\S]*?)<\/infDPS>/m);
      if (!infMatch) return xml;
      const infAttrs = infMatch[1] || '';
      const infBody = infMatch[2] || '';
      const idMatch = infAttrs.match(/\bId\s*=\s*["']([^"']+)["']/i);
      const infId = idMatch?.[1]?.trim();
      if (!infId) return xml;

      const infXml = `<infDPS${infAttrs}>${infBody}</infDPS>`;

      // Aproximação de canonicalização para assinatura. O validador fará a checagem dos transforms declarados.
      const canonicalInf = infXml.replace(/>\s+</g, '><').trim();
      const digest = forge.md.sha256.create();
      digest.update(canonicalInf, 'utf8');
      const digestValue = forge.util.encode64(digest.digest().bytes());

      const signedInfoXml =
        `<SignedInfo>` +
        `<CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/>` +
        `<SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"/>` +
        `<Reference URI="#${infId}">` +
        `<Transforms>` +
        `<Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"/>` +
        `<Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/>` +
        `</Transforms>` +
        `<DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>` +
        `<DigestValue>${digestValue}</DigestValue>` +
        `</Reference>` +
        `</SignedInfo>`;

      const signMd = forge.md.sha256.create();
      signMd.update(signedInfoXml.replace(/>\s+</g, '><').trim(), 'utf8');
      const signature = privateKey.sign(signMd);
      const signatureValue = forge.util.encode64(signature);

      const certPem = forge.pki.certificateToPem(cert);
      const certB64 = certPem
        .replace(/-----BEGIN CERTIFICATE-----/g, '')
        .replace(/-----END CERTIFICATE-----/g, '')
        .replace(/\r?\n/g, '')
        .trim();

      const signatureXml =
        `<Signature xmlns="http://www.w3.org/2000/09/xmldsig#">` +
        signedInfoXml +
        `<SignatureValue>${signatureValue}</SignatureValue>` +
        `<KeyInfo><X509Data><X509Certificate>${certB64}</X509Certificate></X509Data></KeyInfo>` +
        `</Signature>`;

      // Estrutura XSD: DPS -> infDPS + Signature
      return xml.replace('</DPS>', `${signatureXml}</DPS>`);
    } catch (error) {
      // Mantem fluxo, mas registra para diagnostico quando a assinatura nao for aplicada.
      console.error('[NFS-E][ADN] Falha ao assinar DPS:', error);
      return xml;
    }
  }

  private ensureDpsVersaoAttribute(xml: string): string {
    const source = String(xml || '');
    if (!/<\s*DPS(\s|>)/.test(source)) return source;
    if (/<\s*DPS\b[^>]*\bversao\s*=/.test(source)) return source;
    return source.replace(/<\s*DPS\b([^>]*)>/, (_m, attrs) => `<DPS${attrs} versao="1.00">`);
  }

  private ensureInfDpsVerAplic(xml: string): string {
    let out = String(xml || '');
    if (!out) return out;
    const infMatch = out.match(/<\s*infDPS\b[^>]*>[\s\S]*?<\/\s*infDPS\s*>/m);
    if (!infMatch) return out;
    const infBlock = infMatch[0];

    let normalizedInf = infBlock;

    // Normaliza aliases legados diretamente no XML quando vier payload antigo.
    normalizedInf = normalizedInf
      .replace(/<\s*tomador(\s|>)/g, '<toma$1')
      .replace(/<\s*\/\s*tomador\s*>/g, '</toma>')
      .replace(/<\s*servico(\s|>)/g, '<serv$1')
      .replace(/<\s*\/\s*servico\s*>/g, '</serv>')
      .replace(/<\s*intermediario(\s|>)/g, '<interm$1')
      .replace(/<\s*\/\s*intermediario\s*>/g, '</interm>');

    // Remove tags legadas (layout antigo ABRASF) que quebram o schema nacional.
    const legacyTags = [
      'naturezaOperacao',
      'NaturezaOperacao',
      'regimeEspecialTributacao',
      'RegimeEspecialTributacao',
      'optanteSimplesNacional',
      'OptanteSimplesNacional',
      'incentivadorCultural',
      'IncentivadorCultural',
      'status',
      'Status',
    ];
    for (const tag of legacyTags) {
      const re = new RegExp(`<\\s*${tag}\\s*>[\\s\\S]*?<\\s*\\/\\s*${tag}\\s*>`, 'g');
      normalizedInf = normalizedInf.replace(re, '');
    }

    // Em TCInfoPessoa (toma/interm), o primeiro campo deve ser CNPJ/CPF/NIF/cNaoNIF.
    // Se vier xNome como primeiro, injeta cNaoNIF=0 antes para atender o XSD.
    normalizedInf = normalizedInf.replace(
      /<\s*toma\b([^>]*)>\s*<\s*xNome\s*>/m,
      '<toma$1><cNaoNIF>0</cNaoNIF><xNome>',
    );
    normalizedInf = normalizedInf.replace(
      /<\s*interm\b([^>]*)>\s*<\s*xNome\s*>/m,
      '<interm$1><cNaoNIF>0</cNaoNIF><xNome>',
    );

    // Evita TSCEP inválido em payload legado: nunca enviar CEP vazio.
    normalizedInf = normalizedInf
      .replace(/<\s*CEP\s*\/\s*>/g, '<CEP>11680000</CEP>')
      .replace(/<\s*CEP\s*>\s*<\s*\/\s*CEP\s*>/g, '<CEP>11680000</CEP>');
    normalizedInf = normalizedInf
      .replace(/<\s*fone\s*\/\s*>/g, '<fone>64999999999</fone>')
      .replace(/<\s*fone\s*>\s*<\s*\/\s*fone\s*>/g, '<fone>64999999999</fone>');
    const hasVerAplic = /<\s*verAplic\s*>[\s\S]*?<\/\s*verAplic\s*>/m.test(normalizedInf);
    const dCompetPos = normalizedInf.search(/<\s*dCompet\s*>/m);
    const verAplicPos = normalizedInf.search(/<\s*verAplic\s*>/m);

    // Se já existe verAplic porém após dCompet, move para antes de dCompet.
    if (hasVerAplic && dCompetPos >= 0 && verAplicPos > dCompetPos) {
      const verTag = normalizedInf.match(/<\s*verAplic\s*>[\s\S]*?<\/\s*verAplic\s*>/m)?.[0] || '';
      if (verTag) {
        normalizedInf = normalizedInf.replace(verTag, '');
        normalizedInf = normalizedInf.replace(/<\s*dCompet\s*>/m, `${verTag}<dCompet>`);
      }
    }

    // Se não existe verAplic, insere antes de dCompet (ou após dhEmi).
    if (!hasVerAplic) {
      if (/<\s*dCompet\s*>/m.test(normalizedInf)) {
        normalizedInf = normalizedInf.replace(/<\s*dCompet\s*>/m, '<verAplic>AQUATICKET_1.0</verAplic><dCompet>');
      } else if (/<\s*dhEmi\s*>[\s\S]*?<\/\s*dhEmi\s*>/m.test(normalizedInf)) {
        normalizedInf = normalizedInf.replace(
          /(<\s*dhEmi\s*>[\s\S]*?<\/\s*dhEmi\s*>)/m,
          '$1<verAplic>AQUATICKET_1.0</verAplic>',
        );
      } else {
        normalizedInf = normalizedInf.replace(/<\s*infDPS\b([^>]*)>/m, '<infDPS$1><verAplic>AQUATICKET_1.0</verAplic>');
      }
    }

    return out.replace(infBlock, normalizedInf);
  }

  private normalizeDpsXmlGzipB64(rawB64: string): string {
    const raw = String(rawB64 || '').trim();
    if (!raw) return raw;
    try {
      const gz = Buffer.from(raw, 'base64');
      const xml = zlib.gunzipSync(gz).toString('utf-8');
      const normalizedXml = this.ensureInfDpsVerAplic(this.ensureDpsVersaoAttribute(xml));
      if (normalizedXml === xml) return raw;
      return zlib.gzipSync(Buffer.from(normalizedXml, 'utf-8')).toString('base64');
    } catch {
      return raw;
    }
  }

  async healthCheck() {
    const base = this.getBaseUrl();
    if (!base) throw new Error('URL base da NFS-e nao configurada.');
    const cnpj = String(this.config.cnpjConsulta || '').replace(/\D/g, '');
    const query = new URLSearchParams();
    if (cnpj) query.set('cnpjConsulta', cnpj);
    query.set('lote', 'true');

    const candidates = this.buildBaseCandidates(base);
    if (!candidates.length) throw new Error('URL base da NFS-e invalida.');
    const urlCandidates = this.buildDfeUrlCandidates(candidates, '1', query);

    const tried: Array<{ url: string; status: number }> = [];
    let lastError: Error | null = null;
    let lastResponse: ApiResponse | null = null;

    for (const url of urlCandidates) {
      try {
        const response = await this.request('GET', url);
        tried.push({ url, status: response.status });
        lastResponse = response;
        if (response.status !== 404) {
          return { ...response, url, tried };
        }
      } catch (error) {
        lastError = error as Error;
      }
    }

    if (lastResponse) {
      return { ...lastResponse, url: tried[tried.length - 1]?.url || '', tried };
    }
    if (lastError) throw lastError;
    throw new Error('Falha ao testar conectividade NFS-e.');
  }

  async consultarPorNsu(nsu: number | string, cnpjConsulta?: string, lote = true) {
    const base = this.getBaseUrl();
    const query = new URLSearchParams();
    const cnpj = String(cnpjConsulta || this.config.cnpjConsulta || '').replace(/\D/g, '');
    if (cnpj) query.set('cnpjConsulta', cnpj);
    query.set('lote', lote ? 'true' : 'false');
    const candidates = this.buildBaseCandidates(base);
    const urlCandidates = this.buildDfeUrlCandidates(candidates, String(nsu), query);
    let last: ApiResponse | null = null;
    for (const url of urlCandidates) {
      const response = await this.request('GET', url);
      last = response;
      if (response.status !== 404) return response;
    }
    return last || (await this.request('GET', urlCandidates[0]));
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
    const baseCandidates = this.buildBaseCandidates(base);
    const urlCandidates = new Set<string>();
    for (const candidate of baseCandidates) {
      const clean = String(candidate || '').replace(/\/+$/, '');
      if (!clean) continue;
      urlCandidates.add(`${clean}/nfse`);
      urlCandidates.add(`${clean}/NFSe`);
      urlCandidates.add(`${clean}/Nfse`);
      urlCandidates.add(`${clean}/contribuintes/nfse`);
      urlCandidates.add(`${clean}/contribuintes/NFSe`);
      urlCandidates.add(`${clean}/contribuintes/Nfse`);
    }

    const tried: Array<{ url: string; status: number }> = [];
    let lastResponse: ApiResponse | null = null;
    let bestNon404: ApiResponse | null = null;
    let bestNon404Url: string | undefined;
    const normalizeBody = () => {
      // Padrão esperado na API nacional: JSON com dpsXmlGZipB64.
      if (payload && typeof payload === 'object') {
        const obj = payload as Record<string, unknown>;
        // Prioriza sempre o dps estruturado para evitar reutilização de dpsXmlGZipB64 antigo.
        if (obj.dps && typeof obj.dps === 'object') {
          const xml = this.buildDpsXmlFromPayload(obj);
          if (xml) {
            const signedXml = this.trySignDpsXml(xml);
            const gz = zlib.gzipSync(Buffer.from(signedXml, 'utf-8'));
            return {
              body: { dpsXmlGZipB64: gz.toString('base64') },
              contentType: 'application/json',
            };
          }
        }
        if (typeof obj.dpsXmlGZipB64 === 'string' && obj.dpsXmlGZipB64.trim()) {
          return {
            body: { dpsXmlGZipB64: this.normalizeDpsXmlGzipB64(obj.dpsXmlGZipB64.trim()) },
            contentType: 'application/json',
          };
        }
        if (typeof obj.pedidoRegistroEventoXmlGZipB64 === 'string' && obj.pedidoRegistroEventoXmlGZipB64.trim()) {
          return {
            body: { pedidoRegistroEventoXmlGZipB64: obj.pedidoRegistroEventoXmlGZipB64.trim() },
            contentType: 'application/json',
          };
        }
      }

      // Se vier XML bruto, converte automaticamente para GZip+Base64.
      if (typeof payload === 'string' && payload.trim().startsWith('<')) {
        const xml = payload.trim();
        const signedXml = this.trySignDpsXml(xml);
        const gz = zlib.gzipSync(Buffer.from(signedXml, 'utf-8'));
        return {
          body: { dpsXmlGZipB64: gz.toString('base64') },
          contentType: 'application/json',
        };
      }

      // Mantém legado (será rejeitado com mensagem mais clara no servidor).
      return { body: payload, contentType };
    };
    const normalized = normalizeBody();

    for (const url of Array.from(urlCandidates)) {
      const response = await this.request('POST', url, normalized.body, normalized.contentType);
      tried.push({ url, status: response.status });
      lastResponse = response;
      if (response.status !== 404 && !bestNon404) {
        bestNon404 = response;
        bestNon404Url = url;
      }

      const dataObj =
        response.data && typeof response.data === 'object'
          ? (response.data as { erros?: Array<{ Codigo?: string }> })
          : null;
      const hasE4007 = Boolean(
        dataObj?.erros?.some((err) => String(err?.Codigo || '').toUpperCase() === 'E4007'),
      );

      // Continua tentando apenas em casos típicos de rota/autenticação por endpoint.
      if (response.status === 404 || hasE4007) {
        continue;
      }
      return { ...response, url, tried };
    }

    if (bestNon404) {
      return { ...bestNon404, url: bestNon404Url, tried };
    }
    return { ...(lastResponse || { status: 500, data: { message: 'Falha ao emitir NFS-e.' } }), url: tried[tried.length - 1]?.url, tried };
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
    const chave = String(chaveAcesso || '').trim();
    if (!chave) throw new Error('Chave de acesso obrigatoria.');
    const base = this.getBaseUrl();
    const baseCandidates = this.buildBaseCandidates(base);
    const urlCandidates = new Set<string>();
    for (const candidate of baseCandidates) {
      const clean = String(candidate || '').replace(/\/+$/, '');
      if (!clean) continue;
      urlCandidates.add(`${clean}/nfse/${encodeURIComponent(chave)}/eventos`);
      urlCandidates.add(`${clean}/NFSe/${encodeURIComponent(chave)}/Eventos`);
      urlCandidates.add(`${clean}/Nfse/${encodeURIComponent(chave)}/Eventos`);
    }

    const normalizeBody = () => {
      if (payload && typeof payload === 'object') {
        const obj = payload as Record<string, unknown>;
        if (typeof obj.pedidoRegistroEventoXmlGZipB64 === 'string' && obj.pedidoRegistroEventoXmlGZipB64.trim()) {
          return {
            body: { pedidoRegistroEventoXmlGZipB64: obj.pedidoRegistroEventoXmlGZipB64.trim() },
            contentType: 'application/json',
          };
        }
        if (typeof obj.motivo === 'string') {
          const xml = this.buildCancelEventoXml(chave, String(obj.motivo || '').trim());
          const gz = zlib.gzipSync(Buffer.from(xml, 'utf-8'));
          return {
            body: { pedidoRegistroEventoXmlGZipB64: gz.toString('base64') },
            contentType: 'application/json',
          };
        }
      }
      if (typeof payload === 'string' && payload.trim().startsWith('<')) {
        const xml = payload.trim();
        const gz = zlib.gzipSync(Buffer.from(xml, 'utf-8'));
        return {
          body: { pedidoRegistroEventoXmlGZipB64: gz.toString('base64') },
          contentType: 'application/json',
        };
      }
      return { body: payload, contentType };
    };
    const normalized = normalizeBody();

    const tried: Array<{ url: string; status: number }> = [];
    let lastResponse: ApiResponse | null = null;
    let bestNon404: ApiResponse | null = null;
    let bestNon404Url: string | undefined;

    for (const url of Array.from(urlCandidates)) {
      const response = await this.request('POST', url, normalized.body, normalized.contentType);
      tried.push({ url, status: response.status });
      lastResponse = response;
      if (response.status !== 404 && !bestNon404) {
        bestNon404 = response;
        bestNon404Url = url;
      }
      if (response.status !== 404) {
        return { ...response, url, tried };
      }
    }

    if (bestNon404) return { ...bestNon404, url: bestNon404Url, tried };
    return { ...(lastResponse || { status: 500, data: { message: 'Falha ao registrar evento NFS-e.' } }), url: tried[tried.length - 1]?.url, tried };
  }
}
