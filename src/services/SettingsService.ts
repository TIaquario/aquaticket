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
    enableTimeSlots?: boolean;
    slotDurationMinutes?: number;
    slotCapacity?: number;
    maxOverallCapacity?: number;
}

export class SettingsService {
  private static readonly paymentMethodsAllowed = ['PIX', 'CREDITO', 'DEBITO', 'DINHEIRO'] as const;
  private static readonly pdvPrintModesAllowed = ['BOTH', 'TICKETS_ONLY', 'RECEIPT_ONLY'] as const;
  private static readonly pdvReceiptFontSizesAllowed = ['NORMAL', 'LARGE', 'XLARGE'] as const;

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
    let settings = await prisma.operationalSettings.findFirst();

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
    }>>(
      `SELECT blocked_dates_pdv, blocked_dates_site, pdv_payment_methods_enabled, site_payment_methods_enabled, pdv_print_mode, pdv_receipt_copies, pdv_ticket_copies, pdv_pix_receipt_copies, pdv_tef_receipt_copies, pdv_allow_single_electronic_copy, pdv_receipt_font_size, pdv_tef_receipt_compact, pdv_ticket_separate_jobs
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
    };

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
    };
  }

  /**
   * Criar ou atualizar configurações operacionais
   */
  static async saveOperationalSettings(data: OperationalSettingsInput) {
    await SettingsService.ensureOperationalBlockedDateColumns();
    await SettingsService.ensureOperationalPaymentMethodColumns();
    await SettingsService.ensureOperationalPrintColumns();
    const existing = await prisma.operationalSettings.findFirst();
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
      normalizedPdvTicketSeparateJobs !== undefined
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
             pdv_ticket_separate_jobs = $13::boolean
         WHERE id = $14`,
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
        saved.id
      );
    }

    return await SettingsService.getOperationalSettings();
  }
}
