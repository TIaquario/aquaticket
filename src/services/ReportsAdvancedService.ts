/**
 * ReportsAdvancedService - RelatÃ³rios AvanÃ§ados para GestÃ£o
 * 
 * Gera relatÃ³rios detalhados para contabilidade e planejamento:
 * - Vendas por perÃ­odo (diÃ¡rio, semanal, mensal)
 * - Curva de visitantes por hora
 * - Resumo tributÃ¡rio para contador
 * 
 * Suporta exportaÃ§Ã£o em CSV (Excel) e PDF
 */

import { prisma } from '../lib/prisma';
import { createObjectCsvWriter } from 'csv-writer';
import PDFDocument from 'pdfkit';
import fs from 'fs';
import path from 'path';

// ============================================================================
// TIPOS E INTERFACES
// ============================================================================

export interface SalesReportData {
  date: string;
  totalSales: number;
  totalAmount: number;
  averageTicket: number;
  paymentMethods: {
    cash: number;
    credit: number;
    debit: number;
    pix: number;
  };
}

export interface VisitorsCurveData {
  hour: number;
  visitors: number;
  revenue: number;
}

export interface TaxSummaryData {
  month: string;
  totalRevenue: number;
  taxBase: number;
  estimatedTax: number;
  totalTransactions: number;
  averageTransaction: number;
  paymentBreakdown: {
    cash: { count: number; amount: number };
    card: { count: number; amount: number };
    pix: { count: number; amount: number };
  };
}

export interface ReportFilters {
  startDate: Date;
  endDate: Date;
  format?: 'csv' | 'pdf';
}

interface BrandProfile {
  displayName: string;
  legalName: string;
  cnpj: string;
  footer: string;
}

// ============================================================================
// SERVIÃ‡O PRINCIPAL
// ============================================================================

export class ReportsAdvancedService {
  private reportsDir: string;
  private brandLogoPath: string;

  constructor() {
    // DiretÃ³rio para armazenar relatÃ³rios temporÃ¡rios
    this.reportsDir = path.join(process.cwd(), 'reports');
    this.brandLogoPath = path.join(process.cwd(), 'pdv-frontend', 'public', 'branding', 'logo-aquaticket.png');
    if (!fs.existsSync(this.reportsDir)) {
      fs.mkdirSync(this.reportsDir, { recursive: true });
    }
  }

  private drawBrandLogo(doc: InstanceType<typeof PDFDocument>): void {
    try {
      if (fs.existsSync(this.brandLogoPath)) {
        doc.image(this.brandLogoPath, 50, 30, { width: 220 });
        doc.y = 98;
      }
    } catch {
      // Logo opcional
    }
  }

  private async getBrandProfile(): Promise<BrandProfile> {
    const defaults: BrandProfile = {
      displayName: 'Aquário de Ubatuba',
      legalName: 'Argonauta Comércio e Serviços Oceanográficos LTDA',
      cnpj: '00.643.743/0001-80',
      footer: 'Documento auxiliar - Não é documento fiscal',
    };

    try {
      const settings = await prisma.companySettings.findFirst({
        where: { isActive: true },
        select: {
          tradeName: true,
          legalName: true,
          document: true,
        },
      });
      if (!settings) return defaults;
      return {
        displayName: (settings.tradeName || '').trim() || defaults.displayName,
        legalName: (settings.legalName || '').trim() || defaults.legalName,
        cnpj: (settings.document || '').trim() || defaults.cnpj,
        footer: defaults.footer,
      };
    } catch {
      return defaults;
    }
  }

  private drawBrandSignature(doc: InstanceType<typeof PDFDocument>, brand: BrandProfile): void {
    doc
      .fontSize(8)
      .text(brand.displayName, { align: 'center' })
      .text(brand.legalName, { align: 'center' })
      .text(`CNPJ: ${brand.cnpj}`, { align: 'center' })
      .text(brand.footer, { align: 'center' });
  }

  // ==========================================================================
  // RELATÃ“RIO 1: VENDAS POR PERÃODO
  // ==========================================================================

  /**
   * Gera relatÃ³rio de vendas por perÃ­odo
   */
  async getSalesReport(filters: ReportFilters): Promise<SalesReportData[]> {
    const { startDate, endDate } = filters;

    console.log(`[ReportsAdvanced] Gerando relatÃ³rio de vendas: ${startDate} a ${endDate}`);

    // Query otimizada para vendas diÃ¡rias com JOIN em Transaction
    const salesByDay = await prisma.$queryRaw<any[]>`
      SELECT
        DATE(o."createdAt") as date,
        COUNT(DISTINCT o.id) as total_sales,
        SUM(o.total) as total_amount,
        AVG(o.total) as average_ticket,
        SUM(CASE WHEN t."paymentMethod" = 'CASH' THEN o.total ELSE 0 END) as cash_amount,
        SUM(CASE WHEN t."paymentMethod" = 'CREDIT' THEN o.total ELSE 0 END) as credit_amount,
        SUM(CASE WHEN t."paymentMethod" = 'DEBIT' THEN o.total ELSE 0 END) as debit_amount,
        SUM(CASE WHEN t."paymentMethod" = 'PIX' THEN o.total ELSE 0 END) as pix_amount
      FROM "Order" o
      LEFT JOIN "Transaction" t ON t."orderId" = o.id
      WHERE o.status = 'PAID'
        AND o."createdAt" >= ${startDate}
        AND o."createdAt" <= ${endDate}
      GROUP BY DATE(o."createdAt")
      ORDER BY date ASC
    `;

    return salesByDay.map((row: any) => ({
      date: row.date.toISOString().split('T')[0],
      totalSales: Number(row.total_sales),
      totalAmount: Number(row.total_amount),
      averageTicket: Number(row.average_ticket),
      paymentMethods: {
        cash: Number(row.cash_amount || 0),
        credit: Number(row.credit_amount || 0),
        debit: Number(row.debit_amount || 0),
        pix: Number(row.pix_amount || 0),
      },
    }));
  }

  /**
   * Exporta relatÃ³rio de vendas para CSV
   */
  async exportSalesReportCSV(filters: ReportFilters): Promise<string> {
    const data = await this.getSalesReport(filters);

    const filename = `vendas_${filters.startDate.toISOString().split('T')[0]}_${filters.endDate.toISOString().split('T')[0]}.csv`;
    const filepath = path.join(this.reportsDir, filename);

    const csvWriter = createObjectCsvWriter({
      path: filepath,
      header: [
        { id: 'date', title: 'Data' },
        { id: 'totalSales', title: 'Total de Vendas' },
        { id: 'totalAmount', title: 'Valor Total (R$)' },
        { id: 'averageTicket', title: 'Ticket MÃ©dio (R$)' },
        { id: 'paymentMethods.cash', title: 'Dinheiro (qtd)' },
        { id: 'paymentMethods.credit', title: 'CrÃ©dito (qtd)' },
        { id: 'paymentMethods.debit', title: 'DÃ©bito (qtd)' },
        { id: 'paymentMethods.pix', title: 'PIX (qtd)' },
      ],
    });

    await csvWriter.writeRecords(data);

    console.log(`[ReportsAdvanced] CSV gerado: ${filepath}`);
    return filepath;
  }

  /**
   * Exporta relatÃ³rio de vendas para PDF
   */
  async exportSalesReportPDF(filters: ReportFilters): Promise<string> {
    const data = await this.getSalesReport(filters);
    const brand = await this.getBrandProfile();

    const filename = `vendas_${filters.startDate.toISOString().split('T')[0]}_${filters.endDate.toISOString().split('T')[0]}.pdf`;
    const filepath = path.join(this.reportsDir, filename);

    const doc = new PDFDocument({ margin: 50 });
    const stream = fs.createWriteStream(filepath);
    doc.pipe(stream);

    this.drawBrandLogo(doc);

    // CabeÃ§alho
    doc
      .fontSize(20)
      .text('RelatÃ³rio de Vendas', { align: 'center' })
      .moveDown();

    doc
      .fontSize(12)
      .text(`PerÃ­odo: ${filters.startDate.toLocaleDateString('pt-BR')} a ${filters.endDate.toLocaleDateString('pt-BR')}`, { align: 'center' })
      .moveDown(2);

    // Resumo geral
    const totalSales = data.reduce((sum, d) => sum + d.totalSales, 0);
    const totalRevenue = data.reduce((sum, d) => sum + d.totalAmount, 0);
    const averageTicket = totalRevenue / totalSales;

    doc
      .fontSize(14)
      .text('Resumo Geral', { underline: true })
      .moveDown(0.5);

    doc
      .fontSize(11)
      .text(`Total de Vendas: ${totalSales}`)
      .text(`Faturamento Total: R$ ${totalRevenue.toFixed(2)}`)
      .text(`Ticket MÃ©dio: R$ ${averageTicket.toFixed(2)}`)
      .moveDown(2);

    // Tabela de vendas por dia
    doc
      .fontSize(14)
      .text('Vendas por Dia', { underline: true })
      .moveDown(0.5);

    doc.fontSize(9);

    // CabeÃ§alho da tabela
    const tableTop = doc.y;
    const colWidths = [80, 80, 100, 100, 80, 80];
    const headers = ['Data', 'Vendas', 'Valor (R$)', 'Ticket (R$)', 'Dinheiro', 'CartÃ£o'];

    let x = 50;
    headers.forEach((header, i) => {
      doc.text(header, x, tableTop, { width: colWidths[i], align: 'left' });
      x += colWidths[i];
    });

    doc.moveDown(0.5);

    // Dados da tabela
    data.forEach((row) => {
      const y = doc.y;
      x = 50;

      const cardTotal = row.paymentMethods.credit + row.paymentMethods.debit + row.paymentMethods.pix;

      const values = [
        row.date,
        row.totalSales.toString(),
        row.totalAmount.toFixed(2),
        row.averageTicket.toFixed(2),
        row.paymentMethods.cash.toString(),
        cardTotal.toString(),
      ];

      values.forEach((value, i) => {
        doc.text(value, x, y, { width: colWidths[i], align: 'left' });
        x += colWidths[i];
      });

      doc.moveDown(0.3);
    });

    // RodapÃ©
    doc
      .moveDown(2)
      .fontSize(8)
      .text(`Gerado em: ${new Date().toLocaleString('pt-BR')}`, { align: 'center' });
    this.drawBrandSignature(doc, brand);

    doc.end();

    return new Promise((resolve, reject) => {
      stream.on('finish', () => {
        console.log(`[ReportsAdvanced] PDF gerado: ${filepath}`);
        resolve(filepath);
      });
      stream.on('error', reject);
    });
  }

  // ==========================================================================
  // RELATÃ“RIO 2: CURVA DE VISITANTES POR HORA
  // ==========================================================================

  /**
   * Gera curva de visitantes por hora (para ajustar escala de funcionÃ¡rios)
   */
  async getVisitorsCurve(date: Date): Promise<VisitorsCurveData[]> {
    console.log(`[ReportsAdvanced] Gerando curva de visitantes para: ${date.toISOString().split('T')[0]}`);

    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);

    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);

    const visitorsByHour = await prisma.$queryRaw<any[]>`
      SELECT
        EXTRACT(HOUR FROM "createdAt") as hour,
        COUNT(*) as visitors,
        SUM(total) as revenue
      FROM "Order"
      WHERE status = 'PAID'
        AND "createdAt" >= ${startOfDay}
        AND "createdAt" <= ${endOfDay}
      GROUP BY EXTRACT(HOUR FROM "createdAt")
      ORDER BY hour ASC
    `;

    return visitorsByHour.map((row: any) => ({
      hour: Number(row.hour),
      visitors: Number(row.visitors),
      revenue: Number(row.revenue),
    }));
  }

  /**
   * Exporta curva de visitantes para CSV
   */
  async exportVisitorsCurveCSV(date: Date): Promise<string> {
    const data = await this.getVisitorsCurve(date);

    const filename = `curva_visitantes_${date.toISOString().split('T')[0]}.csv`;
    const filepath = path.join(this.reportsDir, filename);

    const csvWriter = createObjectCsvWriter({
      path: filepath,
      header: [
        { id: 'hour', title: 'Hora' },
        { id: 'visitors', title: 'Visitantes' },
        { id: 'revenue', title: 'Receita (R$)' },
      ],
    });

    await csvWriter.writeRecords(data);

    console.log(`[ReportsAdvanced] CSV gerado: ${filepath}`);
    return filepath;
  }

  /**
   * Exporta curva de visitantes para PDF
   */
  async exportVisitorsCurvePDF(date: Date): Promise<string> {
    const data = await this.getVisitorsCurve(date);
    const brand = await this.getBrandProfile();

    const filename = `curva_visitantes_${date.toISOString().split('T')[0]}.pdf`;
    const filepath = path.join(this.reportsDir, filename);

    const doc = new PDFDocument({ margin: 50 });
    const stream = fs.createWriteStream(filepath);
    doc.pipe(stream);

    this.drawBrandLogo(doc);

    // CabeÃ§alho
    doc
      .fontSize(20)
      .text('Curva de Visitantes por Hora', { align: 'center' })
      .moveDown();

    doc
      .fontSize(12)
      .text(`Data: ${date.toLocaleDateString('pt-BR')}`, { align: 'center' })
      .moveDown(2);

    // Resumo
    const totalVisitors = data.reduce((sum, d) => sum + d.visitors, 0);
    const totalRevenue = data.reduce((sum, d) => sum + d.revenue, 0);
    const peakHour = data.reduce((max, d) => (d.visitors > max.visitors ? d : max), data[0]);

    doc
      .fontSize(14)
      .text('Resumo', { underline: true })
      .moveDown(0.5);

    doc
      .fontSize(11)
      .text(`Total de Visitantes: ${totalVisitors}`)
      .text(`Receita Total: R$ ${totalRevenue.toFixed(2)}`)
      .text(`HorÃ¡rio de Pico: ${peakHour?.hour}h (${peakHour?.visitors} visitantes)`)
      .moveDown(2);

    // Tabela
    doc
      .fontSize(14)
      .text('DistribuiÃ§Ã£o por Hora', { underline: true })
      .moveDown(0.5);

    doc.fontSize(10);

    const tableTop = doc.y;
    const colWidths = [100, 150, 150];
    const headers = ['Hora', 'Visitantes', 'Receita (R$)'];

    let x = 50;
    headers.forEach((header, i) => {
      doc.text(header, x, tableTop, { width: colWidths[i], align: 'left' });
      x += colWidths[i];
    });

    doc.moveDown(0.5);

    data.forEach((row) => {
      const y = doc.y;
      x = 50;

      const values = [
        `${row.hour}:00`,
        row.visitors.toString(),
        row.revenue.toFixed(2),
      ];

      values.forEach((value, i) => {
        doc.text(value, x, y, { width: colWidths[i], align: 'left' });
        x += colWidths[i];
      });

      doc.moveDown(0.3);
    });

    // RecomendaÃ§Ãµes
    doc
      .moveDown(2)
      .fontSize(12)
      .text('RecomendaÃ§Ãµes de Escala', { underline: true })
      .moveDown(0.5);

    doc
      .fontSize(10)
      .text('â€¢ Aumente a equipe durante horÃ¡rios de pico (10h-14h)')
      .text('â€¢ Reduza equipe em horÃ¡rios de baixa demanda (antes de 10h)')
      .text('â€¢ Considere promoÃ§Ãµes em horÃ¡rios menos movimentados');

    // RodapÃ©
    doc
      .moveDown(2)
      .fontSize(8)
      .text(`Gerado em: ${new Date().toLocaleString('pt-BR')}`, { align: 'center' });
    this.drawBrandSignature(doc, brand);

    doc.end();

    return new Promise((resolve, reject) => {
      stream.on('finish', () => {
        console.log(`[ReportsAdvanced] PDF gerado: ${filepath}`);
        resolve(filepath);
      });
      stream.on('error', reject);
    });
  }

  // ==========================================================================
  // RELATÃ“RIO 3: RESUMO TRIBUTÃRIO (PARA CONTADOR)
  // ==========================================================================

  /**
   * Gera resumo tributÃ¡rio mensal para contabilidade
   */
  async getTaxSummary(year: number, month: number): Promise<TaxSummaryData> {
    console.log(`[ReportsAdvanced] Gerando resumo tributÃ¡rio: ${month}/${year}`);

    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 0, 23, 59, 59, 999);

    // Dados agregados com JOIN em Transaction
    const summary = await prisma.$queryRaw<any[]>`
      SELECT
        COUNT(DISTINCT o.id) as total_transactions,
        SUM(o.total) as total_revenue,
        AVG(o.total) as average_transaction,
        SUM(CASE WHEN t."paymentMethod" = 'CASH' THEN 1 ELSE 0 END) as cash_count,
        SUM(CASE WHEN t."paymentMethod" = 'CASH' THEN o.total ELSE 0 END) as cash_amount,
        SUM(CASE WHEN t."paymentMethod" IN ('CREDIT', 'DEBIT') THEN 1 ELSE 0 END) as card_count,
        SUM(CASE WHEN t."paymentMethod" IN ('CREDIT', 'DEBIT') THEN o.total ELSE 0 END) as card_amount,
        SUM(CASE WHEN t."paymentMethod" = 'PIX' THEN 1 ELSE 0 END) as pix_count,
        SUM(CASE WHEN t."paymentMethod" = 'PIX' THEN o.total ELSE 0 END) as pix_amount
      FROM "Order" o
      LEFT JOIN "Transaction" t ON t."orderId" = o.id
      WHERE o.status = 'PAID'
        AND o."createdAt" >= ${startDate}
        AND o."createdAt" <= ${endDate}
    `;

    const row = summary[0];
    const totalRevenue = Number(row.total_revenue || 0);

    // Estimativa de impostos (ajustar conforme regime tributÃ¡rio real)
    const taxRate = 0.08; // 8% - Exemplo: Simples Nacional
    const estimatedTax = totalRevenue * taxRate;

    return {
      month: `${month.toString().padStart(2, '0')}/${year}`,
      totalRevenue,
      taxBase: totalRevenue,
      estimatedTax,
      totalTransactions: Number(row.total_transactions || 0),
      averageTransaction: Number(row.average_transaction || 0),
      paymentBreakdown: {
        cash: {
          count: Number(row.cash_count || 0),
          amount: Number(row.cash_amount || 0),
        },
        card: {
          count: Number(row.card_count || 0),
          amount: Number(row.card_amount || 0),
        },
        pix: {
          count: Number(row.pix_count || 0),
          amount: Number(row.pix_amount || 0),
        },
      },
    };
  }

  /**
   * Exporta resumo tributÃ¡rio para CSV
   */
  async exportTaxSummaryCSV(year: number, month: number): Promise<string> {
    const data = await this.getTaxSummary(year, month);

    const filename = `resumo_tributario_${year}_${month.toString().padStart(2, '0')}.csv`;
    const filepath = path.join(this.reportsDir, filename);

    const records = [
      { campo: 'MÃªs/Ano', valor: data.month },
      { campo: 'Receita Total', valor: `R$ ${data.totalRevenue.toFixed(2)}` },
      { campo: 'Base de CÃ¡lculo', valor: `R$ ${data.taxBase.toFixed(2)}` },
      { campo: 'Imposto Estimado (8%)', valor: `R$ ${data.estimatedTax.toFixed(2)}` },
      { campo: 'Total de TransaÃ§Ãµes', valor: data.totalTransactions },
      { campo: 'Ticket MÃ©dio', valor: `R$ ${data.averageTransaction.toFixed(2)}` },
      { campo: '', valor: '' },
      { campo: 'DINHEIRO - Quantidade', valor: data.paymentBreakdown.cash.count },
      { campo: 'DINHEIRO - Valor', valor: `R$ ${data.paymentBreakdown.cash.amount.toFixed(2)}` },
      { campo: 'CARTÃƒO - Quantidade', valor: data.paymentBreakdown.card.count },
      { campo: 'CARTÃƒO - Valor', valor: `R$ ${data.paymentBreakdown.card.amount.toFixed(2)}` },
      { campo: 'PIX - Quantidade', valor: data.paymentBreakdown.pix.count },
      { campo: 'PIX - Valor', valor: `R$ ${data.paymentBreakdown.pix.amount.toFixed(2)}` },
    ];

    const csvWriter = createObjectCsvWriter({
      path: filepath,
      header: [
        { id: 'campo', title: 'Campo' },
        { id: 'valor', title: 'Valor' },
      ],
    });

    await csvWriter.writeRecords(records);

    console.log(`[ReportsAdvanced] CSV tributÃ¡rio gerado: ${filepath}`);
    return filepath;
  }

  /**
   * Exporta resumo tributÃ¡rio para PDF
   */
  async exportTaxSummaryPDF(year: number, month: number): Promise<string> {
    console.log(`[ReportsAdvanced] Iniciando exportTaxSummaryPDF para ${month}/${year}`);
    
    const data = await this.getTaxSummary(year, month);
    const brand = await this.getBrandProfile();
    console.log(`[ReportsAdvanced] Dados obtidos:`, data);

    const filename = `resumo_tributario_${year}_${month.toString().padStart(2, '0')}.pdf`;
    const filepath = path.join(this.reportsDir, filename);
    console.log(`[ReportsAdvanced] Arquivo serÃ¡ salvo em: ${filepath}`);

    const doc = new PDFDocument({ margin: 50 });
    const stream = fs.createWriteStream(filepath);
    doc.pipe(stream);

    this.drawBrandLogo(doc);

    // CabeÃ§alho
    doc
      .fontSize(20)
      .text('Resumo TributÃ¡rio Mensal', { align: 'center' })
      .moveDown();

    doc
      .fontSize(12)
      .text(`ReferÃªncia: ${data.month}`, { align: 'center' })
      .moveDown(2);

    // Dados Gerais
    doc
      .fontSize(14)
      .text('Dados Gerais', { underline: true })
      .moveDown(0.5);

    doc
      .fontSize(11)
      .text(`Receita Total: R$ ${(data.totalRevenue || 0).toFixed(2)}`)
      .text(`Base de CÃ¡lculo: R$ ${(data.taxBase || 0).toFixed(2)}`)
      .text(`Imposto Estimado (8%): R$ ${(data.estimatedTax || 0).toFixed(2)}`)
      .text(`Total de TransaÃ§Ãµes: ${data.totalTransactions || 0}`)
      .text(`Ticket MÃ©dio: R$ ${(data.averageTransaction || 0).toFixed(2)}`)
      .moveDown(2);

    // Breakdown por Meio de Pagamento
    doc
      .fontSize(14)
      .text('Detalhamento por Meio de Pagamento', { underline: true })
      .moveDown(0.5);

    doc.fontSize(11);

    const payments = [
      { name: 'Dinheiro', data: data.paymentBreakdown.cash },
      { name: 'CartÃ£o', data: data.paymentBreakdown.card },
      { name: 'PIX', data: data.paymentBreakdown.pix },
    ];

    payments.forEach((payment) => {
      const percentage = data.totalRevenue > 0 ? (payment.data.amount / data.totalRevenue) * 100 : 0;
      const safePercentage = isNaN(percentage) || !isFinite(percentage) ? 0 : percentage;
      doc
        .text(`${payment.name}:`)
        .text(`  Quantidade: ${payment.data.count || 0}`, { indent: 20 })
        .text(`  Valor: R$ ${(payment.data.amount || 0).toFixed(2)} (${safePercentage.toFixed(1)}%)`, { indent: 20 })
        .moveDown(0.5);
    });

    // ObservaÃ§Ãµes
    doc
      .moveDown(2)
      .fontSize(12)
      .text('ObservaÃ§Ãµes Importantes', { underline: true })
      .moveDown(0.5);

    doc
      .fontSize(10)
      .text('â€¢ Os valores apresentados sÃ£o brutos, sem deduÃ§Ã£o de custos operacionais')
      .text('â€¢ A alÃ­quota de 8% Ã© uma estimativa baseada no Simples Nacional')
      .text('â€¢ Consulte seu contador para valores exatos de impostos')
      .text('â€¢ Este relatÃ³rio deve ser usado apenas como referÃªncia gerencial');

    // RodapÃ©
    doc
      .moveDown(2)
      .fontSize(8)
      .text(`Gerado em: ${new Date().toLocaleString('pt-BR')}`, { align: 'center' });
    this.drawBrandSignature(doc, brand);
    doc.text('ATENÃ‡ÃƒO: Este documento NÃƒO substitui a documentaÃ§Ã£o fiscal oficial', { align: 'center' });

    doc.end();

    return new Promise((resolve, reject) => {
      stream.on('finish', () => {
        console.log(`[ReportsAdvanced] PDF tributÃ¡rio gerado: ${filepath}`);
        resolve(filepath);
      });
      stream.on('error', reject);
    });
  }
}

// Singleton
export const reportsAdvancedService = new ReportsAdvancedService();





