import fs from 'fs';
import https from 'https';
import path from 'path';
import zlib from 'zlib';
import { create } from 'xmlbuilder2';
import forge from 'node-forge';
import { SignedXml } from 'xml-crypto';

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
  defaultPrestadorCnpj?: string;
  defaultPrestadorInscricaoMunicipal?: string;
  defaultPrestadorTaxRegime?: string;
  defaultEventStreet?: string;
  defaultEventNumber?: string;
  defaultEventComplement?: string;
  defaultEventNeighborhood?: string;
  defaultEventCity?: string;
  defaultEventState?: string;
  defaultEventZipCode?: string;
  defaultPisRate?: number;
  defaultCofinsRate?: number;
  defaultPisCofinsCst?: string;
  defaultTpRetPisCofins?: string;
  defaultNbsCode?: string;
  defaultApproxTaxFederalPercent?: number;
  defaultApproxTaxStatePercent?: number;
  defaultApproxTaxMunicipalPercent?: number;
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
  private lastSignedDpsXml: string | null = null;
  private lastSignedCancelEventoXml: string | null = null;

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

  private buildSefinBaseCandidates(base: string): string[] {
    return this.buildBaseCandidates(base).filter((candidate) => !/^https:\/\/adn\./i.test(String(candidate || '').trim()));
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

  private buildParametrizacaoBaseCandidates(base: string): string[] {
    const baseCandidates = this.buildBaseCandidates(base);
    const out = new Set<string>();
    for (const candidate of baseCandidates) {
      const clean = String(candidate || '').replace(/\/+$/, '');
      if (!clean) continue;

      if (/\/parametrizacao$/i.test(clean)) {
        out.add(clean);
        continue;
      }

      if (/\/api\/sefinnacional$/i.test(clean) || /\/sefinnacional$/i.test(clean)) {
        out.add(clean.replace(/\/api\/sefinnacional$/i, '/parametrizacao'));
        out.add(clean.replace(/\/sefinnacional$/i, '/parametrizacao'));
        continue;
      }

      out.add(`${clean}/parametrizacao`);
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
    const sanitizeCep = (raw: unknown, fallback = ''): string => {
      const digits = String(raw || '').replace(/\D/g, '').slice(0, 8);
      return digits || fallback;
    };
    const prestCep = sanitizeCep(prestadorObj.cep, '');
    const sanitizeFone = (raw: unknown, fallback = '64999999999'): string => {
      const digits = String(raw || '').replace(/\D/g, '');
      return digits || fallback;
    };
    const hasPlaceholderToken = (raw: unknown): boolean => String(raw || '').toUpperCase().includes('PREENCHER_');
    const prestFone = sanitizeFone(prestadorObj.telefone, '64999999999');
    const prestEmail = String(prestadorObj.email || '').trim() || 'fiscal@aquaticket.local';
    const prestNome = String(prestadorObj.razaoNome || prestadorObj.xNome || 'PRESTADOR').trim();
    const prestIm = String(prestadorObj.inscricaoMunicipal || '').replace(/\D/g, '').trim();
    const defaultPrestadorIsSimples =
      String(this.config.defaultPrestadorTaxRegime || '').toUpperCase() === 'SIMPLES_NACIONAL'
      || String(this.config.defaultPrestadorTaxRegime || '').toUpperCase() === 'MEI';
    const regTribRaw = normalizedInfDps.regTrib;
    const opSimpNacRaw = (regTribRaw && typeof regTribRaw === 'object'
      ? (regTribRaw as Record<string, unknown>).opSimpNac
      : undefined) ?? (
        this.config.defaultPrestadorTaxRegime
          ? (defaultPrestadorIsSimples ? '3' : '1')
          : (normalizedInfDps.optanteSimplesNacional ? '3' : '1')
      );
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
      ...(prestIm ? { IM: prestIm } : {}),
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
    const tomadorAnonimo = tomadorDoc.length !== 14 && tomadorDoc.length !== 11;
    const tomadorEnderecoValido =
      !tomadorAnonimo
      && Object.keys(tomadorEndereco).length > 0
      && !hasPlaceholderToken(tomadorEndereco.logradouro)
      && !hasPlaceholderToken(tomadorEndereco.bairro)
      && !hasPlaceholderToken(tomadorEndereco.cep)
      && String(tomadorEndereco.cep || '').replace(/\D/g, '').length === 8;
    const tomadorTelefone = !hasPlaceholderToken(tomadorObj.telefone)
      ? sanitizeFone(tomadorObj.telefone, '')
      : '';
    const tomadorEmail = !hasPlaceholderToken(tomadorObj.email)
      ? String(tomadorObj.email || '').trim()
      : '';
    const tomaNode: Record<string, unknown> | undefined = Object.keys(tomadorObj).length
      ? {
          ...(tomadorDoc.length === 14 ? { CNPJ: tomadorDoc } : {}),
          ...(tomadorDoc.length === 11 ? { CPF: tomadorDoc } : {}),
          ...(tomadorAnonimo ? { cNaoNIF: '2' } : {}),
          ...(tomadorObj.inscricaoMunicipal ? { IM: String(tomadorObj.inscricaoMunicipal) } : {}),
          xNome: String(tomadorObj.razaoNome || tomadorObj.xNome || 'CONSUMIDOR NAO IDENTIFICADO'),
          ...(tomadorEnderecoValido
            ? {
                end: {
                  endNac: {
                    cMun: String(tomadorEndereco.codigoMunicipio || '').replace(/\D/g, ''),
                    CEP: sanitizeCep(tomadorEndereco.cep, ''),
                  },
                  xLgr: String(tomadorEndereco.logradouro || 'NAO INFORMADO'),
                  nro: String(tomadorEndereco.numero || 'S/N'),
                  ...(tomadorEndereco.complemento ? { xCpl: String(tomadorEndereco.complemento) } : {}),
                  xBairro: String(tomadorEndereco.bairro || 'CENTRO'),
                },
              }
            : {}),
          ...(tomadorTelefone ? { fone: tomadorTelefone } : {}),
          ...(tomadorEmail ? { email: tomadorEmail } : {}),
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

      const cLocPrestacao = String(servLegacy.codigoMunicipioPrestacao || normalizedInfDps.cLocEmi || prestadorObj.codigoMunicipio || '')
        .replace(/\D/g, '');
      const rawCodNac = String(
        servLegacy.codigoServicoMunicipio
        || servLegacy.itemListaServico
        || servLegacy.codigoTributacaoMunicipio
        || '',
      );
      const cTribNacDigits = rawCodNac.replace(/\D/g, '').padEnd(6, '0').slice(0, 6) || '120000';
      const cTribMun = String(servLegacy.codigoTributacaoMunicipio || '').replace(/\D/g, '');
      const cNBS = String(
        servLegacy.cNBS
        || servLegacy.cNbs
        || servLegacy.codigoNbs
        || servLegacy.nbs
        || (cTribNacDigits === '120801' ? (this.config.defaultNbsCode || '118066300') : ''),
      ).replace(/\D/g, '').slice(0, 9);
      const xDescServ = String(servLegacy.discriminacao || servLegacy.descricao || 'Servico prestado');
      const shouldIncludeAtvEvento = cTribNacDigits.startsWith('12');
      const eventStart = String(
        servLegacy.dataInicioEvento
        || servLegacy.dataInicial
        || normalizedInfDps.dCompet
        || normalizedInfDps.competencia
        || new Date().toISOString().slice(0, 10),
      ).slice(0, 10);
      const eventEnd = String(
        servLegacy.dataFimEvento
        || servLegacy.dataFinal
        || servLegacy.dataFim
        || eventStart,
      ).slice(0, 10);
      const eventDesc = String(
        servLegacy.descricaoEvento
        || servLegacy.nomeEvento
        || xDescServ,
      ).trim() || 'Atividade de evento';
      const inheritedEventZip = String(this.config.defaultEventZipCode || '').replace(/\D/g, '').slice(0, 8);
      const eventZip = String(
        servLegacy.cepEvento
        || inheritedEventZip
        || '',
      ).replace(/\D/g, '').slice(0, 8);
      const eventStreet = String(
        servLegacy.logradouroEvento
        || this.config.defaultEventStreet
        || '',
      ).trim();
      const eventNumber = String(
        servLegacy.numeroEvento
        || this.config.defaultEventNumber
        || '',
      ).trim();
      const eventNeighborhood = String(
        servLegacy.bairroEvento
        || this.config.defaultEventNeighborhood
        || '',
      ).trim();
      const eventComplement = String(
        servLegacy.complementoEvento
        || this.config.defaultEventComplement
        || '',
      ).trim();

      return {
        locPrest: {
          cLocPrestacao: cLocPrestacao || '',
        },
        cServ: {
          cTribNac: cTribNacDigits,
          ...(cTribMun ? { cTribMun } : {}),
          xDescServ,
          ...(cNBS ? { cNBS } : {}),
        },
        ...(shouldIncludeAtvEvento
          ? {
              atvEvento: {
                xNome: eventDesc.slice(0, 255),
                dtIni: eventStart,
                dtFim: eventEnd,
                end: {
                  CEP: eventZip || '',
                  xLgr: eventStreet || '',
                  nro: eventNumber || '',
                  ...(eventComplement ? { xCpl: eventComplement } : {}),
                  xBairro: eventNeighborhood || '',
                },
              },
            }
          : {}),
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
      const normalizePercent = (value: unknown): number => {
        const n = Number(value);
        if (!Number.isFinite(n)) return 0;
        return Math.abs(n) <= 1 ? n * 100 : n;
      };
      const toAliq = (value: unknown): string => {
        return normalizePercent(value).toFixed(2);
      };
      const roundMoney = (value: number): string => {
        if (!Number.isFinite(value)) return '0.00';
        return value.toFixed(2);
      };
      const vServNumber = Number(
        servLegacy?.valorServicos
        ?? normalizedInfDps.valorServicos
        ?? normalizedInfDps.total
        ?? 0,
      );
      const vServ = toMoney(vServNumber);
      const vBCNumber = Number(
        servLegacy?.baseCalculo
        ?? normalizedInfDps.baseCalculo
        ?? vServNumber
        ?? 0,
      );
      const vBCPisCofinsNumber = Number(
        servLegacy?.baseCalculoPisCofins
        ?? normalizedInfDps.baseCalculoPisCofins
        ?? servLegacy?.valorServicos
        ?? normalizedInfDps.valorServicos
        ?? vBCNumber
        ?? 0,
      );
      const tribIssqn = String(
        servLegacy?.tribISSQN
        ?? normalizedInfDps.tribISSQN
        ?? '1',
      );
      const explicitTpRetIssqn = servLegacy?.tpRetISSQN ?? normalizedInfDps.tpRetISSQN;
      const legacyIssRetido = String(
        servLegacy?.issRetido
        ?? normalizedInfDps.issRetido
        ?? '',
      ).trim();
      const tpRetIssqn = String(
        explicitTpRetIssqn
        ?? (legacyIssRetido === '2' ? '1' : legacyIssRetido === '1' ? '2' : '1'),
      );
      const aliquotaPercent = normalizePercent(
        servLegacy?.aliquota
        ?? normalizedInfDps.aliquota
        ?? 0,
      );
      const pAliq = aliquotaPercent.toFixed(2);
      const pAliqPis = normalizePercent(
        servLegacy?.aliquotaPis
        ?? normalizedInfDps.aliquotaPis
        ?? this.config.defaultPisRate
        ?? 0.65,
      );
      const pAliqCofins = normalizePercent(
        servLegacy?.aliquotaCofins
        ?? normalizedInfDps.aliquotaCofins
        ?? this.config.defaultCofinsRate
        ?? 3,
      );
      const explicitPis = Number(servLegacy?.valorPis ?? normalizedInfDps.valorPis);
      const explicitCofins = Number(servLegacy?.valorCofins ?? normalizedInfDps.valorCofins);
      const calculatedPis = Number(((vBCPisCofinsNumber || 0) * pAliqPis) / 100);
      const calculatedCofins = Number(((vBCPisCofinsNumber || 0) * pAliqCofins) / 100);
      const vPisNumber = Number.isFinite(explicitPis) && explicitPis > 0 ? explicitPis : calculatedPis;
      const vCofinsNumber = Number.isFinite(explicitCofins) && explicitCofins > 0 ? explicitCofins : calculatedCofins;
      const pTotTribFed = normalizePercent(
        servLegacy?.pTotTribFed
        ?? servLegacy?.totalTributosFederalPercent
        ?? normalizedInfDps.pTotTribFed
        ?? normalizedInfDps.totalTributosFederalPercent
        ?? this.config.defaultApproxTaxFederalPercent
        ?? 13.45,
      );
      const pTotTribEst = normalizePercent(
        servLegacy?.pTotTribEst
        ?? servLegacy?.totalTributosEstadualPercent
        ?? normalizedInfDps.pTotTribEst
        ?? normalizedInfDps.totalTributosEstadualPercent
        ?? this.config.defaultApproxTaxStatePercent
        ?? 0,
      );
      const pTotTribMun = normalizePercent(
        servLegacy?.pTotTribMun
        ?? servLegacy?.totalTributosMunicipalPercent
        ?? normalizedInfDps.pTotTribMun
        ?? normalizedInfDps.totalTributosMunicipalPercent
        ?? this.config.defaultApproxTaxMunicipalPercent
        ?? 4.37,
      );
      const tribFedNode = {
        piscofins: {
          CST: String(
            servLegacy?.cstPisCofins
            ?? normalizedInfDps.cstPisCofins
            ?? this.config.defaultPisCofinsCst
            ?? '01',
          ).padStart(2, '0'),
          vBCPisCofins: roundMoney(vBCPisCofinsNumber),
          pAliqPis: pAliqPis.toFixed(2),
          pAliqCofins: pAliqCofins.toFixed(2),
          vPis: roundMoney(vPisNumber),
          vCofins: roundMoney(vCofinsNumber),
          tpRetPisCofins: String(
            servLegacy?.tpRetPisCofins
            ?? normalizedInfDps.tpRetPisCofins
            ?? this.config.defaultTpRetPisCofins
            ?? '0',
          ),
        },
      };
      const shouldIncludeAliquota = opSimpNac === '3';
      const totTribNode = opSimpNac === '3'
        ? { indTotTrib: '0' }
        : {
            pTotTrib: {
              pTotTribFed: pTotTribFed.toFixed(2),
              pTotTribEst: pTotTribEst.toFixed(2),
              pTotTribMun: pTotTribMun.toFixed(2),
            },
          };
      return {
        vServPrest: {
          vServ,
        },
        trib: {
          tribMun: {
            tribISSQN: ['1', '2', '3', '4'].includes(tribIssqn) ? tribIssqn : '1',
            tpRetISSQN: ['1', '2', '3'].includes(tpRetIssqn) ? tpRetIssqn : '1',
            ...(shouldIncludeAliquota ? { pAliq } : {}),
          },
          tribFed: tribFedNode,
          totTrib: totTribNode,
        },
      } as Record<string, unknown>;
    })();

    const intermNode =
      normalizedInfDps.intermediario && typeof normalizedInfDps.intermediario === 'object' && !Array.isArray(normalizedInfDps.intermediario)
        ? (normalizedInfDps.intermediario as Record<string, unknown>)
        : (normalizedInfDps.interm && typeof normalizedInfDps.interm === 'object' && !Array.isArray(normalizedInfDps.interm)
          ? (normalizedInfDps.interm as Record<string, unknown>)
          : undefined);
    const issueDate = this.normalizeIssueDateForProcessing(
      normalizedInfDps.dhEmi || normalizedInfDps.dataEmissao,
    );
    const orderedInfDps: Record<string, unknown> = {
      '@Id': finalId,
      tpAmb: String(normalizedInfDps.tpAmb || envTpAmb),
      dhEmi: this.formatTsDateTimeUtc(issueDate),
      verAplic: String(normalizedInfDps.verAplic || 'AQUATICKET_1.0'),
      serie: String(normalizedInfDps.serie || dpsObj.serie || '900'),
      nDPS: String(normalizedInfDps.nDPS || normalizedInfDps.numero || dpsObj.numero || '1'),
      dCompet: String(normalizedInfDps.dCompet || normalizedInfDps.competencia || new Date().toISOString().slice(0, 10)).slice(0, 10),
      tpEmit: String(normalizedInfDps.tpEmit || '1'),
      cLocEmi: String(normalizedInfDps.cLocEmi || prestadorObj.codigoMunicipio || '').replace(/\D/g, ''),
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

  public previewDpsXml(payload: unknown, contentType = 'application/json'): string | null {
    if (typeof payload === 'string') {
      const trimmed = payload.trim();
      if (!trimmed) return null;
      if (trimmed.startsWith('<')) return trimmed;
      if (contentType.toLowerCase().includes('json')) {
        try {
          const parsed = JSON.parse(trimmed) as Record<string, unknown>;
          return this.previewDpsXml(parsed, contentType);
        } catch {
          return null;
        }
      }
      return null;
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    const obj = payload as Record<string, unknown>;

    if (typeof obj.dpsXmlGZipB64 === 'string' && obj.dpsXmlGZipB64.trim()) {
      try {
        return zlib.gunzipSync(Buffer.from(obj.dpsXmlGZipB64.trim(), 'base64')).toString('utf-8');
      } catch {
        return null;
      }
    }

    if (obj.dps && typeof obj.dps === 'object' && !Array.isArray(obj.dps)) {
      return this.buildDpsXmlFromPayload(obj);
    }

    return null;
  }

  private buildCancelEventoXml(chaveAcesso: string, payload?: { motivo?: string; cMotivo?: string; versao?: string }): string {
    const chave = String(chaveAcesso || '').replace(/\D/g, '');
    const versao = String(payload?.versao || '1.01').trim() || '1.01';
    const cnpjAutor =
      String(this.config.defaultPrestadorCnpj || this.config.cnpjConsulta || '').replace(/\D/g, '')
      || String(chave.slice(8, 22) || '').replace(/\D/g, '');
    if (cnpjAutor.length !== 14) {
      throw new Error('CNPJ do autor do evento nao configurado para o cancelamento da NFS-e.');
    }

    const cMotivoInformado = String(payload?.cMotivo || '').trim();
    const cMotivo = cMotivoInformado === '1' || cMotivoInformado === '2' || cMotivoInformado === '9'
      ? cMotivoInformado
      : '1';
    const motivoBase = String(payload?.motivo || '').trim() || 'Cancelamento operacional';
    const xMotivo = motivoBase.length >= 15 ? motivoBase : `${motivoBase} - ajuste operacional`;
    const tipoEvento = '101101';
    const infPedRegId = `PRE${chave}${tipoEvento}`;

    const doc = create()
      .dec({ version: '1.0', encoding: 'UTF-8' })
      .ele('pedRegEvento', { xmlns: 'http://www.sped.fazenda.gov.br/nfse', versao });
    const infPedReg = doc.ele('infPedReg', { Id: infPedRegId });
    infPedReg.ele('tpAmb').txt(this.config.environment === 'PRODUCAO' ? '1' : '2').up();
    infPedReg.ele('verAplic').txt('AQUATICKET_1.0').up();
    infPedReg.ele('dhEvento').txt(this.formatDateWithOffset(new Date(), -180)).up();
    infPedReg.ele('CNPJAutor').txt(cnpjAutor).up();
    infPedReg.ele('chNFSe').txt(chave).up();
    const e101101 = infPedReg.ele('e101101');
    e101101.ele('xDesc').txt('Cancelamento de NFS-e').up();
    e101101.ele('cMotivo').txt(cMotivo).up();
    e101101.ele('xMotivo').txt(xMotivo).up();

    return this.trySignXmlById(doc.end({ prettyPrint: false }), "//*[local-name(.)='infPedReg']", infPedRegId, versao, {
      afterXPath: "/*[local-name(.)='pedRegEvento']/*[local-name(.)='infPedReg']",
      persistArtifactBaseName: 'last_nfse_cancel_evento',
    });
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

  private normalizeIssueDateForProcessing(input?: unknown): Date {
    const raw = String(input || '').trim();
    const now = new Date();
    // Mantem uma pequena folga para evitar rejeicao por diferenca de relogio
    // entre o equipamento do operador e o horario de processamento da SEFIN.
    const safeNow = new Date(now.getTime() - 30_000);
    const parsed = raw ? new Date(raw) : safeNow;
    if (Number.isNaN(parsed.getTime())) {
      return safeNow;
    }
    return parsed.getTime() > safeNow.getTime() ? safeNow : parsed;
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
      const idMatch = infAttrs.match(/\bId\s*=\s*["']([^"']+)["']/i);
      const infId = idMatch?.[1]?.trim();
      if (!infId) return xml;

      const versaoMatch = xml.match(/<\s*DPS\b[^>]*\bversao\s*=\s*["']([^"']+)["']/i);
      const versao = String(versaoMatch?.[1] || '').trim() || '1.00';
      const useLegacySha1 = versao === '1.00';

      // Aproximação de canonicalização para assinatura. O validador fará a checagem dos transforms declarados.
      const signatureMethodAlgorithm = useLegacySha1
        ? 'http://www.w3.org/2000/09/xmldsig#rsa-sha1'
        : 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256';
      const digestMethodAlgorithm = useLegacySha1
        ? 'http://www.w3.org/2000/09/xmldsig#sha1'
        : 'http://www.w3.org/2001/04/xmlenc#sha256';

      const certPem = forge.pki.certificateToPem(cert);
      const privateKeyPem = forge.pki.privateKeyToPem(privateKey);
      const signer = new SignedXml({
        privateKey: privateKeyPem,
        publicCert: certPem,
        signatureAlgorithm: signatureMethodAlgorithm,
        canonicalizationAlgorithm: 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
      });

      signer.idAttributes = ['Id'];
      signer.addReference({
        xpath: "//*[local-name(.)='infDPS']",
        transforms: [
          'http://www.w3.org/2000/09/xmldsig#enveloped-signature',
          'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
        ],
        digestAlgorithm: digestMethodAlgorithm,
        uri: `#${infId}`,
      });

      signer.computeSignature(xml, {
        location: {
          reference: "/*[local-name(.)='DPS']/*[local-name(.)='infDPS']",
          action: 'after',
        },
      });

      const signedXml = signer.getSignedXml();
      this.lastSignedDpsXml = signedXml;
      this.persistLastSignedArtifacts(signedXml);
      return signedXml;
    } catch (error) {
      // Mantem fluxo, mas registra para diagnostico quando a assinatura nao for aplicada.
      console.error('[NFS-E][ADN] Falha ao assinar DPS:', error);
      return xml;
    }
  }

  private persistLastSignedArtifacts(xml: string) {
    try {
      const runtimeDir = path.resolve(process.cwd(), 'runtime');
      if (!fs.existsSync(runtimeDir)) {
        fs.mkdirSync(runtimeDir, { recursive: true });
      }
      fs.writeFileSync(path.join(runtimeDir, 'last_nfse_signed_dps.xml'), xml, 'utf8');
      const gz = zlib.gzipSync(Buffer.from(xml, 'utf-8'));
      fs.writeFileSync(path.join(runtimeDir, 'last_nfse_signed_dps_gzip_b64.txt'), gz.toString('base64'), 'utf8');
    } catch (error) {
      console.error('[NFS-E][ADN] Falha ao persistir artefatos assinados:', error);
    }
  }

  private trySignXmlById(
    xml: string,
    xpath: string,
    id: string,
    versao: string,
    options: { afterXPath: string; persistArtifactBaseName: string },
  ): string {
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

    const useLegacySha1 = versao === '1.00';
    const signatureMethodAlgorithm = useLegacySha1
      ? 'http://www.w3.org/2000/09/xmldsig#rsa-sha1'
      : 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256';
    const digestMethodAlgorithm = useLegacySha1
      ? 'http://www.w3.org/2000/09/xmldsig#sha1'
      : 'http://www.w3.org/2001/04/xmlenc#sha256';

    const certPem = forge.pki.certificateToPem(cert);
    const privateKeyPem = forge.pki.privateKeyToPem(privateKey);
    const signer = new SignedXml({
      privateKey: privateKeyPem,
      publicCert: certPem,
      signatureAlgorithm: signatureMethodAlgorithm,
      canonicalizationAlgorithm: 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
    });

    signer.idAttributes = ['Id'];
    signer.addReference({
      xpath,
      transforms: [
        'http://www.w3.org/2000/09/xmldsig#enveloped-signature',
        'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
      ],
      digestAlgorithm: digestMethodAlgorithm,
      uri: `#${id}`,
    });

    signer.computeSignature(xml, {
      location: {
        reference: options.afterXPath,
        action: 'after',
      },
    });

    const signedXml = signer.getSignedXml();
    if (options.persistArtifactBaseName === 'last_nfse_cancel_evento') {
      this.lastSignedCancelEventoXml = signedXml;
    }
    this.persistNamedSignedArtifacts(signedXml, options.persistArtifactBaseName);
    return signedXml;
  }

  private persistNamedSignedArtifacts(xml: string, artifactBaseName: string) {
    try {
      const runtimeDir = path.resolve(process.cwd(), 'runtime');
      if (!fs.existsSync(runtimeDir)) {
        fs.mkdirSync(runtimeDir, { recursive: true });
      }
      fs.writeFileSync(path.join(runtimeDir, `${artifactBaseName}.xml`), xml, 'utf8');
      const gz = zlib.gzipSync(Buffer.from(xml, 'utf-8'));
      fs.writeFileSync(path.join(runtimeDir, `${artifactBaseName}_gzip_b64.txt`), gz.toString('base64'), 'utf8');
    } catch (error) {
      console.error('[NFS-E][ADN] Falha ao persistir artefatos assinados:', error);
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
    // Quando nao houver documento, usa motivo valido de nao exigencia do NIF.
    normalizedInf = normalizedInf.replace(
      /<\s*toma\b([^>]*)>\s*<\s*xNome\s*>/m,
      '<toma$1><cNaoNIF>2</cNaoNIF><xNome>',
    );
    normalizedInf = normalizedInf.replace(
      /<\s*interm\b([^>]*)>\s*<\s*xNome\s*>/m,
      '<interm$1><cNaoNIF>2</cNaoNIF><xNome>',
    );

    // Evita TSCEP inválido em payload legado: nunca enviar CEP vazio.
    normalizedInf = normalizedInf
      .replace(/<\s*CEP\s*\/\s*>/g, '<CEP></CEP>')
      .replace(/<\s*CEP\s*>\s*<\s*\/\s*CEP\s*>/g, '<CEP></CEP>');
    normalizedInf = normalizedInf
      .replace(/<\s*fone\s*\/\s*>/g, '<fone></fone>')
      .replace(/<\s*fone\s*>\s*<\s*\/\s*fone\s*>/g, '<fone></fone>');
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

  async consultarConvenioMunicipal(codigoMunicipio: string) {
    const codigo = String(codigoMunicipio || '').replace(/\D/g, '');
    if (codigo.length !== 7) {
      throw new Error('Codigo do municipio invalido. Informe o codigo IBGE com 7 digitos.');
    }

    const base = this.getBaseUrl();
    const baseCandidates = this.buildParametrizacaoBaseCandidates(base);
    if (!baseCandidates.length) {
      throw new Error('URL base da parametrizacao municipal nao configurada.');
    }

    const tried: Array<{ url: string; status: number }> = [];
    let lastResponse: ApiResponse | null = null;
    let bestNon404: ApiResponse | null = null;
    let bestNon404Url: string | undefined;

    for (const candidate of baseCandidates) {
      const url = `${candidate}/parametros_municipais/${encodeURIComponent(codigo)}/convenio`;
      const response = await this.request('GET', url);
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

    if (bestNon404) {
      return { ...bestNon404, url: bestNon404Url, tried };
    }
    return {
      ...(lastResponse || { status: 500, data: { message: 'Falha ao consultar convenio municipal.' } }),
      url: tried[tried.length - 1]?.url,
      tried,
    };
  }

  async emitirNfse(payload: unknown, contentType = 'application/json') {
    const base = this.getBaseUrl();
    const baseCandidates = this.buildSefinBaseCandidates(base);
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
    let lastError: Error | null = null;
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
      let response: ApiResponse;
      try {
        response = await this.request('POST', url, normalized.body, normalized.contentType);
      } catch (error) {
        lastError = error as Error;
        tried.push({ url, status: 599 });
        continue;
      }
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
      if (response.status === 404 || response.status === 503 || hasE4007) {
        continue;
      }
      return { ...response, url, tried };
    }

    if (bestNon404) {
      return { ...bestNon404, url: bestNon404Url, tried };
    }
    if (lastResponse) {
      return { ...lastResponse, url: tried[tried.length - 1]?.url, tried };
    }
    if (lastError) {
      return {
        status: 500,
        data: {
          message: 'Falha ao emitir NFS-e.',
          technicalError: String(lastError.message || lastError),
        },
        url: tried[tried.length - 1]?.url,
        tried,
      };
    }
    return { status: 500, data: { message: 'Falha ao emitir NFS-e.' }, url: tried[tried.length - 1]?.url, tried };
  }

  async consultarNfsePorChave(chaveAcesso: string) {
    const base = this.getBaseUrl();
    const chave = String(chaveAcesso || '').trim();
    if (!chave) throw new Error('Chave de acesso obrigatoria.');
    const baseCandidates = this.buildSefinBaseCandidates(base);
    const tried: Array<{ url: string; status: number }> = [];
    let lastResponse: ApiResponse | null = null;
    for (const candidate of baseCandidates) {
      const url = `${String(candidate || '').replace(/\/+$/, '')}/nfse/${encodeURIComponent(chave)}`;
      const response = await this.request('GET', url);
      tried.push({ url, status: response.status });
      lastResponse = response;
      if (response.status !== 404 && response.status !== 503) {
        return { ...response, url, tried };
      }
    }
    return { ...(lastResponse || { status: 500, data: { message: 'Falha ao consultar NFS-e.' } }), url: tried[tried.length - 1]?.url, tried };
  }

  async consultarDpsPorId(id: string) {
    const base = this.getBaseUrl();
    const safeId = String(id || '').trim();
    if (!safeId) throw new Error('ID da DPS e obrigatorio.');
    const baseCandidates = this.buildSefinBaseCandidates(base);
    const tried: Array<{ url: string; status: number }> = [];
    let lastResponse: ApiResponse | null = null;
    for (const candidate of baseCandidates) {
      const url = `${String(candidate || '').replace(/\/+$/, '')}/dps/${encodeURIComponent(safeId)}`;
      const response = await this.request('GET', url);
      tried.push({ url, status: response.status });
      lastResponse = response;
      if (response.status !== 404 && response.status !== 503) {
        return { ...response, url, tried };
      }
    }
    return { ...(lastResponse || { status: 500, data: { message: 'Falha ao consultar DPS.' } }), url: tried[tried.length - 1]?.url, tried };
  }

  async registrarEvento(chaveAcesso: string, payload: unknown, contentType = 'application/json') {
    const chave = String(chaveAcesso || '').trim();
    if (!chave) throw new Error('Chave de acesso obrigatoria.');
    const base = this.getBaseUrl();
    const baseCandidates = this.buildSefinBaseCandidates(base);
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
        if (typeof obj.motivo === 'string' || typeof obj.cMotivo === 'string' || typeof obj.versao === 'string') {
          const xml = this.buildCancelEventoXml(chave, {
            motivo: typeof obj.motivo === 'string' ? String(obj.motivo || '').trim() : undefined,
            cMotivo: typeof obj.cMotivo === 'string' ? String(obj.cMotivo || '').trim() : undefined,
            versao: typeof obj.versao === 'string' ? String(obj.versao || '').trim() : undefined,
          });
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
