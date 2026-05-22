/**
 * ReportsAdvancedService - Relatórios Avançados para Gestão
 * 
 * Gera relatórios detalhados para contabilidade e planejamento:
 * - Vendas por período (diário, semanal, mensal)
 * - Curva de visitantes por hora
 * - Resumo tributário para contador
 * 
 * Suporta exportação em CSV (Excel) e PDF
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

export interface OperatorsSalesData {
  nome: string;
  email: string;
  role: string;
  quantidadeVendas: number;
  totalVendido: number;
  quantidadeIngressos: number;
  ticketMedio: number;
}

// ============================================================================
// SERVIÇO PRINCIPAL
// ============================================================================

export class ReportsAdvancedService {
  private reportsDir: string;
  private brandLogoPath: string;
  private readonly theme = {
    navy: '#0b1f3a',
    cyan: '#0ea5c6',
    slate: '#475569',
    light: '#f8fafc',
    border: '#cbd5e1',
  };

  constructor() {
    // Diretório para armazenar relatórios temporários
    this.reportsDir = path.join(process.cwd(), 'reports');
    this.brandLogoPath = path.join(process.cwd(), 'pdv-frontend', 'public', 'branding', 'logo-aquaticket.png');
    if (!fs.existsSync(this.reportsDir)) {
      fs.mkdirSync(this.reportsDir, { recursive: true });
    }
  }

  private drawBrandLogo(doc: InstanceType<typeof PDFDocument>): void {
    try {
      if (fs.existsSync(this.brandLogoPath)) {
        const maxWidth = Math.min(110, doc.page.width - 90);
        doc.image(this.brandLogoPath, 30, 20, { width: maxWidth });
        doc.y = 58;
      }
    } catch {
      // Logo opcional
    }
  }

  private drawExecutiveHeader(
    doc: InstanceType<typeof PDFDocument>,
    reportTitle: string,
    period?: { startDate?: Date; endDate?: Date }
  ): void {
    const pageLeft = 38;
    const pageWidth = doc.page.width - 76;
    const top = 18;
    const h = 54;

    doc.save();
    doc.roundedRect(pageLeft, top, pageWidth, h, 8).fill(this.theme.light);
    doc.roundedRect(pageLeft, top, pageWidth, h, 8).lineWidth(0.8).stroke(this.theme.border);
    doc.restore();

    this.drawBrandLogo(doc);
    doc
      .fontSize(18)
      .fillColor(this.theme.navy)
      .text(reportTitle || 'Relatório', pageLeft, top + 10, { align: 'center', width: pageWidth });

    const periodText =
      period?.startDate && period?.endDate
        ? `Período: ${period.startDate.toLocaleDateString('pt-BR')} a ${period.endDate.toLocaleDateString('pt-BR')}`
        : 'Período: não informado';
    const emittedAt = `Emitido em: ${new Date().toLocaleString('pt-BR')}`;
    doc
      .fontSize(9)
      .fillColor(this.theme.slate)
      .text(`${periodText}  |  ${emittedAt}`, pageLeft, top + 35, { align: 'center', width: pageWidth });

    doc.y = top + h + 12;
  }

  private drawCoverPage(
    doc: InstanceType<typeof PDFDocument>,
    reportTitle: string,
    period?: { startDate?: Date; endDate?: Date }
  ): void {
    const pageLeft = 38;
    const pageWidth = doc.page.width - 76;
    const top = 28;

    doc.save();
    doc.rect(0, 0, doc.page.width, doc.page.height).fill('#ffffff');
    doc.restore();

    this.drawBrandLogo(doc);

    doc.save();
    doc.roundedRect(pageLeft, top + 42, pageWidth, 130, 10).fill(this.theme.navy);
    doc.restore();

    doc
      .fontSize(10)
      .fillColor('#bae6fd')
      .text('RELATÓRIO EXECUTIVO', pageLeft + 24, top + 62, { width: pageWidth - 48, align: 'left' });
    doc
      .fontSize(28)
      .fillColor('#ffffff')
      .text(reportTitle || 'Relatório', pageLeft + 24, top + 80, { width: pageWidth - 48, align: 'left' });

    const periodText =
      period?.startDate && period?.endDate
        ? `${period.startDate.toLocaleDateString('pt-BR')} até ${period.endDate.toLocaleDateString('pt-BR')}`
        : 'Período não informado';
    doc
      .fontSize(12)
      .fillColor('#e2e8f0')
      .text(periodText, pageLeft + 24, top + 122, { width: pageWidth - 48, align: 'left' });

    doc
      .fontSize(9)
      .fillColor(this.theme.slate)
      .text(`Gerado automaticamente em ${new Date().toLocaleString('pt-BR')}`, pageLeft, top + 192, {
        width: pageWidth,
        align: 'left',
      });

    doc.addPage({ margin: 38, size: 'A4', layout: 'landscape' });
  }

  private drawKpiStrip(
    doc: InstanceType<typeof PDFDocument>,
    cards: Array<{ label: string; value: string }>
  ): void {
    if (!cards.length) return;
    const pageLeft = 38;
    const pageWidth = doc.page.width - 76;
    const gap = 8;
    const safeCards = cards.slice(0, 6);
    const colCount = Math.min(3, safeCards.length);
    const rows = Math.ceil(safeCards.length / colCount);
    const cardWidth = (pageWidth - gap * (colCount - 1)) / colCount;
    const cardHeight = 40;
    const top = doc.y;

    safeCards.forEach((card, index) => {
      const row = Math.floor(index / colCount);
      const col = index % colCount;
      const x = pageLeft + col * (cardWidth + gap);
      const y = top + row * (cardHeight + gap);
      doc.save();
      doc.roundedRect(x, y, cardWidth, cardHeight, 6).fill('#ffffff');
      doc.roundedRect(x, y, cardWidth, cardHeight, 6).lineWidth(0.7).stroke(this.theme.border);
      doc.restore();
      doc.fontSize(7).fillColor(this.theme.slate).text(card.label, x + 8, y + 6, { width: cardWidth - 16 });
      doc.fontSize(11).fillColor(this.theme.navy).text(card.value, x + 8, y + 19, { width: cardWidth - 16 });
    });

    doc.y = top + rows * cardHeight + (rows - 1) * gap + 10;
  }

  private drawExecutiveFooter(doc: InstanceType<typeof PDFDocument>): void {
    const footerY = doc.page.height - 20;
    doc
      .fontSize(7)
      .fillColor('#94a3b8')
      .text('AquaTicket • Relatório confidencial para uso interno', 38, footerY, {
        align: 'left',
        width: doc.page.width - 76,
      });
    doc
      .fontSize(7)
      .fillColor('#94a3b8')
      .text(`Página ${doc.bufferedPageRange().count}`, 38, footerY, {
        align: 'right',
        width: doc.page.width - 76,
      });
  }

  async exportGenericReportPDF(
    reportTitle: string,
    payload: unknown,
    period?: { startDate?: Date; endDate?: Date },
    options?: { selectedColumns?: string[]; template?: 'operational' | 'director' }
  ): Promise<string> {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const safeTitle = (reportTitle || 'relatorio')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'relatorio';
    const filename = `${safeTitle}_${stamp}.pdf`;
    const filepath = path.join(this.reportsDir, filename);

    const doc = new PDFDocument({ margin: 38, size: 'A4', layout: 'landscape' });
    const stream = fs.createWriteStream(filepath);
    doc.pipe(stream);
    const pdfTemplate = options?.template === 'director' ? 'director' : 'operational';
    if (pdfTemplate === 'director') {
      this.drawCoverPage(doc, reportTitle || 'Relatório', period);
    }
    this.drawExecutiveHeader(doc, reportTitle || 'Relatório', period);

    const payloadObj = payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload as Record<string, unknown>)
      : null;
    const hasResumoVendasShape =
      !!payloadObj &&
      payloadObj.kpis &&
      payloadObj.serie &&
      Array.isArray(payloadObj.serie);

    if (hasResumoVendasShape) {
      const width = doc.page.width - 76;
      const contentLeft = 38;
      const kpis = payloadObj!.kpis as Record<string, unknown>;
      const serie = payloadObj!.serie as Array<Record<string, unknown>>;
      const normalize = (value: string) =>
        String(value || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .trim();
      const selectedNormalized = (options?.selectedColumns || []).map((s) => normalize(s));
      const includeBySelection = (aliases: string[]) =>
        selectedNormalized.length === 0 || aliases.some((alias) => selectedNormalized.includes(normalize(alias)));
      const toMoney = (value: unknown) =>
        `R$ ${Number(value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      const formatPeriodo = (value: unknown): string => {
        if (!value) return '-';
        const text = String(value);
        const dateOnly = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (dateOnly) return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
        return text;
      };
      const formatFormaPagamento = (value: unknown): string => {
        if (!value || typeof value !== 'object') return '-';
        const row = value as Record<string, unknown>;
        return [
          `Din ${toMoney(row.dinheiro)}`,
          `PIX ${toMoney(row.pix)}`,
          `Deb ${toMoney(row.debito)}`,
          `Cred ${toMoney(row.credito)}`,
        ].join(' | ');
      };

      const cardsAll = [
        { key: 'totalVendido', label: 'Total vendido', value: toMoney(kpis.totalVendido), aliases: ['totalVendido', 'Total Vendido', 'Total vendido'] },
        { key: 'totalCancelado', label: 'Total cancelado', value: toMoney(kpis.totalCancelado), aliases: ['totalCancelado', 'Total Cancelado', 'Total cancelado'] },
        { key: 'totalLiquido', label: 'Total líquido', value: toMoney(kpis.totalLiquido), aliases: ['totalLiquido', 'Total Liquido', 'Total líquido'] },
        { key: 'quantidadeVendas', label: 'Qtd. vendas', value: String(Number(kpis.quantidadeVendas || 0)), aliases: ['quantidadeVendas', 'Quantidade Vendas', 'Qtd. vendas'] },
        { key: 'quantidadeIngressos', label: 'Qtd. ingressos', value: String(Number(kpis.quantidadeIngressos || 0)), aliases: ['quantidadeIngressos', 'Quantidade Ingressos', 'Qtd. ingressos'] },
        { key: 'ticketMedio', label: 'Ticket médio', value: toMoney(kpis.ticketMedio), aliases: ['ticketMedio', 'Ticket Medio', 'Ticket médio'] },
      ];
      const cards = cardsAll.filter((card) => includeBySelection(card.aliases));
      const cardsToRender = cards.length > 0 ? cards : cardsAll;
      this.drawKpiStrip(
        doc,
        cardsToRender.map((card) => ({ label: card.label, value: card.value }))
      );

      const allColumns = [
        { key: 'periodo', label: 'Período', aliases: ['periodo', 'Periodo', 'Período'], align: 'left' as const, ratio: 0.12 },
        { key: 'totalVendido', label: 'Total Vendido', aliases: ['totalVendido', 'Total Vendido'], align: 'right' as const, ratio: 0.14 },
        { key: 'quantidadeVendas', label: 'Quantidade Vendas', aliases: ['quantidadeVendas', 'Quantidade Vendas'], align: 'left' as const, ratio: 0.09 },
        { key: 'quantidadeIngressos', label: 'Quantidade Ingressos', aliases: ['quantidadeIngressos', 'Quantidade Ingressos'], align: 'left' as const, ratio: 0.10 },
        { key: 'ticketMedio', label: 'Ticket Medio', aliases: ['ticketMedio', 'Ticket Medio', 'Ticket Médio'], align: 'right' as const, ratio: 0.11 },
        { key: 'totalCancelado', label: 'Total Cancelado', aliases: ['totalCancelado', 'Total Cancelado', 'Cancelado'], align: 'right' as const, ratio: 0.12 },
        { key: 'quantidadeCancelamentos', label: 'Quantidade Cancelamentos', aliases: ['quantidadeCancelamentos', 'Quantidade Cancelamentos'], align: 'left' as const, ratio: 0.12 },
        { key: 'porFormaPagamento', label: 'Por Forma Pagamento', aliases: ['porFormaPagamento', 'Por Forma Pagamento'], align: 'left' as const, ratio: 0.20 },
      ];
      const selectedColumns = allColumns.filter((column) => includeBySelection(column.aliases));
      const columns = selectedColumns.length > 0 ? selectedColumns : allColumns.slice(0, 6);
      const ratiosSum = columns.reduce((sum, c) => sum + c.ratio, 0) || 1;
      const colWidths = columns.map((column) => Math.floor((width * column.ratio) / ratiosSum));
      colWidths[colWidths.length - 1] += width - colWidths.reduce((sum, w) => sum + w, 0);

      const getCellValue = (row: Record<string, unknown>, key: string): string => {
        if (key === 'periodo') return formatPeriodo(row.periodo);
        if (key === 'totalVendido') return toMoney(row.totalVendido);
        if (key === 'quantidadeVendas') return String(Number(row.quantidadeVendas || 0));
        if (key === 'quantidadeIngressos') return String(Number(row.quantidadeIngressos || 0));
        if (key === 'ticketMedio') return toMoney(row.ticketMedio);
        if (key === 'totalCancelado') return toMoney(row.totalCancelado);
        if (key === 'quantidadeCancelamentos') return String(Number(row.quantidadeCancelamentos || 0));
        if (key === 'porFormaPagamento') return formatFormaPagamento(row.porFormaPagamento);
        const raw = row[key];
        if (raw === null || raw === undefined) return '-';
        return String(raw);
      };

      const drawResumoHeader = () => {
        const top = doc.y;
        doc.save();
        doc.rect(contentLeft, top, width, 20).fill(this.theme.navy);
        doc.restore();
        let x = contentLeft + 6;
        columns.forEach((column, i) => {
          doc.fontSize(8).fillColor('#f8fafc').text(column.label, x, top + 6, {
            width: colWidths[i] - 8,
            align: column.align,
          });
          x += colWidths[i];
        });
        doc.y = top + 22;
      };

      drawResumoHeader();
      serie.forEach((row, index) => {
        if (doc.y > 545) {
          doc.addPage({ margin: 38, size: 'A4', layout: 'landscape' });
          this.drawExecutiveHeader(doc, reportTitle || 'Relatório', period);
          drawResumoHeader();
        }
        const top = doc.y;
        const rowHeight = 19;
        if (index % 2 === 0) {
          doc.save();
          doc.rect(contentLeft, top, width, rowHeight).fill('#f8fafc');
          doc.restore();
        }
        let x = contentLeft + 6;
        columns.forEach((column, i) => {
          const value = getCellValue(row, column.key);
          doc.fontSize(8).fillColor(this.theme.navy).text(value, x, top + 5, {
            width: colWidths[i] - 8,
            align: column.align,
            ellipsis: true,
            lineBreak: false,
          });
          x += colWidths[i];
        });
        doc.y = top + rowHeight;
      });
    } else {
      const rows = Array.isArray(payload) ? payload : [payload];
      const normalized: Record<string, unknown>[] = rows.map((row) =>
        row && typeof row === 'object' && !Array.isArray(row) ? (row as Record<string, unknown>) : { valor: row }
      );
      const headers = Array.from(new Set(normalized.flatMap((row) => Object.keys(row))));

      const totalRows = normalized.length;
      const totalFields = headers.length;
      const filledValues = normalized.reduce<number>((sum, row) => {
        return (
          sum +
          Object.values(row).reduce<number>((inner, value) => {
            if (value === null || value === undefined || value === '') return inner;
            return inner + 1;
          }, 0)
        );
      }, 0);
      this.drawKpiStrip(doc, [
        { label: 'Registros', value: String(totalRows) },
        { label: 'Campos', value: String(totalFields) },
        { label: 'Valores preenchidos', value: String(filledValues) },
      ]);

      if (!headers.length) {
        doc.fontSize(11).fillColor(this.theme.slate).text('Sem dados para o período selecionado.');
      } else {
        const width = doc.page.width - 76;
        const fromOptions = (options?.selectedColumns || []).map((s) => s.toLowerCase().trim());
        const activeHeadersBase = headers.slice(0, Math.min(headers.length, 7));
        const activeHeaders =
          fromOptions.length > 0
            ? activeHeadersBase.filter((h) => fromOptions.includes(h.toLowerCase()))
            : activeHeadersBase;
        const safeHeaders = activeHeaders.length > 0 ? activeHeaders : activeHeadersBase;
        const columnWidth = Math.max(55, Math.floor(width / Math.max(1, safeHeaders.length)));
        const drawHeader = () => {
          const top = doc.y;
          let x = 38;
          doc.save();
          doc.rect(38, top, width, 20).fill(this.theme.navy);
          doc.restore();
          safeHeaders.forEach((header) => {
            doc
              .fontSize(8)
              .fillColor('#f8fafc')
              .text(header, x + 4, top + 6, { width: columnWidth - 6, ellipsis: true });
            x += columnWidth;
          });
          doc.y = top + 22;
        };

        drawHeader();
        normalized.forEach((row, index) => {
          if (doc.y > 545) {
            doc.addPage({ margin: 38, size: 'A4', layout: 'landscape' });
            this.drawExecutiveHeader(doc, reportTitle || 'Relatório', period);
            drawHeader();
          }
          const rowTop = doc.y;
          if (index % 2 === 0) {
            doc.save();
            doc.rect(38, rowTop, width, 18).fill('#f8fafc');
            doc.restore();
          }
          let x = 38;
          safeHeaders.forEach((header) => {
            const raw = row[header];
            const value =
              raw === null || raw === undefined
                ? '-'
                : raw instanceof Date
                ? raw.toLocaleString('pt-BR')
                : typeof raw === 'object'
                ? JSON.stringify(raw)
                : String(raw);
            doc.fontSize(8).fillColor(this.theme.navy).text(value, x + 4, rowTop + 5, {
              width: columnWidth - 6,
              ellipsis: true,
              lineBreak: false,
            });
            x += columnWidth;
          });
          doc.y = rowTop + 18;
        });
      }
    }

    this.drawExecutiveFooter(doc);
    doc.end();

    return new Promise((resolve, reject) => {
      stream.on('finish', () => resolve(filepath));
      stream.on('error', reject);
    });
  }

  // ==========================================================================
  // RELATÓRIO 1: VENDAS POR PERÍODO
  // ==========================================================================

  /**
   * Gera relatório de vendas por período
   */
  async getSalesReport(filters: ReportFilters): Promise<SalesReportData[]> {
    const { startDate, endDate } = filters;

    console.log(`[ReportsAdvanced] Gerando relatório de vendas: ${startDate} a ${endDate}`);

    // Query otimizada para vendas diárias com JOIN em Transaction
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
   * Exporta relatório de vendas para CSV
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
        { id: 'averageTicket', title: 'Ticket Médio (R$)' },
        { id: 'paymentMethods.cash', title: 'Dinheiro (qtd)' },
        { id: 'paymentMethods.credit', title: 'Crédito (qtd)' },
        { id: 'paymentMethods.debit', title: 'Débito (qtd)' },
        { id: 'paymentMethods.pix', title: 'PIX (qtd)' },
      ],
    });

    await csvWriter.writeRecords(data);

    console.log(`[ReportsAdvanced] CSV gerado: ${filepath}`);
    return filepath;
  }

  /**
   * Exporta relatório de vendas para PDF
   */
  async exportSalesReportPDF(filters: ReportFilters): Promise<string> {
    const data = await this.getSalesReport(filters);

    const filename = `vendas_${filters.startDate.toISOString().split('T')[0]}_${filters.endDate.toISOString().split('T')[0]}.pdf`;
    const filepath = path.join(this.reportsDir, filename);

    const doc = new PDFDocument({ margin: 50, size: 'A4', layout: 'landscape' });
    const stream = fs.createWriteStream(filepath);
    doc.pipe(stream);

    this.drawBrandLogo(doc);

    // Cabeçalho
    doc
      .fontSize(20)
      .text('Relatório de Vendas', { align: 'center' })
      .moveDown();

    doc
      .fontSize(12)
      .text(`Período: ${filters.startDate.toLocaleDateString('pt-BR')} a ${filters.endDate.toLocaleDateString('pt-BR')}`, { align: 'center' })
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
      .text(`Ticket Médio: R$ ${averageTicket.toFixed(2)}`)
      .moveDown(2);

    // Tabela de vendas por dia
    doc
      .fontSize(14)
      .text('Vendas por Dia', { underline: true })
      .moveDown(0.5);

    doc.fontSize(9);

    // Cabeçalho da tabela
    const tableTop = doc.y;
    const colWidths = [80, 80, 100, 100, 80, 80];
    const headers = ['Data', 'Vendas', 'Valor (R$)', 'Ticket (R$)', 'Dinheiro', 'Cartão'];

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

    // Rodapé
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
  // RELATÓRIO 2: CURVA DE VISITANTES POR HORA
  // ==========================================================================

  /**
   * Gera curva de visitantes por hora (para ajustar escala de funcionários)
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

    const filename = `curva_visitantes_${date.toISOString().split('T')[0]}.pdf`;
    const filepath = path.join(this.reportsDir, filename);

    const doc = new PDFDocument({ margin: 50, size: 'A4', layout: 'landscape' });
    const stream = fs.createWriteStream(filepath);
    doc.pipe(stream);

    this.drawBrandLogo(doc);

    // Cabeçalho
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
      .text(`Horário de Pico: ${peakHour?.hour}h (${peakHour?.visitors} visitantes)`)
      .moveDown(2);

    // Tabela
    doc
      .fontSize(14)
      .text('Distribuição por Hora', { underline: true })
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

    // Recomendações
    doc
      .moveDown(2)
      .fontSize(12)
      .text('Recomendações de Escala', { underline: true })
      .moveDown(0.5);

    doc
      .fontSize(10)
      .text('• Aumente a equipe durante horários de pico (10h-14h)')
      .text('• Reduza equipe em horários de baixa demanda (antes de 10h)')
      .text('• Considere promoções em horários menos movimentados');

    // Rodapé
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
  // RELATÓRIO 3: RESUMO TRIBUTÁRIO (PARA CONTADOR)
  // ==========================================================================

  /**
   * Gera relatório de vendas por operador.
   */
  async getOperatorsSalesReport(filters: ReportFilters): Promise<OperatorsSalesData[]> {
    const { startDate, endDate } = filters;

    const rows = await prisma.$queryRaw<any[]>`
      SELECT
        u.name AS nome,
        u.email AS email,
        u.role::text AS role,
        COUNT(DISTINCT o.id)::int AS quantidade_vendas,
        COALESCE(SUM(o.total), 0)::float AS total_vendido,
        COALESCE(SUM(oi.quantity), 0)::int AS quantidade_ingressos
      FROM "Order" o
      INNER JOIN "User" u ON u.id = o."userId"
      LEFT JOIN "OrderItem" oi ON oi."orderId" = o.id
      WHERE o.status = 'PAID'
        AND o."createdAt" >= ${startDate}
        AND o."createdAt" <= ${endDate}
      GROUP BY u.id, u.name, u.email, u.role
      ORDER BY total_vendido DESC
    `;

    return rows.map((row) => {
      const qtdVendas = Number(row.quantidade_vendas || 0);
      const totalVendido = Number(row.total_vendido || 0);
      return {
        nome: String(row.nome || ''),
        email: String(row.email || ''),
        role: String(row.role || ''),
        quantidadeVendas: qtdVendas,
        totalVendido,
        quantidadeIngressos: Number(row.quantidade_ingressos || 0),
        ticketMedio: qtdVendas > 0 ? totalVendido / qtdVendas : 0,
      };
    });
  }

  /**
   * Exporta relatório de vendas por operador para PDF.
   */
  async exportOperatorsSalesReportPDF(filters: ReportFilters): Promise<string> {
    const data = await this.getOperatorsSalesReport(filters);

    const filename = `vendas_operadores_${filters.startDate.toISOString().split('T')[0]}_${filters.endDate.toISOString().split('T')[0]}.pdf`;
    const filepath = path.join(this.reportsDir, filename);

    const doc = new PDFDocument({ margin: 38, size: 'A4', layout: 'landscape' });
    const stream = fs.createWriteStream(filepath);
    doc.pipe(stream);
    this.drawBrandLogo(doc);

    const formatCurrency = (value: number) =>
      `R$ ${Number(value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    const pageWidth = doc.page.width;
    const contentLeft = 38;
    const contentWidth = pageWidth - 76;

    doc
      .fontSize(19)
      .fillColor('#0f172a')
      .text('Relatório Executivo de Operadores', { align: 'center' });
    doc
      .moveDown(0.2)
      .fontSize(10)
      .fillColor('#334155')
      .text(
        `Período: ${filters.startDate.toLocaleDateString('pt-BR')} a ${filters.endDate.toLocaleDateString('pt-BR')}`,
        { align: 'center' }
      );
    doc.moveDown(0.6);

    const totalVendido = data.reduce((sum, item) => sum + item.totalVendido, 0);
    const totalVendas = data.reduce((sum, item) => sum + item.quantidadeVendas, 0);
    const totalIngressos = data.reduce((sum, item) => sum + item.quantidadeIngressos, 0);

    const kpis = [
      { label: 'Operadores com venda', value: String(data.length) },
      { label: 'Vendas realizadas', value: String(totalVendas) },
      { label: 'Ingressos vendidos', value: String(totalIngressos) },
      { label: 'Faturamento total', value: formatCurrency(totalVendido) },
    ];

    const kpiGap = 10;
    const kpiWidth = (contentWidth - kpiGap * 3) / 4;
    const kpiHeight = 58;
    const kpiTop = doc.y;

    kpis.forEach((kpi, index) => {
      const x = contentLeft + index * (kpiWidth + kpiGap);
      doc.save();
      doc.roundedRect(x, kpiTop, kpiWidth, kpiHeight, 8).fill('#f8fafc');
      doc.roundedRect(x, kpiTop, kpiWidth, kpiHeight, 8).lineWidth(0.8).stroke('#cbd5e1');
      doc.restore();
      doc
        .fillColor('#475569')
        .fontSize(9)
        .text(kpi.label, x + 8, kpiTop + 8, { width: kpiWidth - 16 });
      doc
        .fillColor('#0f172a')
        .fontSize(13)
        .text(kpi.value, x + 8, kpiTop + 26, { width: kpiWidth - 16 });
    });

    doc.y = kpiTop + kpiHeight + 16;

    const top3 = [...data].sort((a, b) => b.totalVendido - a.totalVendido).slice(0, 3);
    if (top3.length > 0) {
      doc
        .fontSize(12)
        .fillColor('#0f172a')
        .text('Top 3 operadores por faturamento');
      doc.moveDown(0.3);
      top3.forEach((item, i) => {
        doc
          .fontSize(10)
          .fillColor('#1e293b')
          .text(`${i + 1}º ${item.nome} (${item.role}) - ${formatCurrency(item.totalVendido)} em ${item.quantidadeVendas} vendas`);
      });
      doc.moveDown(0.8);
    }

    const headers = ['Operador', 'Perfil', 'Vendas', 'Ingressos', 'Total', 'Ticket médio'];
    const colRatios = [0.32, 0.12, 0.10, 0.12, 0.17, 0.17];
    const colWidths = colRatios.map((ratio) => Math.floor(contentWidth * ratio));
    colWidths[colWidths.length - 1] += contentWidth - colWidths.reduce((sum, w) => sum + w, 0);
    const drawHeader = () => {
      const top = doc.y;
      doc.save();
      doc.rect(contentLeft, top, contentWidth, 20).fill('#0f172a');
      doc.restore();
      let x = contentLeft + 6;
      headers.forEach((header, i) => {
        doc
          .fontSize(9)
          .fillColor('#f8fafc')
          .text(header, x, top + 6, { width: colWidths[i] - 8, align: i >= 2 ? 'right' : 'left' });
        x += colWidths[i];
      });
      doc.y = top + 22;
    };

    drawHeader();

    data.forEach((row, index) => {
      if (doc.y > 760) {
        doc.addPage({ margin: 38, size: 'A4', layout: 'landscape' });
        this.drawBrandLogo(doc);
        drawHeader();
      }

      const rowTop = doc.y;
      const rowHeight = 22;
      if (index % 2 === 0) {
        doc.save();
        doc.rect(contentLeft, rowTop, contentWidth, rowHeight).fill('#f8fafc');
        doc.restore();
      }
      doc.save();
      doc.rect(contentLeft, rowTop, contentWidth, rowHeight).lineWidth(0.4).stroke('#dbeafe');
      doc.restore();

      const values = [
        row.nome,
        row.role,
        String(row.quantidadeVendas),
        String(row.quantidadeIngressos),
        formatCurrency(row.totalVendido),
        formatCurrency(row.ticketMedio),
      ];

      let x = contentLeft + 6;
      values.forEach((value, i) => {
        doc
          .fontSize(9)
          .fillColor('#0f172a')
          .text(value, x, rowTop + 6, {
            width: colWidths[i] - 8,
            align: i >= 2 ? 'right' : 'left',
            ellipsis: true,
            lineBreak: false,
          });
        x += colWidths[i];
      });
      doc.y = rowTop + rowHeight;
    });

    doc.end();
    return new Promise((resolve, reject) => {
      stream.on('finish', () => resolve(filepath));
      stream.on('error', reject);
    });
  }

  /**
   * Gera resumo tributário mensal para contabilidade
   */
  async getTaxSummary(year: number, month: number): Promise<TaxSummaryData> {
    console.log(`[ReportsAdvanced] Gerando resumo tributário: ${month}/${year}`);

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

    // Estimativa de impostos (ajustar conforme regime tributário real)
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
   * Exporta resumo tributário para CSV
   */
  async exportTaxSummaryCSV(year: number, month: number): Promise<string> {
    const data = await this.getTaxSummary(year, month);

    const filename = `resumo_tributario_${year}_${month.toString().padStart(2, '0')}.csv`;
    const filepath = path.join(this.reportsDir, filename);

    const records = [
      { campo: 'Mês/Ano', valor: data.month },
      { campo: 'Receita Total', valor: `R$ ${data.totalRevenue.toFixed(2)}` },
      { campo: 'Base de Cálculo', valor: `R$ ${data.taxBase.toFixed(2)}` },
      { campo: 'Imposto Estimado (8%)', valor: `R$ ${data.estimatedTax.toFixed(2)}` },
      { campo: 'Total de Transações', valor: data.totalTransactions },
      { campo: 'Ticket Médio', valor: `R$ ${data.averageTransaction.toFixed(2)}` },
      { campo: '', valor: '' },
      { campo: 'DINHEIRO - Quantidade', valor: data.paymentBreakdown.cash.count },
      { campo: 'DINHEIRO - Valor', valor: `R$ ${data.paymentBreakdown.cash.amount.toFixed(2)}` },
      { campo: 'CARTÃO - Quantidade', valor: data.paymentBreakdown.card.count },
      { campo: 'CARTÃO - Valor', valor: `R$ ${data.paymentBreakdown.card.amount.toFixed(2)}` },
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

    console.log(`[ReportsAdvanced] CSV tributário gerado: ${filepath}`);
    return filepath;
  }

  /**
   * Exporta resumo tributário para PDF
   */
  async exportTaxSummaryPDF(year: number, month: number): Promise<string> {
    console.log(`[ReportsAdvanced] Iniciando exportTaxSummaryPDF para ${month}/${year}`);
    
    const data = await this.getTaxSummary(year, month);
    console.log(`[ReportsAdvanced] Dados obtidos:`, data);

    const filename = `resumo_tributario_${year}_${month.toString().padStart(2, '0')}.pdf`;
    const filepath = path.join(this.reportsDir, filename);
    console.log(`[ReportsAdvanced] Arquivo será salvo em: ${filepath}`);

    const doc = new PDFDocument({ margin: 50, size: 'A4', layout: 'landscape' });
    const stream = fs.createWriteStream(filepath);
    doc.pipe(stream);

    this.drawBrandLogo(doc);

    // Cabeçalho
    doc
      .fontSize(20)
      .text('Resumo Tributário Mensal', { align: 'center' })
      .moveDown();

    doc
      .fontSize(12)
      .text(`Referência: ${data.month}`, { align: 'center' })
      .moveDown(2);

    // Dados Gerais
    doc
      .fontSize(14)
      .text('Dados Gerais', { underline: true })
      .moveDown(0.5);

    doc
      .fontSize(11)
      .text(`Receita Total: R$ ${(data.totalRevenue || 0).toFixed(2)}`)
      .text(`Base de Cálculo: R$ ${(data.taxBase || 0).toFixed(2)}`)
      .text(`Imposto Estimado (8%): R$ ${(data.estimatedTax || 0).toFixed(2)}`)
      .text(`Total de Transações: ${data.totalTransactions || 0}`)
      .text(`Ticket Médio: R$ ${(data.averageTransaction || 0).toFixed(2)}`)
      .moveDown(2);

    // Breakdown por Meio de Pagamento
    doc
      .fontSize(14)
      .text('Detalhamento por Meio de Pagamento', { underline: true })
      .moveDown(0.5);

    doc.fontSize(11);

    const payments = [
      { name: 'Dinheiro', data: data.paymentBreakdown.cash },
      { name: 'Cartão', data: data.paymentBreakdown.card },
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

    // Observações
    doc
      .moveDown(2)
      .fontSize(12)
      .text('Observações Importantes', { underline: true })
      .moveDown(0.5);

    doc
      .fontSize(10)
      .text('• Os valores apresentados são brutos, sem dedução de custos operacionais')
      .text('• A alíquota de 8% é uma estimativa baseada no Simples Nacional')
      .text('• Consulte seu contador para valores exatos de impostos')
      .text('• Este relatório deve ser usado apenas como referência gerencial');

    // Rodapé
    doc
      .moveDown(1)
      .fontSize(8)
      .text('Documento gerencial', { align: 'center' });

    doc.end();

    return new Promise((resolve, reject) => {
      stream.on('finish', () => {
        console.log(`[ReportsAdvanced] PDF tributário gerado: ${filepath}`);
        resolve(filepath);
      });
      stream.on('error', reject);
    });
  }
}

// Singleton
export const reportsAdvancedService = new ReportsAdvancedService();







