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
    enableTimeSlots?: boolean;
    slotDurationMinutes?: number;
    slotCapacity?: number;
    maxOverallCapacity?: number;
}

export class SettingsService {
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

    return settings;
  }

  /**
   * Criar ou atualizar configurações operacionais
   */
  static async saveOperationalSettings(data: OperationalSettingsInput) {
    const existing = await prisma.operationalSettings.findFirst();
    const normalizedOpenDays = SettingsService.normalizeWeekDays(data.openWeekDays);
    const normalizedOpenDaysPdv = SettingsService.normalizeWeekDays(data.openWeekDaysPdv);
    const normalizedOpenDaysSite = SettingsService.normalizeWeekDays(data.openWeekDaysSite);
    const normalizedPdvStartDate = SettingsService.normalizeDate(data.pdvStartDate);
    const normalizedPdvEndDate = SettingsService.normalizeDate(data.pdvEndDate);
    const normalizedSiteStartDate = SettingsService.normalizeDate(data.siteStartDate);
    const normalizedSiteEndDate = SettingsService.normalizeDate(data.siteEndDate);
    
    return await prisma.operationalSettings.upsert({
      where: { id: existing?.id || '' },
      update: {
        ...data,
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
        ...data as any,
        ...(normalizedOpenDays ? { openWeekDays: normalizedOpenDays } : {}),
        ...(normalizedOpenDaysPdv ? { openWeekDaysPdv: normalizedOpenDaysPdv } : {}),
        ...(normalizedOpenDaysSite ? { openWeekDaysSite: normalizedOpenDaysSite } : {}),
        ...(normalizedPdvStartDate !== undefined ? { pdvStartDate: normalizedPdvStartDate } : {}),
        ...(normalizedPdvEndDate !== undefined ? { pdvEndDate: normalizedPdvEndDate } : {}),
        ...(normalizedSiteStartDate !== undefined ? { siteStartDate: normalizedSiteStartDate } : {}),
        ...(normalizedSiteEndDate !== undefined ? { siteEndDate: normalizedSiteEndDate } : {}),
      },
    });
  }
}
