import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

interface CompanySettingsInput {
  tradeName: string;
  legalName: string;
  document: string;
  stateRegistration?: string;
  cityRegistration?: string;
  street: string;
  number: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
  zipCode: string;
  phone: string;
  email: string;
  website?: string;
  logoUrl?: string;
  taxRegime?: 'SIMPLES_NACIONAL' | 'LUCRO_PRESUMIDO' | 'LUCRO_REAL' | 'MEI';
  cnaeCode?: string;
}

interface FiscalSettingsInput {
  // NF-e
  nfeEnabled?: boolean;
  nfeSeries?: number;
  nfeCertificate?: string;
  nfeCertificatePass?: string;
  nfeEnvironment?: 'PRODUCAO' | 'HOMOLOGACAO';
  // NFC-e
  nfceEnabled?: boolean;
  nfceSeries?: number;
  nfceCscId?: string;
  nfceCsc?: string;
  nfceEnvironment?: 'PRODUCAO' | 'HOMOLOGACAO';
  // Geral
  defaultCfop?: string;
  defaultNcm?: string;
  icmsRate?: number;
  issRate?: number;
  pisRate?: number;
  cofinsRate?: number;
  defaultObservation?: string;
}

interface OperationalSettingsInput {
    openingTime?: string;
    closingTime?: string;
    openWeekDays?: number[];
    pdvSalesEnabled?: boolean;
    siteSalesEnabled?: boolean;
    openWeekDaysPdv?: number[];
    openWeekDaysSite?: number[];
    pdvStartDate?: string | Date | null;
    pdvEndDate?: string | Date | null;
    siteStartDate?: string | Date | null;
    siteEndDate?: string | Date | null;
    blockedDatesPdv?: string[];
    blockedDatesSite?: string[];
    pdvPaymentMethodsEnabled?: string[];
    sitePaymentMethodsEnabled?: string[];
    pdvPrintMode?: 'BOTH' | 'TICKETS_ONLY' | 'RECEIPT_ONLY';
    pdvReceiptCopies?: number;
    pdvPixReceiptCopies?: number;
    pdvTefReceiptCopies?: number;
    pdvAllowSingleElectronicCopy?: boolean;
    pdvTicketCopies?: number;
    pdvReceiptFontSize?: 'NORMAL' | 'LARGE' | 'XLARGE';
    pdvTefReceiptCompact?: boolean;
    pdvTicketSeparateJobs?: boolean;
    tefSitefIp?: string;
    tefSitefCodigoLoja?: string;
    tefSitefTerminal?: string;
    tefSitefParametrosAdicionais?: string;
    tefCliSitefDllPath?: string;
    smartTefApiBaseUrl?: string;
    smartTefApiToken?: string;
    smartTefTimeoutMs?: number;
    smartTefTargetMode?: 'POS' | 'USER' | 'BROADCAST';
    smartTefTargetValue?: string;
    plugpagBridgeBaseUrl?: string;
    plugpagBridgeTimeoutMs?: number;
    pixMode?: 'mock' | 'real';
    pixProvider?: string;
    pixWebhookSecret?: string;
    bradescoPixBaseUrl?: string;
    bradescoPixOauthUrl?: string;
    bradescoPixClientId?: string;
    bradescoPixClientSecret?: string;
    bradescoPixKey?: string;
    bradescoPixScope?: string;
    bradescoPixDevelopmentKey?: string;
    bradescoPixCertPath?: string;
    bradescoPixKeyPath?: string;
    bradescoPixPfxPath?: string;
    bradescoPixPfxPassphrase?: string;
    bradescoPixTimeoutMs?: number;
    nfseEnabled?: boolean;
    nfseEnvironment?: 'HOMOLOGACAO' | 'PRODUCAO';
    nfseAdnBaseUrlHomolog?: string;
    nfseAdnBaseUrlProd?: string;
    nfseAdnCertPath?: string;
    nfseAdnKeyPath?: string;
    nfseAdnPfxPath?: string;
    nfseAdnPfxPassphrase?: string;
    nfseAdnCnpjConsulta?: string;
    nfseAdnTimeoutMs?: number;
    nfseSerie?: string;
    nfseAllowProdSerie900Override?: boolean;
    nfseProximoNumero?: number;
    nfseProximoNumeroHomolog?: number;
    nfseProximoNumeroProd?: number;
    nfseCodigoMunicipio?: string;
    nfseCodigoMunicipioPrestacao?: string;
    nfseCodigoServicoMunicipio?: string;
    nfseItemListaServico?: string;
    nfseCodigoTributacaoMunicipio?: string;
    nfseCnae?: string;
    nfseAliquotaPercentual?: number;
    nfseNbsCode?: string;
    nfsePisAliquotaPercentual?: number;
    nfseCofinsAliquotaPercentual?: number;
    nfsePisCofinsCst?: string;
    nfseTpRetPisCofins?: string;
    nfseTotTribFedPercentual?: number;
    nfseTotTribEstPercentual?: number;
    nfseTotTribMunPercentual?: number;
    nfseAllowAnonymousTomador?: boolean;
    publicSiteBaseUrl?: string;
    publicApiBaseUrl?: string;
    oauthGoogleClientId?: string;
    oauthGoogleClientSecret?: string;
    oauthFacebookClientId?: string;
    oauthFacebookClientSecret?: string;
    oauthAppleClientId?: string;
    oauthAppleClientSecret?: string;
    siteCardProvider?: string;
    siteCardApiBaseUrl?: string;
    siteCardMerchantId?: string;
    siteCardTerminalId?: string;
    siteCardApiKey?: string;
    siteCardWebhookSecret?: string;
    siteCardAcquirer?: string;
    siteCardEnvironment?: string;
    siteCardAuthorization?: string;
    siteCardEncryptionKey?: string;
    siteCardAntifraudDisablePassword?: string;
    siteCardEnableAntifraud?: boolean;
    siteCardRequireBrandCollection?: boolean;
    siteCardEnableDebit?: boolean;
    reportPdfDefaultTemplate?: 'operational' | 'director';
    enableTimeSlots?: boolean;
    slotDurationMinutes?: number;
    slotCapacity?: number;
    maxOverallCapacity?: number;
}

export class SettingsService {
  private static readonly paymentMethodsAllowed = ['PIX', 'CREDITO', 'DEBITO', 'DINHEIRO'] as const;
  private static readonly pdvPrintModesAllowed = ['BOTH', 'TICKETS_ONLY', 'RECEIPT_ONLY'] as const;
  private static readonly pdvReceiptFontSizesAllowed = ['NORMAL', 'LARGE', 'XLARGE'] as const;
  private static readonly smartTefTargetModesAllowed = ['POS', 'USER', 'BROADCAST'] as const;

  private static normalizeWeekDays(value?: number[]) {
    if (!Array.isArray(value) || value.length === 0) return undefined;
    return [...new Set(value.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
  }

  private static normalizeDate(value?: string | Date | null): Date | null | undefined {
    if (value === undefined) return undefined;
    if (value === null || value === '') return null;
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    return date;
  }

  private static normalizeDateKeys(value?: string[]): string[] | undefined {
    if (!Array.isArray(value)) return undefined;
    const normalized = value
      .map((entry) => String(entry || '').trim())
      .filter((entry) => /^\d{4}-\d{2}-\d{2}$/.test(entry));
    return [...new Set(normalized)].sort();
  }

  private static toPgTextArrayLiteral(values: string[]): string {
    if (!values.length) return '{}';
    const escaped = values.map((v) => v.replace(/\\/g, '\\\\').replace(/"/g, '\\"'));
    return `{${escaped.map((v) => `"${v}"`).join(',')}}`;
  }

  private static parsePgTextArray(value: unknown): string[] {
    if (Array.isArray(value)) {
      return value.map((v) => String(v || '').trim()).filter(Boolean);
    }
    if (typeof value !== 'string') return [];
    const text = value.trim();
    if (!text.startsWith('{') || !text.endsWith('}')) return [];
    const inner = text.slice(1, -1).trim();
    if (!inner) return [];
    return inner
      .split(',')
      .map((entry) => entry.replace(/^"+|"+$/g, '').trim())
      .filter(Boolean);
  }

  private static normalizePaymentMethods(value?: string[]): string[] | undefined {
    if (!Array.isArray(value)) return undefined;
    const canonical = value
      .map((entry) => String(entry || '').trim().toUpperCase())
      .map((entry) => {
        if (entry === 'CREDIT') return 'CREDITO';
        if (entry === 'DEBIT') return 'DEBITO';
        if (entry === 'CASH') return 'DINHEIRO';
        return entry;
      })
      .filter((entry) => SettingsService.paymentMethodsAllowed.includes(entry as (typeof SettingsService.paymentMethodsAllowed)[number]));
    return [...new Set(canonical)];
  }

  private static normalizePdvPrintMode(value?: string): 'BOTH' | 'TICKETS_ONLY' | 'RECEIPT_ONLY' | undefined {
    if (value === undefined) return undefined;
    const normalized = String(value || '').trim().toUpperCase();
    if (SettingsService.pdvPrintModesAllowed.includes(normalized as (typeof SettingsService.pdvPrintModesAllowed)[number])) {
      return normalized as 'BOTH' | 'TICKETS_ONLY' | 'RECEIPT_ONLY';
    }
    return 'BOTH';
  }

  private static normalizePdvReceiptCopies(value?: number): number | undefined {
    if (value === undefined || value === null) return undefined;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return 1;
    return Math.min(5, Math.max(1, Math.floor(parsed)));
  }

  private static normalizePdvTicketCopies(value?: number): number | undefined {
    if (value === undefined || value === null) return undefined;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return 1;
    return Math.min(5, Math.max(1, Math.floor(parsed)));
  }

  private static normalizePdvPixReceiptCopies(value?: number): number | undefined {
    if (value === undefined || value === null) return undefined;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return 2;
    return Math.min(5, Math.max(1, Math.floor(parsed)));
  }

  private static normalizePdvTefReceiptCopies(value?: number): number | undefined {
    if (value === undefined || value === null) return undefined;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return 2;
    return Math.min(5, Math.max(1, Math.floor(parsed)));
  }

  private static normalizePdvReceiptFontSize(value?: string): 'NORMAL' | 'LARGE' | 'XLARGE' | undefined {
    if (value === undefined) return undefined;
    const normalized = String(value || '').trim().toUpperCase();
    if (SettingsService.pdvReceiptFontSizesAllowed.includes(normalized as (typeof SettingsService.pdvReceiptFontSizesAllowed)[number])) {
      return normalized as 'NORMAL' | 'LARGE' | 'XLARGE';
    }
    return 'LARGE';
  }

  private static normalizeOptionalText(value: unknown, maxLength: number): string | undefined {
    if (value === undefined) return undefined;
    const normalized = String(value ?? '').trim();
    if (!normalized) return '';
    return normalized.slice(0, maxLength);
  }

  private static normalizeSmartTefTimeout(value?: number): number | undefined {
    if (value === undefined || value === null) return undefined;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return 60000;
    return Math.min(300000, Math.max(1000, Math.floor(parsed)));
  }

  private static normalizeSmartTefTargetMode(value?: string): 'POS' | 'USER' | 'BROADCAST' | undefined {
    if (value === undefined) return undefined;
    const normalized = String(value || '').trim().toUpperCase();
    if (
      SettingsService.smartTefTargetModesAllowed.includes(
        normalized as (typeof SettingsService.smartTefTargetModesAllowed)[number]
      )
    ) {
      return normalized as 'POS' | 'USER' | 'BROADCAST';
    }
    return 'POS';
  }

  private static normalizeReportPdfDefaultTemplate(value?: string): 'operational' | 'director' | undefined {
    if (value === undefined) return undefined;
    return String(value || '').trim().toLowerCase() === 'operational' ? 'operational' : 'director';
  }

  private static async ensureOperationalBlockedDateColumns() {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS blocked_dates_pdv TEXT[] NOT NULL DEFAULT '{}'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS blocked_dates_site TEXT[] NOT NULL DEFAULT '{}'
    `);
  }

  private static async ensureOperationalPaymentMethodColumns() {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS pdv_payment_methods_enabled TEXT[] NOT NULL DEFAULT '{"PIX","DINHEIRO","CREDITO","DEBITO"}'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS site_payment_methods_enabled TEXT[] NOT NULL DEFAULT '{"PIX","CREDITO","DEBITO"}'
    `);
  }

  private static async ensureOperationalPrintColumns() {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS pdv_print_mode TEXT NOT NULL DEFAULT 'BOTH'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS pdv_receipt_copies INTEGER NOT NULL DEFAULT 1
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS pdv_ticket_copies INTEGER NOT NULL DEFAULT 1
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS pdv_pix_receipt_copies INTEGER NOT NULL DEFAULT 2
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS pdv_tef_receipt_copies INTEGER NOT NULL DEFAULT 2
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS pdv_allow_single_electronic_copy BOOLEAN NOT NULL DEFAULT false
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS pdv_receipt_font_size TEXT NOT NULL DEFAULT 'LARGE'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS pdv_tef_receipt_compact BOOLEAN NOT NULL DEFAULT true
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS pdv_ticket_separate_jobs BOOLEAN NOT NULL DEFAULT true
    `);
  }

  private static async ensureOperationalTefConfigColumns() {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS tef_sitef_ip TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS tef_sitef_codigo_loja TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS tef_sitef_terminal TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS tef_sitef_parametros_adicionais TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS tef_clisitef_dll_path TEXT NOT NULL DEFAULT ''
    `);
  }

  private static async ensureOperationalSmartTefColumns() {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS smart_tef_api_base_url TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS smart_tef_api_token TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS smart_tef_timeout_ms INTEGER NOT NULL DEFAULT 60000
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS smart_tef_target_mode TEXT NOT NULL DEFAULT 'POS'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS smart_tef_target_value TEXT NOT NULL DEFAULT ''
    `);
  }

  private static async ensureOperationalPlugPagBridgeColumns() {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS plugpag_bridge_base_url TEXT NOT NULL DEFAULT 'http://127.0.0.1:3051'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS plugpag_bridge_timeout_ms INTEGER NOT NULL DEFAULT 15000
    `);
  }

  private static async ensureOperationalPixColumns() {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS pix_mode TEXT NOT NULL DEFAULT 'mock'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS pix_provider TEXT NOT NULL DEFAULT 'mock'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS pix_webhook_secret TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS bradesco_pix_base_url TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS bradesco_pix_oauth_url TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS bradesco_pix_client_id TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS bradesco_pix_client_secret TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS bradesco_pix_key TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS bradesco_pix_scope TEXT NOT NULL DEFAULT 'cob.write cob.read'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS bradesco_pix_development_key TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS bradesco_pix_cert_path TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS bradesco_pix_key_path TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS bradesco_pix_pfx_path TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS bradesco_pix_pfx_passphrase TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(` 
      ALTER TABLE "OperationalSettings" 
      ADD COLUMN IF NOT EXISTS bradesco_pix_timeout_ms INTEGER NOT NULL DEFAULT 15000 
    `); 
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_enabled BOOLEAN NOT NULL DEFAULT false
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_environment TEXT NOT NULL DEFAULT 'HOMOLOGACAO'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_adn_base_url_homolog TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_adn_base_url_prod TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_adn_cert_path TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_adn_key_path TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_adn_pfx_path TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_adn_pfx_passphrase TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_adn_cnpj_consulta TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_adn_timeout_ms INTEGER NOT NULL DEFAULT 15000
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_serie TEXT NOT NULL DEFAULT '900'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_allow_prod_serie_900_override BOOLEAN NOT NULL DEFAULT false
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_proximo_numero BIGINT NOT NULL DEFAULT 1
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_proximo_numero_homolog BIGINT NOT NULL DEFAULT 1
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_proximo_numero_prod BIGINT NOT NULL DEFAULT 1
    `);
    await prisma.$executeRawUnsafe(` 
      ALTER TABLE "OperationalSettings" 
      ADD COLUMN IF NOT EXISTS public_site_base_url TEXT NOT NULL DEFAULT '' 
    `); 
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS public_api_base_url TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS oauth_google_client_id TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS oauth_google_client_secret TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS oauth_facebook_client_id TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS oauth_facebook_client_secret TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS oauth_apple_client_id TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS oauth_apple_client_secret TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS site_card_provider TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS site_card_api_base_url TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS site_card_merchant_id TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS site_card_terminal_id TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS site_card_api_key TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS site_card_webhook_secret TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS site_card_acquirer TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS site_card_environment TEXT NOT NULL DEFAULT 'PRODUCAO'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS site_card_authorization TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS site_card_encryption_key TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS site_card_antifraud_disable_password TEXT NOT NULL DEFAULT ''
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS site_card_enable_antifraud BOOLEAN NOT NULL DEFAULT false
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS site_card_require_brand_collection BOOLEAN NOT NULL DEFAULT false
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS site_card_enable_debit BOOLEAN NOT NULL DEFAULT false
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS report_pdf_default_template TEXT NOT NULL DEFAULT 'director'
    `);
  }

  private static async ensureOperationalNfseMunicipalColumns() {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_codigo_municipio TEXT NOT NULL DEFAULT '4115200'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_codigo_municipio_prestacao TEXT NOT NULL DEFAULT '4115200'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_codigo_servico_municipio TEXT NOT NULL DEFAULT '12.08.01'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_item_lista_servico TEXT NOT NULL DEFAULT '12'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_codigo_tributacao_municipio TEXT NOT NULL DEFAULT '150'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_cnae TEXT NOT NULL DEFAULT '8230001'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_aliquota_percentual NUMERIC(10,4) NOT NULL DEFAULT 5
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_nbs_code TEXT NOT NULL DEFAULT '118066300'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_pis_aliquota_percentual NUMERIC(10,4) NOT NULL DEFAULT 0.65
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_cofins_aliquota_percentual NUMERIC(10,4) NOT NULL DEFAULT 3
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_pis_cofins_cst TEXT NOT NULL DEFAULT '01'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_tp_ret_pis_cofins TEXT NOT NULL DEFAULT '0'
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_tot_trib_fed_percentual NUMERIC(10,4) NOT NULL DEFAULT 13.45
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_tot_trib_est_percentual NUMERIC(10,4) NOT NULL DEFAULT 0
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_tot_trib_mun_percentual NUMERIC(10,4) NOT NULL DEFAULT 4.37
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "OperationalSettings"
      ADD COLUMN IF NOT EXISTS nfse_allow_anonymous_tomador BOOLEAN NOT NULL DEFAULT true
    `);
  }
  /**
   * Buscar configurações da empresa
   */
  static async getCompanySettings() {
    const settings = await prisma.companySettings.findFirst({
      where: { isActive: true }
    });

    return settings;
  }

  /**
   * Criar ou atualizar configurações da empresa
   */
  static async saveCompanySettings(data: CompanySettingsInput) {
    const existing = await prisma.companySettings.findFirst({
      where: { isActive: true }
    });

    if (existing) {
      return await prisma.companySettings.update({
        where: { id: existing.id },
        data: {
          ...data,
          updatedAt: new Date()
        }
      });
    } else {
      return await prisma.companySettings.create({
        data: {
          ...data,
          isActive: true
        }
      });
    }
  }

  /**
   * Buscar configurações fiscais
   */
  static async getFiscalSettings() {
    const settings = await prisma.fiscalSettings.findFirst();

    return settings;
  }

  /**
   * Criar ou atualizar configurações fiscais
   */
  static async saveFiscalSettings(data: FiscalSettingsInput) {
    const existing = await prisma.fiscalSettings.findFirst();

    if (existing) {
      return await prisma.fiscalSettings.update({
        where: { id: existing.id },
        data: {
          ...data,
          updatedAt: new Date()
        }
      });
    } else {
      return await prisma.fiscalSettings.create({
        data: {
          ...data as any
        }
      });
    }
  }

  /**
   * Incrementar número da NF-e
   */
  static async incrementNfeNumber() {
    const settings = await prisma.fiscalSettings.findFirst();
    
    if (!settings) {
      throw new Error('Configurações fiscais não encontradas');
    }

    return await prisma.fiscalSettings.update({
      where: { id: settings.id },
      data: {
        nfeNextNumber: { increment: 1 }
      }
    });
  }

  /**
   * Incrementar número da NFC-e
   */
  static async incrementNfceNumber() {
    const settings = await prisma.fiscalSettings.findFirst();
    
    if (!settings) {
      throw new Error('Configurações fiscais não encontradas');
    }

    return await prisma.fiscalSettings.update({
      where: { id: settings.id },
      data: {
        nfceNextNumber: { increment: 1 }
      }
    });
  }

  /**
   * Validar certificado digital
   */
  static async validateCertificate(certificate: string, password: string) {
    // TODO: Implementar validação real do certificado
    // Por enquanto, retorna sucesso
    return {
      valid: true,
      expiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000), // 1 ano
      cnpj: '00.000.000/0000-00'
    };
  }

  /**
   * Buscar configurações operacionais
   */
  static async getOperationalSettings() {
    await SettingsService.ensureOperationalBlockedDateColumns();
    await SettingsService.ensureOperationalPaymentMethodColumns();
    await SettingsService.ensureOperationalPrintColumns();
    await SettingsService.ensureOperationalTefConfigColumns();
    await SettingsService.ensureOperationalSmartTefColumns();
    await SettingsService.ensureOperationalPlugPagBridgeColumns();
    await SettingsService.ensureOperationalPixColumns();
    await SettingsService.ensureOperationalNfseMunicipalColumns();
    let settings = await prisma.operationalSettings.findFirst({
      orderBy: { updatedAt: 'desc' },
    });

    if (!settings) {
      settings = await prisma.operationalSettings.create({
        data: {}, // Uses default values from the schema
      });
    }

    const defaultOpenDays = Array.isArray(settings.openWeekDays) && settings.openWeekDays.length > 0
      ? settings.openWeekDays
      : [0, 1, 2, 3, 4, 5, 6];
    const needsSyncPdv = !Array.isArray(settings.openWeekDaysPdv) || settings.openWeekDaysPdv.length === 0;
    const needsSyncSite = !Array.isArray(settings.openWeekDaysSite) || settings.openWeekDaysSite.length === 0;

    if (needsSyncPdv || needsSyncSite) {
      settings = await prisma.operationalSettings.update({
        where: { id: settings.id },
        data: {
          ...(needsSyncPdv ? { openWeekDaysPdv: defaultOpenDays } : {}),
          ...(needsSyncSite ? { openWeekDaysSite: defaultOpenDays } : {}),
        },
      });
    }

    const blockedRows = await prisma.$queryRawUnsafe<Array<{
      blocked_dates_pdv: unknown;
      blocked_dates_site: unknown;
      pdv_payment_methods_enabled: unknown;
      site_payment_methods_enabled: unknown;
      pdv_print_mode: unknown;
      pdv_receipt_copies: unknown;
      pdv_ticket_copies: unknown;
      pdv_pix_receipt_copies: unknown;
      pdv_tef_receipt_copies: unknown;
      pdv_allow_single_electronic_copy: unknown;
      pdv_receipt_font_size: unknown;
      pdv_tef_receipt_compact: unknown;
      pdv_ticket_separate_jobs: unknown;
      tef_sitef_ip: unknown;
      tef_sitef_codigo_loja: unknown;
      tef_sitef_terminal: unknown;
      tef_sitef_parametros_adicionais: unknown;
      tef_clisitef_dll_path: unknown;
      smart_tef_api_base_url: unknown;
      smart_tef_api_token: unknown;
      smart_tef_timeout_ms: unknown;
      smart_tef_target_mode: unknown;
      smart_tef_target_value: unknown;
      plugpag_bridge_base_url: unknown;
      plugpag_bridge_timeout_ms: unknown;
      pix_mode: unknown;
      pix_provider: unknown;
      pix_webhook_secret: unknown;
      bradesco_pix_base_url: unknown;
      bradesco_pix_oauth_url: unknown;
      bradesco_pix_client_id: unknown;
      bradesco_pix_client_secret: unknown;
      bradesco_pix_key: unknown;
      bradesco_pix_scope: unknown;
      bradesco_pix_development_key: unknown;
      bradesco_pix_cert_path: unknown;
      bradesco_pix_key_path: unknown;
      bradesco_pix_pfx_path: unknown;
      bradesco_pix_pfx_passphrase: unknown;
      bradesco_pix_timeout_ms: unknown;
      public_site_base_url: unknown;
      public_api_base_url: unknown;
      oauth_google_client_id: unknown;
      oauth_google_client_secret: unknown;
      oauth_facebook_client_id: unknown;
      oauth_facebook_client_secret: unknown;
      oauth_apple_client_id: unknown;
      oauth_apple_client_secret: unknown;
      site_card_provider: unknown;
      site_card_api_base_url: unknown;
      site_card_merchant_id: unknown;
      site_card_terminal_id: unknown;
      site_card_api_key: unknown;
      site_card_webhook_secret: unknown;
      site_card_acquirer: unknown;
      site_card_environment: unknown;
      site_card_authorization: unknown;
      site_card_encryption_key: unknown;
      site_card_antifraud_disable_password: unknown;
      site_card_enable_antifraud: unknown;
      site_card_require_brand_collection: unknown;
      site_card_enable_debit: unknown;
      report_pdf_default_template: unknown;
    }>>(
      `SELECT blocked_dates_pdv, blocked_dates_site, pdv_payment_methods_enabled, site_payment_methods_enabled, pdv_print_mode, pdv_receipt_copies, pdv_ticket_copies, pdv_pix_receipt_copies, pdv_tef_receipt_copies, pdv_allow_single_electronic_copy, pdv_receipt_font_size, pdv_tef_receipt_compact, pdv_ticket_separate_jobs, tef_sitef_ip, tef_sitef_codigo_loja, tef_sitef_terminal, tef_sitef_parametros_adicionais, tef_clisitef_dll_path, smart_tef_api_base_url, smart_tef_api_token, smart_tef_timeout_ms, smart_tef_target_mode, smart_tef_target_value, plugpag_bridge_base_url, plugpag_bridge_timeout_ms, pix_mode, pix_provider, pix_webhook_secret, bradesco_pix_base_url, bradesco_pix_oauth_url, bradesco_pix_client_id, bradesco_pix_client_secret, bradesco_pix_key, bradesco_pix_scope, bradesco_pix_development_key, bradesco_pix_cert_path, bradesco_pix_key_path, bradesco_pix_pfx_path, bradesco_pix_pfx_passphrase, bradesco_pix_timeout_ms, public_site_base_url, public_api_base_url, oauth_google_client_id, oauth_google_client_secret, oauth_facebook_client_id, oauth_facebook_client_secret, oauth_apple_client_id, oauth_apple_client_secret, site_card_provider, site_card_api_base_url, site_card_merchant_id, site_card_terminal_id, site_card_api_key, site_card_webhook_secret, site_card_acquirer, site_card_environment, site_card_authorization, site_card_encryption_key, site_card_antifraud_disable_password, site_card_enable_antifraud, site_card_require_brand_collection, site_card_enable_debit, report_pdf_default_template
        FROM "OperationalSettings" WHERE id = $1 LIMIT 1`,
      settings.id
    );
    const blocked = blockedRows[0] || { 
      blocked_dates_pdv: [],
      blocked_dates_site: [],
      pdv_payment_methods_enabled: ['PIX', 'DINHEIRO', 'CREDITO', 'DEBITO'],
      site_payment_methods_enabled: ['PIX', 'CREDITO', 'DEBITO'],
      pdv_print_mode: 'BOTH',
      pdv_receipt_copies: 1,
      pdv_ticket_copies: 1,
      pdv_pix_receipt_copies: 2,
      pdv_tef_receipt_copies: 2,
      pdv_allow_single_electronic_copy: false,
      pdv_receipt_font_size: 'LARGE',
      pdv_tef_receipt_compact: true,
      pdv_ticket_separate_jobs: true,
      tef_sitef_ip: '',
      tef_sitef_codigo_loja: '',
      tef_sitef_terminal: '',
      tef_sitef_parametros_adicionais: '',
      tef_clisitef_dll_path: '',
      smart_tef_api_base_url: '',
      smart_tef_api_token: '',
      smart_tef_timeout_ms: 60000,
      smart_tef_target_mode: 'POS',
      smart_tef_target_value: '',
      plugpag_bridge_base_url: 'http://127.0.0.1:3051',
      plugpag_bridge_timeout_ms: 15000,
      pix_mode: 'mock',
      pix_provider: 'mock',
      pix_webhook_secret: '',
      bradesco_pix_base_url: '',
      bradesco_pix_oauth_url: '',
      bradesco_pix_client_id: '',
      bradesco_pix_client_secret: '',
      bradesco_pix_key: '',
      bradesco_pix_scope: 'cob.write cob.read',
      bradesco_pix_development_key: '',
      bradesco_pix_cert_path: '',
      bradesco_pix_key_path: '',
      bradesco_pix_pfx_path: '',
      bradesco_pix_pfx_passphrase: '',
      bradesco_pix_timeout_ms: 15000,
      public_site_base_url: '',
      public_api_base_url: '',
      oauth_google_client_id: '',
      oauth_google_client_secret: '',
      oauth_facebook_client_id: '',
      oauth_facebook_client_secret: '',
      oauth_apple_client_id: '',
      oauth_apple_client_secret: '',
      site_card_provider: '',
      site_card_api_base_url: '',
      site_card_merchant_id: '',
      site_card_terminal_id: '',
      site_card_api_key: '',
      site_card_webhook_secret: '',
      site_card_acquirer: '',
      site_card_environment: 'PRODUCAO',
      site_card_authorization: '',
      site_card_encryption_key: '',
      site_card_antifraud_disable_password: '',
      site_card_enable_antifraud: false,
      site_card_require_brand_collection: false,
      site_card_enable_debit: false,
      report_pdf_default_template: 'director', 
    }; 

    const nfseRows = await prisma.$queryRawUnsafe<Array<{
      nfse_enabled: unknown;
      nfse_environment: unknown;
      nfse_adn_base_url_homolog: unknown;
      nfse_adn_base_url_prod: unknown;
      nfse_adn_cert_path: unknown;
      nfse_adn_key_path: unknown;
      nfse_adn_pfx_path: unknown;
      nfse_adn_pfx_passphrase: unknown;
      nfse_adn_cnpj_consulta: unknown;
      nfse_adn_timeout_ms: unknown;
      nfse_serie: unknown;
      nfse_allow_prod_serie_900_override: unknown;
      nfse_proximo_numero: unknown;
      nfse_proximo_numero_homolog: unknown;
      nfse_proximo_numero_prod: unknown;
      nfse_codigo_municipio: unknown;
      nfse_codigo_municipio_prestacao: unknown;
      nfse_codigo_servico_municipio: unknown;
      nfse_item_lista_servico: unknown;
      nfse_codigo_tributacao_municipio: unknown;
      nfse_cnae: unknown;
      nfse_aliquota_percentual: unknown;
      nfse_nbs_code: unknown;
      nfse_pis_aliquota_percentual: unknown;
      nfse_cofins_aliquota_percentual: unknown;
      nfse_pis_cofins_cst: unknown;
      nfse_tp_ret_pis_cofins: unknown;
      nfse_tot_trib_fed_percentual: unknown;
      nfse_tot_trib_est_percentual: unknown;
      nfse_tot_trib_mun_percentual: unknown;
      nfse_allow_anonymous_tomador: unknown;
    }>>(
      `SELECT nfse_enabled, nfse_environment, nfse_adn_base_url_homolog, nfse_adn_base_url_prod, nfse_adn_cert_path, nfse_adn_key_path, nfse_adn_pfx_path, nfse_adn_pfx_passphrase, nfse_adn_cnpj_consulta, nfse_adn_timeout_ms, nfse_serie, nfse_allow_prod_serie_900_override, nfse_proximo_numero, nfse_proximo_numero_homolog, nfse_proximo_numero_prod, nfse_codigo_municipio, nfse_codigo_municipio_prestacao, nfse_codigo_servico_municipio, nfse_item_lista_servico, nfse_codigo_tributacao_municipio, nfse_cnae, nfse_aliquota_percentual, nfse_nbs_code, nfse_pis_aliquota_percentual, nfse_cofins_aliquota_percentual, nfse_pis_cofins_cst, nfse_tp_ret_pis_cofins, nfse_tot_trib_fed_percentual, nfse_tot_trib_est_percentual, nfse_tot_trib_mun_percentual, nfse_allow_anonymous_tomador
       FROM "OperationalSettings" WHERE id = $1 LIMIT 1`,
      settings.id
    );
    const nfse = nfseRows[0] || {
      nfse_enabled: false,
      nfse_environment: 'HOMOLOGACAO',
      nfse_adn_base_url_homolog: 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional',
      nfse_adn_base_url_prod: 'https://sefin.nfse.gov.br/SefinNacional',
      nfse_adn_cert_path: '',
      nfse_adn_key_path: '',
      nfse_adn_pfx_path: '',
      nfse_adn_pfx_passphrase: '',
      nfse_adn_cnpj_consulta: '',
      nfse_adn_timeout_ms: 15000,
      nfse_serie: '900',
      nfse_allow_prod_serie_900_override: false,
      nfse_proximo_numero: 1,
      nfse_proximo_numero_homolog: 1,
      nfse_proximo_numero_prod: 1,
      nfse_codigo_municipio: '4115200',
      nfse_codigo_municipio_prestacao: '4115200',
      nfse_codigo_servico_municipio: '12.08.01',
      nfse_item_lista_servico: '12',
      nfse_codigo_tributacao_municipio: '150',
      nfse_cnae: '8230001',
      nfse_aliquota_percentual: 5,
      nfse_nbs_code: '118066300',
      nfse_pis_aliquota_percentual: 0.65,
      nfse_cofins_aliquota_percentual: 3,
      nfse_pis_cofins_cst: '01',
      nfse_tp_ret_pis_cofins: '0',
      nfse_tot_trib_fed_percentual: 13.45,
      nfse_tot_trib_est_percentual: 0,
      nfse_tot_trib_mun_percentual: 4.37,
      nfse_allow_anonymous_tomador: true,
    };
    const nfseEnvironmentValue = String(nfse.nfse_environment || 'HOMOLOGACAO').toUpperCase();
    const nfseProximoNumeroHomolog = Math.max(
      1,
      Number(nfse.nfse_proximo_numero_homolog || nfse.nfse_proximo_numero || 1)
    );
    const nfseProximoNumeroProd = Math.max(
      1,
      Number(nfse.nfse_proximo_numero_prod || nfse.nfse_proximo_numero || 1)
    );
    const nfseProximoNumeroCurrent =
      nfseEnvironmentValue === 'PRODUCAO' ? nfseProximoNumeroProd : nfseProximoNumeroHomolog;

    return { 
      ...settings, 
      blockedDatesPdv: SettingsService.parsePgTextArray(blocked.blocked_dates_pdv),
      blockedDatesSite: SettingsService.parsePgTextArray(blocked.blocked_dates_site),
      pdvPaymentMethodsEnabled: SettingsService.parsePgTextArray(blocked.pdv_payment_methods_enabled),
      sitePaymentMethodsEnabled: SettingsService.parsePgTextArray(blocked.site_payment_methods_enabled),
      pdvPrintMode: SettingsService.normalizePdvPrintMode(String(blocked.pdv_print_mode || 'BOTH')) || 'BOTH',
      pdvReceiptCopies: SettingsService.normalizePdvReceiptCopies(Number(blocked.pdv_receipt_copies)) || 1,
      pdvTicketCopies: SettingsService.normalizePdvTicketCopies(Number(blocked.pdv_ticket_copies)) || 1,
      pdvPixReceiptCopies: SettingsService.normalizePdvPixReceiptCopies(Number(blocked.pdv_pix_receipt_copies)) || 2,
      pdvTefReceiptCopies: SettingsService.normalizePdvTefReceiptCopies(Number(blocked.pdv_tef_receipt_copies)) || 2,
      pdvAllowSingleElectronicCopy: blocked.pdv_allow_single_electronic_copy === true || String(blocked.pdv_allow_single_electronic_copy).toLowerCase() === 'true',
      pdvReceiptFontSize: SettingsService.normalizePdvReceiptFontSize(String(blocked.pdv_receipt_font_size || 'LARGE')) || 'LARGE',
      pdvTefReceiptCompact: blocked.pdv_tef_receipt_compact === true || String(blocked.pdv_tef_receipt_compact).toLowerCase() === 'true',
      pdvTicketSeparateJobs:
        blocked.pdv_ticket_separate_jobs === true || String(blocked.pdv_ticket_separate_jobs).toLowerCase() === 'true',
      tefSitefIp: String(blocked.tef_sitef_ip || ''),
      tefSitefCodigoLoja: String(blocked.tef_sitef_codigo_loja || ''),
      tefSitefTerminal: String(blocked.tef_sitef_terminal || ''),
      tefSitefParametrosAdicionais: String(blocked.tef_sitef_parametros_adicionais || ''),
      tefCliSitefDllPath: String(blocked.tef_clisitef_dll_path || ''),
      smartTefApiBaseUrl: String(blocked.smart_tef_api_base_url || ''),
      smartTefApiToken: String(blocked.smart_tef_api_token || ''),
      smartTefTimeoutMs: SettingsService.normalizeSmartTefTimeout(Number(blocked.smart_tef_timeout_ms)) || 60000,
      smartTefTargetMode:
        SettingsService.normalizeSmartTefTargetMode(String(blocked.smart_tef_target_mode || 'POS')) || 'POS',
      smartTefTargetValue: String(blocked.smart_tef_target_value || ''),
      plugpagBridgeBaseUrl: String(blocked.plugpag_bridge_base_url || 'http://127.0.0.1:3051'),
      plugpagBridgeTimeoutMs: Number(blocked.plugpag_bridge_timeout_ms || 15000),
      pixMode: String(blocked.pix_mode || 'mock').toLowerCase() === 'real' ? 'real' : 'mock',
      pixProvider: String(blocked.pix_provider || 'mock').trim().toLowerCase() || 'mock',
      pixWebhookSecret: String(blocked.pix_webhook_secret || ''),
      bradescoPixBaseUrl: String(blocked.bradesco_pix_base_url || ''),
      bradescoPixOauthUrl: String(blocked.bradesco_pix_oauth_url || ''),
      bradescoPixClientId: String(blocked.bradesco_pix_client_id || ''),
      bradescoPixClientSecret: String(blocked.bradesco_pix_client_secret || ''),
      bradescoPixKey: String(blocked.bradesco_pix_key || ''),
      bradescoPixScope: String(blocked.bradesco_pix_scope || 'cob.write cob.read'),
      bradescoPixDevelopmentKey: String(blocked.bradesco_pix_development_key || ''),
      bradescoPixCertPath: String(blocked.bradesco_pix_cert_path || ''),
      bradescoPixKeyPath: String(blocked.bradesco_pix_key_path || ''),
      bradescoPixPfxPath: String(blocked.bradesco_pix_pfx_path || ''),
      bradescoPixPfxPassphrase: String(blocked.bradesco_pix_pfx_passphrase || ''),
      bradescoPixTimeoutMs: Number(blocked.bradesco_pix_timeout_ms || 15000),
      publicSiteBaseUrl: String(blocked.public_site_base_url || ''),
      publicApiBaseUrl: String(blocked.public_api_base_url || ''),
      oauthGoogleClientId: String(blocked.oauth_google_client_id || ''),
      oauthGoogleClientSecret: String(blocked.oauth_google_client_secret || ''),
      oauthFacebookClientId: String(blocked.oauth_facebook_client_id || ''),
      oauthFacebookClientSecret: String(blocked.oauth_facebook_client_secret || ''),
      oauthAppleClientId: String(blocked.oauth_apple_client_id || ''),
      oauthAppleClientSecret: String(blocked.oauth_apple_client_secret || ''),
      siteCardProvider: String(blocked.site_card_provider || ''),
      siteCardApiBaseUrl: String(blocked.site_card_api_base_url || ''),
      siteCardMerchantId: String(blocked.site_card_merchant_id || ''),
      siteCardTerminalId: String(blocked.site_card_terminal_id || ''),
      siteCardApiKey: String(blocked.site_card_api_key || ''),
      siteCardWebhookSecret: String(blocked.site_card_webhook_secret || ''),
      siteCardAcquirer: String(blocked.site_card_acquirer || ''),
      siteCardEnvironment: String(blocked.site_card_environment || 'PRODUCAO'),
      siteCardAuthorization: String(blocked.site_card_authorization || ''),
      siteCardEncryptionKey: String(blocked.site_card_encryption_key || ''),
      siteCardAntifraudDisablePassword: String(blocked.site_card_antifraud_disable_password || ''),
      siteCardEnableAntifraud: blocked.site_card_enable_antifraud === true || String(blocked.site_card_enable_antifraud).toLowerCase() === 'true',
      siteCardRequireBrandCollection:
        blocked.site_card_require_brand_collection === true ||
        String(blocked.site_card_require_brand_collection).toLowerCase() === 'true',
      siteCardEnableDebit: blocked.site_card_enable_debit === true || String(blocked.site_card_enable_debit).toLowerCase() === 'true', 
      nfseEnabled: nfse.nfse_enabled === true || String(nfse.nfse_enabled).toLowerCase() === 'true',
      nfseEnvironment: String(nfse.nfse_environment || 'HOMOLOGACAO'),
      nfseAdnBaseUrlHomolog: String(nfse.nfse_adn_base_url_homolog || ''),
      nfseAdnBaseUrlProd: String(nfse.nfse_adn_base_url_prod || ''),
      nfseAdnCertPath: String(nfse.nfse_adn_cert_path || ''),
      nfseAdnKeyPath: String(nfse.nfse_adn_key_path || ''),
      nfseAdnPfxPath: String(nfse.nfse_adn_pfx_path || ''),
      nfseAdnPfxPassphrase: String(nfse.nfse_adn_pfx_passphrase || ''),
      nfseAdnCnpjConsulta: String(nfse.nfse_adn_cnpj_consulta || ''),
      nfseAdnTimeoutMs: Number(nfse.nfse_adn_timeout_ms || 15000),
      nfseSerie: String(nfse.nfse_serie || '900'),
      nfseAllowProdSerie900Override:
        nfse.nfse_allow_prod_serie_900_override === true ||
        String(nfse.nfse_allow_prod_serie_900_override).toLowerCase() === 'true',
      nfseProximoNumero: nfseProximoNumeroCurrent,
      nfseProximoNumeroHomolog,
      nfseProximoNumeroProd,
      nfseCodigoMunicipio:
        nfse.nfse_codigo_municipio === undefined || nfse.nfse_codigo_municipio === null
          ? '4115200'
          : String(nfse.nfse_codigo_municipio),
      nfseCodigoMunicipioPrestacao:
        nfse.nfse_codigo_municipio_prestacao === undefined || nfse.nfse_codigo_municipio_prestacao === null
          ? '4115200'
          : String(nfse.nfse_codigo_municipio_prestacao),
      nfseCodigoServicoMunicipio:
        nfse.nfse_codigo_servico_municipio === undefined || nfse.nfse_codigo_servico_municipio === null
          ? '12.08.01'
          : String(nfse.nfse_codigo_servico_municipio),
      nfseItemListaServico:
        nfse.nfse_item_lista_servico === undefined || nfse.nfse_item_lista_servico === null
          ? '12'
          : String(nfse.nfse_item_lista_servico),
      nfseCodigoTributacaoMunicipio:
        nfse.nfse_codigo_tributacao_municipio === undefined || nfse.nfse_codigo_tributacao_municipio === null
          ? ''
          : String(nfse.nfse_codigo_tributacao_municipio),
      nfseCnae: String(nfse.nfse_cnae || '8230001'),
      nfseAliquotaPercentual: Number(nfse.nfse_aliquota_percentual || 5),
      nfseNbsCode: String(nfse.nfse_nbs_code || '118066300'),
      nfsePisAliquotaPercentual: Number(nfse.nfse_pis_aliquota_percentual || 0.65),
      nfseCofinsAliquotaPercentual: Number(nfse.nfse_cofins_aliquota_percentual || 3),
      nfsePisCofinsCst: String(nfse.nfse_pis_cofins_cst || '01'),
      nfseTpRetPisCofins: String(nfse.nfse_tp_ret_pis_cofins || '0'),
      nfseTotTribFedPercentual: Number(nfse.nfse_tot_trib_fed_percentual || 13.45),
      nfseTotTribEstPercentual: Number(nfse.nfse_tot_trib_est_percentual || 0),
      nfseTotTribMunPercentual: Number(nfse.nfse_tot_trib_mun_percentual || 4.37),
      nfseAllowAnonymousTomador:
        nfse.nfse_allow_anonymous_tomador === true ||
        String(nfse.nfse_allow_anonymous_tomador).toLowerCase() === 'true',
      reportPdfDefaultTemplate: 
        SettingsService.normalizeReportPdfDefaultTemplate(String(blocked.report_pdf_default_template || 'director')) || 
        'director', 
    };
  }

  /**
   * Criar ou atualizar configurações operacionais
   */
  static async saveOperationalSettings(data: OperationalSettingsInput) {
    await SettingsService.ensureOperationalBlockedDateColumns();
    await SettingsService.ensureOperationalPaymentMethodColumns();
    await SettingsService.ensureOperationalPrintColumns();
    await SettingsService.ensureOperationalTefConfigColumns();
    await SettingsService.ensureOperationalSmartTefColumns();
    await SettingsService.ensureOperationalPlugPagBridgeColumns();
    await SettingsService.ensureOperationalPixColumns();
    const existing = await prisma.operationalSettings.findFirst({
      orderBy: { updatedAt: 'desc' },
    });
    const currentSettings = (existing ? await SettingsService.getOperationalSettings() : {}) as Record<string, unknown>;
    const {
      blockedDatesPdv: _blockedDatesPdv,
      blockedDatesSite: _blockedDatesSite,
      pdvPaymentMethodsEnabled: _pdvPaymentMethodsEnabled,
      sitePaymentMethodsEnabled: _sitePaymentMethodsEnabled,
      pdvPrintMode: _pdvPrintMode,
      pdvReceiptCopies: _pdvReceiptCopies,
      pdvPixReceiptCopies: _pdvPixReceiptCopies,
      pdvTefReceiptCopies: _pdvTefReceiptCopies,
      pdvAllowSingleElectronicCopy: _pdvAllowSingleElectronicCopy,
      pdvTicketCopies: _pdvTicketCopies,
      pdvReceiptFontSize: _pdvReceiptFontSize,
      pdvTefReceiptCompact: _pdvTefReceiptCompact,
      pdvTicketSeparateJobs: _pdvTicketSeparateJobs,
      tefSitefIp: _tefSitefIp,
      tefSitefCodigoLoja: _tefSitefCodigoLoja,
      tefSitefTerminal: _tefSitefTerminal,
      tefSitefParametrosAdicionais: _tefSitefParametrosAdicionais,
      tefCliSitefDllPath: _tefCliSitefDllPath,
      smartTefApiBaseUrl: _smartTefApiBaseUrl,
      smartTefApiToken: _smartTefApiToken,
      smartTefTimeoutMs: _smartTefTimeoutMs,
      smartTefTargetMode: _smartTefTargetMode,
      smartTefTargetValue: _smartTefTargetValue,
      plugpagBridgeBaseUrl: _plugpagBridgeBaseUrl,
      plugpagBridgeTimeoutMs: _plugpagBridgeTimeoutMs,
      pixMode: _pixMode,
      pixProvider: _pixProvider,
      pixWebhookSecret: _pixWebhookSecret,
      bradescoPixBaseUrl: _bradescoPixBaseUrl,
      bradescoPixOauthUrl: _bradescoPixOauthUrl,
      bradescoPixClientId: _bradescoPixClientId,
      bradescoPixClientSecret: _bradescoPixClientSecret,
      bradescoPixKey: _bradescoPixKey,
      bradescoPixScope: _bradescoPixScope,
      bradescoPixDevelopmentKey: _bradescoPixDevelopmentKey,
      bradescoPixCertPath: _bradescoPixCertPath,
      bradescoPixKeyPath: _bradescoPixKeyPath, 
      bradescoPixPfxPath: _bradescoPixPfxPath, 
      bradescoPixPfxPassphrase: _bradescoPixPfxPassphrase, 
      bradescoPixTimeoutMs: _bradescoPixTimeoutMs, 
      nfseEnabled: _nfseEnabled,
      nfseEnvironment: _nfseEnvironment,
      nfseAdnBaseUrlHomolog: _nfseAdnBaseUrlHomolog,
      nfseAdnBaseUrlProd: _nfseAdnBaseUrlProd,
      nfseAdnCertPath: _nfseAdnCertPath,
      nfseAdnKeyPath: _nfseAdnKeyPath,
      nfseAdnPfxPath: _nfseAdnPfxPath,
      nfseAdnPfxPassphrase: _nfseAdnPfxPassphrase,
      nfseAdnCnpjConsulta: _nfseAdnCnpjConsulta,
      nfseAdnTimeoutMs: _nfseAdnTimeoutMs,
      nfseSerie: _nfseSerie,
      nfseAllowProdSerie900Override: _nfseAllowProdSerie900Override,
      nfseProximoNumero: _nfseProximoNumero,
      nfseProximoNumeroHomolog: _nfseProximoNumeroHomolog,
      nfseProximoNumeroProd: _nfseProximoNumeroProd,
      nfseCodigoMunicipio: _nfseCodigoMunicipio,
      nfseCodigoMunicipioPrestacao: _nfseCodigoMunicipioPrestacao,
      nfseCodigoServicoMunicipio: _nfseCodigoServicoMunicipio,
      nfseItemListaServico: _nfseItemListaServico,
      nfseCodigoTributacaoMunicipio: _nfseCodigoTributacaoMunicipio,
      nfseCnae: _nfseCnae,
      nfseAliquotaPercentual: _nfseAliquotaPercentual,
      nfseNbsCode: _nfseNbsCode,
      nfsePisAliquotaPercentual: _nfsePisAliquotaPercentual,
      nfseCofinsAliquotaPercentual: _nfseCofinsAliquotaPercentual,
      nfsePisCofinsCst: _nfsePisCofinsCst,
      nfseTpRetPisCofins: _nfseTpRetPisCofins,
      nfseTotTribFedPercentual: _nfseTotTribFedPercentual,
      nfseTotTribEstPercentual: _nfseTotTribEstPercentual,
      nfseTotTribMunPercentual: _nfseTotTribMunPercentual,
      nfseAllowAnonymousTomador: _nfseAllowAnonymousTomador,
      publicSiteBaseUrl: _publicSiteBaseUrl, 
      publicApiBaseUrl: _publicApiBaseUrl, 
      oauthGoogleClientId: _oauthGoogleClientId,
      oauthGoogleClientSecret: _oauthGoogleClientSecret,
      oauthFacebookClientId: _oauthFacebookClientId,
      oauthFacebookClientSecret: _oauthFacebookClientSecret,
      oauthAppleClientId: _oauthAppleClientId,
      oauthAppleClientSecret: _oauthAppleClientSecret,
      siteCardProvider: _siteCardProvider,
      siteCardApiBaseUrl: _siteCardApiBaseUrl,
      siteCardMerchantId: _siteCardMerchantId,
      siteCardTerminalId: _siteCardTerminalId,
      siteCardApiKey: _siteCardApiKey,
      siteCardWebhookSecret: _siteCardWebhookSecret,
      siteCardAcquirer: _siteCardAcquirer,
      siteCardEnvironment: _siteCardEnvironment,
      siteCardAuthorization: _siteCardAuthorization,
      siteCardEncryptionKey: _siteCardEncryptionKey,
      siteCardAntifraudDisablePassword: _siteCardAntifraudDisablePassword,
      siteCardEnableAntifraud: _siteCardEnableAntifraud,
      siteCardRequireBrandCollection: _siteCardRequireBrandCollection,
      siteCardEnableDebit: _siteCardEnableDebit,
      reportPdfDefaultTemplate: _reportPdfDefaultTemplate,
      ...operationalBaseData
    } = data;
    const normalizedOpenDays = SettingsService.normalizeWeekDays(data.openWeekDays);
    const normalizedOpenDaysPdv = SettingsService.normalizeWeekDays(data.openWeekDaysPdv);
    const normalizedOpenDaysSite = SettingsService.normalizeWeekDays(data.openWeekDaysSite);
    const normalizedPdvStartDate = SettingsService.normalizeDate(data.pdvStartDate);
    const normalizedPdvEndDate = SettingsService.normalizeDate(data.pdvEndDate);
    const normalizedSiteStartDate = SettingsService.normalizeDate(data.siteStartDate);
    const normalizedSiteEndDate = SettingsService.normalizeDate(data.siteEndDate);
    const normalizedBlockedDatesPdv = SettingsService.normalizeDateKeys(data.blockedDatesPdv);
    const normalizedBlockedDatesSite = SettingsService.normalizeDateKeys(data.blockedDatesSite);
    const normalizedPdvPaymentMethods = SettingsService.normalizePaymentMethods(data.pdvPaymentMethodsEnabled);
    const normalizedSitePaymentMethods = SettingsService.normalizePaymentMethods(data.sitePaymentMethodsEnabled);
    const normalizedPdvPrintMode = SettingsService.normalizePdvPrintMode(data.pdvPrintMode);
    const normalizedPdvReceiptCopies = SettingsService.normalizePdvReceiptCopies(data.pdvReceiptCopies);
    const normalizedPdvPixReceiptCopies = SettingsService.normalizePdvPixReceiptCopies(data.pdvPixReceiptCopies);
    const normalizedPdvTefReceiptCopies = SettingsService.normalizePdvTefReceiptCopies(data.pdvTefReceiptCopies);
    const normalizedAllowSingleElectronicCopy =
      data.pdvAllowSingleElectronicCopy === undefined ? undefined : Boolean(data.pdvAllowSingleElectronicCopy);
    const normalizedPdvTicketCopies = SettingsService.normalizePdvTicketCopies(data.pdvTicketCopies);
    const normalizedPdvReceiptFontSize = SettingsService.normalizePdvReceiptFontSize(data.pdvReceiptFontSize);
    const normalizedPdvTefReceiptCompact =
      data.pdvTefReceiptCompact === undefined ? undefined : Boolean(data.pdvTefReceiptCompact);
    const normalizedPdvTicketSeparateJobs =
      data.pdvTicketSeparateJobs === undefined ? undefined : Boolean(data.pdvTicketSeparateJobs);
    const normalizedTefSitefIp = SettingsService.normalizeOptionalText(data.tefSitefIp, 255);
    const normalizedTefSitefCodigoLoja = SettingsService.normalizeOptionalText(data.tefSitefCodigoLoja, 64);
    const normalizedTefSitefTerminal = SettingsService.normalizeOptionalText(data.tefSitefTerminal, 64);
    const normalizedTefSitefParametrosAdicionais = SettingsService.normalizeOptionalText(
      data.tefSitefParametrosAdicionais,
      4000
    );
    const normalizedTefCliSitefDllPath = SettingsService.normalizeOptionalText(data.tefCliSitefDllPath, 1024);
    const normalizedSmartTefApiBaseUrl = SettingsService.normalizeOptionalText(data.smartTefApiBaseUrl, 1024);
    const normalizedSmartTefApiToken = SettingsService.normalizeOptionalText(data.smartTefApiToken, 2048);
    const normalizedSmartTefTimeoutMs = SettingsService.normalizeSmartTefTimeout(data.smartTefTimeoutMs);
    const normalizedSmartTefTargetMode = SettingsService.normalizeSmartTefTargetMode(data.smartTefTargetMode);
    const normalizedSmartTefTargetValue = SettingsService.normalizeOptionalText(data.smartTefTargetValue, 255);
    const normalizedPlugPagBridgeBaseUrl = SettingsService.normalizeOptionalText(
      data.plugpagBridgeBaseUrl,
      1024
    );
    const normalizedPlugPagBridgeTimeoutMs = SettingsService.normalizeSmartTefTimeout(data.plugpagBridgeTimeoutMs);
    const normalizedPixMode = String(data.pixMode || '').trim().toLowerCase() === 'real' ? 'real' : 'mock';
    const normalizedPixProvider = SettingsService.normalizeOptionalText(
      String(data.pixProvider || '').trim().toLowerCase() || 'mock',
      64
    );
    const normalizedPixWebhookSecret = SettingsService.normalizeOptionalText(data.pixWebhookSecret, 1024);
    const normalizedBradescoPixBaseUrl = SettingsService.normalizeOptionalText(data.bradescoPixBaseUrl, 1024);
    const normalizedBradescoPixOauthUrl = SettingsService.normalizeOptionalText(data.bradescoPixOauthUrl, 1024);
    const normalizedBradescoPixClientId = SettingsService.normalizeOptionalText(data.bradescoPixClientId, 512);
    const normalizedBradescoPixClientSecret = SettingsService.normalizeOptionalText(
      data.bradescoPixClientSecret,
      1024
    );
    const normalizedBradescoPixKey = SettingsService.normalizeOptionalText(data.bradescoPixKey, 512);
    const normalizedBradescoPixScope = SettingsService.normalizeOptionalText(data.bradescoPixScope, 512);
    const normalizedBradescoPixDevelopmentKey = SettingsService.normalizeOptionalText(
      data.bradescoPixDevelopmentKey,
      1024
    );
    const normalizedBradescoPixCertPath = SettingsService.normalizeOptionalText(data.bradescoPixCertPath, 1024);
    const normalizedBradescoPixKeyPath = SettingsService.normalizeOptionalText(data.bradescoPixKeyPath, 1024);
    const normalizedBradescoPixPfxPath = SettingsService.normalizeOptionalText(data.bradescoPixPfxPath, 1024);
    const normalizedBradescoPixPfxPassphrase = SettingsService.normalizeOptionalText( 
      data.bradescoPixPfxPassphrase, 
      1024 
    ); 
    const normalizedBradescoPixTimeoutMs = SettingsService.normalizeSmartTefTimeout(data.bradescoPixTimeoutMs); 
    const normalizedNfseEnabled = data.nfseEnabled === undefined ? undefined : Boolean(data.nfseEnabled);
    const normalizedNfseEnvironment = SettingsService.normalizeOptionalText(
      String(data.nfseEnvironment || '').trim().toUpperCase() || 'HOMOLOGACAO',
      32
    );
    const normalizedNfseAdnBaseUrlHomolog = SettingsService.normalizeOptionalText(data.nfseAdnBaseUrlHomolog, 1024);
    const normalizedNfseAdnBaseUrlProd = SettingsService.normalizeOptionalText(data.nfseAdnBaseUrlProd, 1024);
    const normalizedNfseAdnCertPath = SettingsService.normalizeOptionalText(data.nfseAdnCertPath, 1024);
    const normalizedNfseAdnKeyPath = SettingsService.normalizeOptionalText(data.nfseAdnKeyPath, 1024);
    const normalizedNfseAdnPfxPath = SettingsService.normalizeOptionalText(data.nfseAdnPfxPath, 1024);
    const normalizedNfseAdnPfxPassphrase = SettingsService.normalizeOptionalText(data.nfseAdnPfxPassphrase, 1024);
    const normalizedNfseAdnCnpjConsulta = SettingsService.normalizeOptionalText(
      String(data.nfseAdnCnpjConsulta || '').replace(/\D/g, ''),
      14
    );
    const normalizedNfseAdnTimeoutMs = SettingsService.normalizeSmartTefTimeout(data.nfseAdnTimeoutMs);
    const normalizedNfseAllowProdSerie900Override =
      data.nfseAllowProdSerie900Override === undefined ? undefined : Boolean(data.nfseAllowProdSerie900Override);
    const normalizedNfseCodigoMunicipio = SettingsService.normalizeOptionalText(
      String(data.nfseCodigoMunicipio || '').replace(/\D/g, ''),
      7
    );
    const normalizedNfseCodigoMunicipioPrestacao = SettingsService.normalizeOptionalText(
      String(data.nfseCodigoMunicipioPrestacao || '').replace(/\D/g, ''),
      7
    );
    const normalizedNfseCodigoServicoMunicipio = SettingsService.normalizeOptionalText(
      String(data.nfseCodigoServicoMunicipio || '').trim(),
      32
    );
    const normalizedNfseItemListaServico = SettingsService.normalizeOptionalText(
      String(data.nfseItemListaServico || '').trim(),
      16
    );
    const normalizedNfseCodigoTributacaoMunicipio = SettingsService.normalizeOptionalText(
      String(data.nfseCodigoTributacaoMunicipio || '').trim(),
      16
    );
    const normalizedNfseCnae = SettingsService.normalizeOptionalText(
      String(data.nfseCnae || '').replace(/\D/g, ''),
      10
    );
    const normalizedNfseAliquotaPercentual =
      data.nfseAliquotaPercentual === undefined || data.nfseAliquotaPercentual === null
        ? undefined
        : Number.isFinite(Number(data.nfseAliquotaPercentual))
          ? Math.max(0, Number(data.nfseAliquotaPercentual))
          : undefined;
    const normalizedNfseNbsCode = SettingsService.normalizeOptionalText(
      String(data.nfseNbsCode || '').replace(/\D/g, ''),
      9
    );
    const normalizedNfsePisAliquotaPercentual =
      data.nfsePisAliquotaPercentual === undefined || data.nfsePisAliquotaPercentual === null
        ? undefined
        : Number.isFinite(Number(data.nfsePisAliquotaPercentual))
          ? Math.max(0, Number(data.nfsePisAliquotaPercentual))
          : undefined;
    const normalizedNfseCofinsAliquotaPercentual =
      data.nfseCofinsAliquotaPercentual === undefined || data.nfseCofinsAliquotaPercentual === null
        ? undefined
        : Number.isFinite(Number(data.nfseCofinsAliquotaPercentual))
          ? Math.max(0, Number(data.nfseCofinsAliquotaPercentual))
          : undefined;
    const normalizedNfsePisCofinsCst = SettingsService.normalizeOptionalText(
      String(data.nfsePisCofinsCst || '').trim(),
      4
    );
    const normalizedNfseTpRetPisCofins = SettingsService.normalizeOptionalText(
      String(data.nfseTpRetPisCofins || '').trim(),
      4
    );
    const normalizedNfseTotTribFedPercentual =
      data.nfseTotTribFedPercentual === undefined || data.nfseTotTribFedPercentual === null
        ? undefined
        : Number.isFinite(Number(data.nfseTotTribFedPercentual))
          ? Math.max(0, Number(data.nfseTotTribFedPercentual))
          : undefined;
    const normalizedNfseTotTribEstPercentual =
      data.nfseTotTribEstPercentual === undefined || data.nfseTotTribEstPercentual === null
        ? undefined
        : Number.isFinite(Number(data.nfseTotTribEstPercentual))
          ? Math.max(0, Number(data.nfseTotTribEstPercentual))
          : undefined;
    const normalizedNfseTotTribMunPercentual =
      data.nfseTotTribMunPercentual === undefined || data.nfseTotTribMunPercentual === null
        ? undefined
        : Number.isFinite(Number(data.nfseTotTribMunPercentual))
          ? Math.max(0, Number(data.nfseTotTribMunPercentual))
          : undefined;
    const normalizedNfseAllowAnonymousTomador =
      data.nfseAllowAnonymousTomador === undefined ? undefined : Boolean(data.nfseAllowAnonymousTomador);
    // Travamento de série por ambiente para reduzir erro operacional:
    // Homologação = 900, Produção = 1.
    const normalizedNfseSerie =
      (normalizedNfseEnvironment ?? 'HOMOLOGACAO') === 'PRODUCAO'
        ? (normalizedNfseAllowProdSerie900Override ? '900' : '1')
        : '900';
    const normalizedNfseProximoNumero = Math.max(1, Math.floor(Number(data.nfseProximoNumero || 1) || 1));
    const normalizedNfseProximoNumeroHomolog = Math.max(
      1,
      Math.floor(Number(data.nfseProximoNumeroHomolog || 1) || 1)
    );
    const normalizedNfseProximoNumeroProd = Math.max(
      1,
      Math.floor(Number(data.nfseProximoNumeroProd || 1) || 1)
    );
    const finalNfseProximoNumeroHomolog =
      data.nfseProximoNumeroHomolog !== undefined
        ? normalizedNfseProximoNumeroHomolog
        : (normalizedNfseEnvironment ?? 'HOMOLOGACAO') === 'PRODUCAO'
          ? normalizedNfseProximoNumeroHomolog
          : normalizedNfseProximoNumero;
    const finalNfseProximoNumeroProd =
      data.nfseProximoNumeroProd !== undefined
        ? normalizedNfseProximoNumeroProd
        : (normalizedNfseEnvironment ?? 'HOMOLOGACAO') === 'PRODUCAO'
          ? normalizedNfseProximoNumero
          : normalizedNfseProximoNumeroProd;
    const finalNfseEnabled = normalizedNfseEnabled ?? Boolean(currentSettings.nfseEnabled);
    const finalNfseEnvironment = String(
      normalizedNfseEnvironment ?? currentSettings.nfseEnvironment ?? 'HOMOLOGACAO'
    ).trim().toUpperCase() || 'HOMOLOGACAO';
    const finalNfseAdnBaseUrlHomolog =
      normalizedNfseAdnBaseUrlHomolog ?? String(currentSettings.nfseAdnBaseUrlHomolog || '');
    const finalNfseAdnBaseUrlProd =
      normalizedNfseAdnBaseUrlProd ?? String(currentSettings.nfseAdnBaseUrlProd || '');
    const finalNfseAdnCertPath =
      normalizedNfseAdnCertPath ?? String(currentSettings.nfseAdnCertPath || '');
    const finalNfseAdnKeyPath =
      normalizedNfseAdnKeyPath ?? String(currentSettings.nfseAdnKeyPath || '');
    const finalNfseAdnPfxPath =
      normalizedNfseAdnPfxPath ?? String(currentSettings.nfseAdnPfxPath || '');
    const finalNfseAdnPfxPassphrase =
      normalizedNfseAdnPfxPassphrase ?? String(currentSettings.nfseAdnPfxPassphrase || '');
    const finalNfseAdnCnpjConsulta =
      normalizedNfseAdnCnpjConsulta ?? String(currentSettings.nfseAdnCnpjConsulta || '');
    const finalNfseAdnTimeoutMs =
      normalizedNfseAdnTimeoutMs ?? Number(currentSettings.nfseAdnTimeoutMs || 15000);
    const finalNfseAllowProdSerie900Override =
      normalizedNfseAllowProdSerie900Override ?? Boolean(currentSettings.nfseAllowProdSerie900Override);
    const finalNfseSerie =
      data.nfseSerie !== undefined
        ? normalizedNfseSerie
        : String(
            currentSettings.nfseSerie
            || (finalNfseEnvironment === 'PRODUCAO'
              ? (finalNfseAllowProdSerie900Override ? '900' : '1')
              : '900')
          );
    const finalNfseCodigoMunicipio =
      normalizedNfseCodigoMunicipio ?? String(currentSettings.nfseCodigoMunicipio ?? '4115200');
    const finalNfseCodigoMunicipioPrestacao =
      normalizedNfseCodigoMunicipioPrestacao ?? String(currentSettings.nfseCodigoMunicipioPrestacao ?? '4115200');
    const finalNfseCodigoServicoMunicipio =
      normalizedNfseCodigoServicoMunicipio ?? String(currentSettings.nfseCodigoServicoMunicipio || '12.08.01');
    const finalNfseItemListaServico =
      normalizedNfseItemListaServico ?? String(currentSettings.nfseItemListaServico || '12');
    const finalNfseCodigoTributacaoMunicipio =
      normalizedNfseCodigoTributacaoMunicipio ?? String(currentSettings.nfseCodigoTributacaoMunicipio ?? '150');
    const finalNfseCnae =
      normalizedNfseCnae ?? String(currentSettings.nfseCnae || '8230001');
    const finalNfseAliquotaPercentual =
      normalizedNfseAliquotaPercentual ?? Number(currentSettings.nfseAliquotaPercentual || 5);
    const finalNfseNbsCode =
      normalizedNfseNbsCode ?? String(currentSettings.nfseNbsCode || '118066300');
    const finalNfsePisAliquotaPercentual =
      normalizedNfsePisAliquotaPercentual ?? Number(currentSettings.nfsePisAliquotaPercentual || 0.65);
    const finalNfseCofinsAliquotaPercentual =
      normalizedNfseCofinsAliquotaPercentual ?? Number(currentSettings.nfseCofinsAliquotaPercentual || 3);
    const finalNfsePisCofinsCst =
      normalizedNfsePisCofinsCst ?? String(currentSettings.nfsePisCofinsCst || '01');
    const finalNfseTpRetPisCofins =
      normalizedNfseTpRetPisCofins ?? String(currentSettings.nfseTpRetPisCofins || '0');
    const finalNfseTotTribFedPercentual =
      normalizedNfseTotTribFedPercentual ?? Number(currentSettings.nfseTotTribFedPercentual || 13.45);
    const finalNfseTotTribEstPercentual =
      normalizedNfseTotTribEstPercentual ?? Number(currentSettings.nfseTotTribEstPercentual || 0);
    const finalNfseTotTribMunPercentual =
      normalizedNfseTotTribMunPercentual ?? Number(currentSettings.nfseTotTribMunPercentual || 4.37);
    const finalNfseAllowAnonymousTomador =
      normalizedNfseAllowAnonymousTomador ?? Boolean(currentSettings.nfseAllowAnonymousTomador ?? true);
    const persistedNfseProximoNumeroHomolog =
      data.nfseProximoNumeroHomolog !== undefined
        ? normalizedNfseProximoNumeroHomolog
        : finalNfseEnvironment === 'PRODUCAO'
          ? Number(currentSettings.nfseProximoNumeroHomolog || normalizedNfseProximoNumeroHomolog)
          : normalizedNfseProximoNumero;
    const persistedNfseProximoNumeroProd =
      data.nfseProximoNumeroProd !== undefined
        ? normalizedNfseProximoNumeroProd
        : finalNfseEnvironment === 'PRODUCAO'
          ? normalizedNfseProximoNumero
          : Number(currentSettings.nfseProximoNumeroProd || normalizedNfseProximoNumeroProd);
    const normalizedPublicSiteBaseUrl = SettingsService.normalizeOptionalText(data.publicSiteBaseUrl, 1024); 
    const normalizedPublicApiBaseUrl = SettingsService.normalizeOptionalText(data.publicApiBaseUrl, 1024);
    const normalizedOauthGoogleClientId = SettingsService.normalizeOptionalText(data.oauthGoogleClientId, 512);
    const normalizedOauthGoogleClientSecret = SettingsService.normalizeOptionalText(
      data.oauthGoogleClientSecret,
      2048
    );
    const normalizedOauthFacebookClientId = SettingsService.normalizeOptionalText(data.oauthFacebookClientId, 512);
    const normalizedOauthFacebookClientSecret = SettingsService.normalizeOptionalText(
      data.oauthFacebookClientSecret,
      2048
    );
    const normalizedOauthAppleClientId = SettingsService.normalizeOptionalText(data.oauthAppleClientId, 512);
    const normalizedOauthAppleClientSecret = SettingsService.normalizeOptionalText(
      data.oauthAppleClientSecret,
      4096
    );
    const normalizedSiteCardProvider = SettingsService.normalizeOptionalText(data.siteCardProvider, 128);
    const normalizedSiteCardApiBaseUrl = SettingsService.normalizeOptionalText(data.siteCardApiBaseUrl, 1024);
    const normalizedSiteCardMerchantId = SettingsService.normalizeOptionalText(data.siteCardMerchantId, 512);
    const normalizedSiteCardTerminalId = SettingsService.normalizeOptionalText(data.siteCardTerminalId, 512);
    const normalizedSiteCardApiKey = SettingsService.normalizeOptionalText(data.siteCardApiKey, 2048);
    const normalizedSiteCardWebhookSecret = SettingsService.normalizeOptionalText(data.siteCardWebhookSecret, 1024);
    const normalizedSiteCardAcquirer = SettingsService.normalizeOptionalText(data.siteCardAcquirer, 128);
    const normalizedSiteCardEnvironment = SettingsService.normalizeOptionalText(
      String(data.siteCardEnvironment || '').trim().toUpperCase() || 'PRODUCAO',
      32
    );
    const normalizedSiteCardAuthorization = SettingsService.normalizeOptionalText(data.siteCardAuthorization, 2048);
    const normalizedSiteCardEncryptionKey = SettingsService.normalizeOptionalText(data.siteCardEncryptionKey, 8192);
    const normalizedSiteCardAntifraudDisablePassword = SettingsService.normalizeOptionalText(
      data.siteCardAntifraudDisablePassword,
      256
    );
    const normalizedSiteCardEnableAntifraud =
      data.siteCardEnableAntifraud === undefined ? undefined : Boolean(data.siteCardEnableAntifraud);
    const normalizedSiteCardRequireBrandCollection =
      data.siteCardRequireBrandCollection === undefined
        ? undefined
        : Boolean(data.siteCardRequireBrandCollection);
    const normalizedSiteCardEnableDebit =
      data.siteCardEnableDebit === undefined ? undefined : Boolean(data.siteCardEnableDebit);
    const normalizedReportPdfDefaultTemplate = SettingsService.normalizeReportPdfDefaultTemplate(
      data.reportPdfDefaultTemplate
    );
    
    const saved = await prisma.operationalSettings.upsert({
      where: { id: existing?.id || '' },
      update: {
        ...operationalBaseData,
        ...(normalizedOpenDays ? { openWeekDays: normalizedOpenDays } : {}),
        ...(normalizedOpenDaysPdv ? { openWeekDaysPdv: normalizedOpenDaysPdv } : {}),
        ...(normalizedOpenDaysSite ? { openWeekDaysSite: normalizedOpenDaysSite } : {}),
        ...(normalizedPdvStartDate !== undefined ? { pdvStartDate: normalizedPdvStartDate } : {}),
        ...(normalizedPdvEndDate !== undefined ? { pdvEndDate: normalizedPdvEndDate } : {}),
        ...(normalizedSiteStartDate !== undefined ? { siteStartDate: normalizedSiteStartDate } : {}),
        ...(normalizedSiteEndDate !== undefined ? { siteEndDate: normalizedSiteEndDate } : {}),
        updatedAt: new Date(),
      },
      create: {
        ...operationalBaseData as any,
        ...(normalizedOpenDays ? { openWeekDays: normalizedOpenDays } : {}),
        ...(normalizedOpenDaysPdv ? { openWeekDaysPdv: normalizedOpenDaysPdv } : {}),
        ...(normalizedOpenDaysSite ? { openWeekDaysSite: normalizedOpenDaysSite } : {}),
        ...(normalizedPdvStartDate !== undefined ? { pdvStartDate: normalizedPdvStartDate } : {}),
        ...(normalizedPdvEndDate !== undefined ? { pdvEndDate: normalizedPdvEndDate } : {}),
        ...(normalizedSiteStartDate !== undefined ? { siteStartDate: normalizedSiteStartDate } : {}),
        ...(normalizedSiteEndDate !== undefined ? { siteEndDate: normalizedSiteEndDate } : {}),
      },
    });

    if (
      normalizedBlockedDatesPdv !== undefined ||
      normalizedBlockedDatesSite !== undefined ||
      normalizedPdvPaymentMethods !== undefined ||
      normalizedSitePaymentMethods !== undefined ||
      normalizedPdvPrintMode !== undefined ||
      normalizedPdvReceiptCopies !== undefined ||
      normalizedPdvPixReceiptCopies !== undefined ||
      normalizedPdvTefReceiptCopies !== undefined ||
      normalizedAllowSingleElectronicCopy !== undefined ||
      normalizedPdvTicketCopies !== undefined ||
      normalizedPdvReceiptFontSize !== undefined ||
      normalizedPdvTefReceiptCompact !== undefined ||
      normalizedPdvTicketSeparateJobs !== undefined ||
      normalizedTefSitefIp !== undefined ||
      normalizedTefSitefCodigoLoja !== undefined ||
      normalizedTefSitefTerminal !== undefined ||
      normalizedTefSitefParametrosAdicionais !== undefined ||
      normalizedTefCliSitefDllPath !== undefined ||
      normalizedSmartTefApiBaseUrl !== undefined ||
      normalizedSmartTefApiToken !== undefined ||
      normalizedSmartTefTimeoutMs !== undefined ||
      normalizedSmartTefTargetMode !== undefined ||
      normalizedSmartTefTargetValue !== undefined ||
      normalizedPlugPagBridgeBaseUrl !== undefined ||
      normalizedPlugPagBridgeTimeoutMs !== undefined
    ) {
      const pdvLiteral = SettingsService.toPgTextArrayLiteral(normalizedBlockedDatesPdv ?? []);
      const siteLiteral = SettingsService.toPgTextArrayLiteral(normalizedBlockedDatesSite ?? []);
      const pdvPaymentLiteral = SettingsService.toPgTextArrayLiteral(
        normalizedPdvPaymentMethods ?? ['PIX', 'DINHEIRO', 'CREDITO', 'DEBITO']
      );
      const sitePaymentLiteral = SettingsService.toPgTextArrayLiteral(
        normalizedSitePaymentMethods ?? ['PIX', 'CREDITO', 'DEBITO']
      );
      await prisma.$executeRawUnsafe(
        `UPDATE "OperationalSettings"
         SET blocked_dates_pdv = $1::text[],
             blocked_dates_site = $2::text[],
             pdv_payment_methods_enabled = $3::text[],
             site_payment_methods_enabled = $4::text[],
             pdv_print_mode = $5::text,
             pdv_receipt_copies = $6::integer,
             pdv_ticket_copies = $7::integer,
             pdv_pix_receipt_copies = $8::integer,
             pdv_tef_receipt_copies = $9::integer,
             pdv_allow_single_electronic_copy = $10::boolean,
             pdv_receipt_font_size = $11::text,
             pdv_tef_receipt_compact = $12::boolean,
             pdv_ticket_separate_jobs = $13::boolean,
             tef_sitef_ip = $14::text,
             tef_sitef_codigo_loja = $15::text,
             tef_sitef_terminal = $16::text,
             tef_sitef_parametros_adicionais = $17::text,
             tef_clisitef_dll_path = $18::text,
             smart_tef_api_base_url = $19::text,
             smart_tef_api_token = $20::text,
             smart_tef_timeout_ms = $21::integer,
             smart_tef_target_mode = $22::text,
             smart_tef_target_value = $23::text,
             plugpag_bridge_base_url = $24::text,
             plugpag_bridge_timeout_ms = $25::integer
         WHERE id = $26`,
        pdvLiteral,
        siteLiteral,
        pdvPaymentLiteral,
        sitePaymentLiteral,
        normalizedPdvPrintMode ?? 'BOTH',
        normalizedPdvReceiptCopies ?? 1,
        normalizedPdvTicketCopies ?? 1,
        normalizedPdvPixReceiptCopies ?? 2,
        normalizedPdvTefReceiptCopies ?? 2,
        normalizedAllowSingleElectronicCopy ?? false,
        normalizedPdvReceiptFontSize ?? 'LARGE',
        normalizedPdvTefReceiptCompact ?? true,
        normalizedPdvTicketSeparateJobs ?? true,
        normalizedTefSitefIp ?? '',
        normalizedTefSitefCodigoLoja ?? '',
        normalizedTefSitefTerminal ?? '',
        normalizedTefSitefParametrosAdicionais ?? '',
        normalizedTefCliSitefDllPath ?? '',
        normalizedSmartTefApiBaseUrl ?? '',
        normalizedSmartTefApiToken ?? '',
        normalizedSmartTefTimeoutMs ?? 60000,
        normalizedSmartTefTargetMode ?? 'POS',
        normalizedSmartTefTargetValue ?? '',
        normalizedPlugPagBridgeBaseUrl ?? 'http://127.0.0.1:3051',
        normalizedPlugPagBridgeTimeoutMs ?? 15000,
        saved.id
      );
    }

    await prisma.$executeRawUnsafe( 
      `UPDATE "OperationalSettings" 
       SET pix_mode = $1::text,
           pix_provider = $2::text,
           pix_webhook_secret = $3::text,
           bradesco_pix_base_url = $4::text,
           bradesco_pix_oauth_url = $5::text,
           bradesco_pix_client_id = $6::text,
           bradesco_pix_client_secret = $7::text,
           bradesco_pix_key = $8::text,
           bradesco_pix_scope = $9::text,
           bradesco_pix_development_key = $10::text,
           bradesco_pix_cert_path = $11::text,
           bradesco_pix_key_path = $12::text,
           bradesco_pix_pfx_path = $13::text,
           bradesco_pix_pfx_passphrase = $14::text,
           bradesco_pix_timeout_ms = $15::integer,
           public_site_base_url = $16::text,
           public_api_base_url = $17::text,
           oauth_google_client_id = $18::text,
           oauth_google_client_secret = $19::text,
           oauth_facebook_client_id = $20::text,
           oauth_facebook_client_secret = $21::text,
           oauth_apple_client_id = $22::text,
           oauth_apple_client_secret = $23::text,
           site_card_provider = $24::text,
           site_card_api_base_url = $25::text,
           site_card_merchant_id = $26::text,
           site_card_terminal_id = $27::text,
           site_card_api_key = $28::text,
           site_card_webhook_secret = $29::text,
           site_card_acquirer = $30::text,
           site_card_environment = $31::text,
           site_card_authorization = $32::text,
           site_card_encryption_key = $33::text,
           site_card_antifraud_disable_password = $34::text,
           site_card_enable_antifraud = $35::boolean,
           site_card_require_brand_collection = $36::boolean,
           site_card_enable_debit = $37::boolean,
           report_pdf_default_template = $38::text
       WHERE id = $39`,
      normalizedPixMode,
      normalizedPixProvider || 'mock',
      normalizedPixWebhookSecret ?? '',
      normalizedBradescoPixBaseUrl ?? '',
      normalizedBradescoPixOauthUrl ?? '',
      normalizedBradescoPixClientId ?? '',
      normalizedBradescoPixClientSecret ?? '',
      normalizedBradescoPixKey ?? '',
      normalizedBradescoPixScope ?? 'cob.write cob.read',
      normalizedBradescoPixDevelopmentKey ?? '',
      normalizedBradescoPixCertPath ?? '',
      normalizedBradescoPixKeyPath ?? '',
      normalizedBradescoPixPfxPath ?? '',
      normalizedBradescoPixPfxPassphrase ?? '',
      normalizedBradescoPixTimeoutMs ?? 15000,
      normalizedPublicSiteBaseUrl ?? '',
      normalizedPublicApiBaseUrl ?? '',
      normalizedOauthGoogleClientId ?? '',
      normalizedOauthGoogleClientSecret ?? '',
      normalizedOauthFacebookClientId ?? '',
      normalizedOauthFacebookClientSecret ?? '',
      normalizedOauthAppleClientId ?? '',
      normalizedOauthAppleClientSecret ?? '',
      normalizedSiteCardProvider ?? '',
      normalizedSiteCardApiBaseUrl ?? '',
      normalizedSiteCardMerchantId ?? '',
      normalizedSiteCardTerminalId ?? '',
      normalizedSiteCardApiKey ?? '',
      normalizedSiteCardWebhookSecret ?? '',
      normalizedSiteCardAcquirer ?? '',
      normalizedSiteCardEnvironment ?? 'PRODUCAO',
      normalizedSiteCardAuthorization ?? '',
      normalizedSiteCardEncryptionKey ?? '',
      normalizedSiteCardAntifraudDisablePassword ?? '',
      normalizedSiteCardEnableAntifraud ?? false,
      normalizedSiteCardRequireBrandCollection ?? false,
      normalizedSiteCardEnableDebit ?? false,
      normalizedReportPdfDefaultTemplate ?? 'director', 
      saved.id 
    ); 

    await prisma.$executeRawUnsafe(
      `UPDATE "OperationalSettings"
       SET nfse_enabled = $1::boolean,
           nfse_environment = $2::text,
           nfse_adn_base_url_homolog = $3::text,
           nfse_adn_base_url_prod = $4::text,
           nfse_adn_cert_path = $5::text,
           nfse_adn_key_path = $6::text,
           nfse_adn_pfx_path = $7::text,
           nfse_adn_pfx_passphrase = $8::text,
           nfse_adn_cnpj_consulta = $9::text,
           nfse_adn_timeout_ms = $10::integer,
           nfse_serie = $11::text,
           nfse_allow_prod_serie_900_override = $12::boolean,
      nfse_proximo_numero = $13::bigint,
      nfse_proximo_numero_homolog = $14::bigint,
      nfse_proximo_numero_prod = $15::bigint,
      nfse_codigo_municipio = $16::text,
      nfse_codigo_municipio_prestacao = $17::text,
      nfse_codigo_servico_municipio = $18::text,
      nfse_item_lista_servico = $19::text,
      nfse_codigo_tributacao_municipio = $20::text,
      nfse_cnae = $21::text,
      nfse_aliquota_percentual = $22::numeric,
      nfse_nbs_code = $23::text,
      nfse_pis_aliquota_percentual = $24::numeric,
      nfse_cofins_aliquota_percentual = $25::numeric,
      nfse_pis_cofins_cst = $26::text,
      nfse_tp_ret_pis_cofins = $27::text,
      nfse_tot_trib_fed_percentual = $28::numeric,
      nfse_tot_trib_est_percentual = $29::numeric,
      nfse_tot_trib_mun_percentual = $30::numeric,
      nfse_allow_anonymous_tomador = $31::boolean
       WHERE id = $32`,
      finalNfseEnabled,
      finalNfseEnvironment,
      finalNfseAdnBaseUrlHomolog,
      finalNfseAdnBaseUrlProd,
      finalNfseAdnCertPath,
      finalNfseAdnKeyPath,
      finalNfseAdnPfxPath,
      finalNfseAdnPfxPassphrase,
      finalNfseAdnCnpjConsulta,
      finalNfseAdnTimeoutMs,
      finalNfseSerie,
      finalNfseAllowProdSerie900Override,
      normalizedNfseProximoNumero,
      persistedNfseProximoNumeroHomolog,
      persistedNfseProximoNumeroProd,
      finalNfseCodigoMunicipio,
      finalNfseCodigoMunicipioPrestacao,
      finalNfseCodigoServicoMunicipio,
      finalNfseItemListaServico,
      finalNfseCodigoTributacaoMunicipio,
      finalNfseCnae,
      finalNfseAliquotaPercentual,
      finalNfseNbsCode,
      finalNfsePisAliquotaPercentual,
      finalNfseCofinsAliquotaPercentual,
      finalNfsePisCofinsCst,
      finalNfseTpRetPisCofins,
      finalNfseTotTribFedPercentual,
      finalNfseTotTribEstPercentual,
      finalNfseTotTribMunPercentual,
      finalNfseAllowAnonymousTomador,
      saved.id
    );

    return await SettingsService.getOperationalSettings(); 
  } 
} 
