import { createObjectCsvStringifier } from 'csv-writer';
import type {
  RelatorioVendasPeriodo,
  RelatorioVisitantesPorHora,
  RelatorioTributario,
  RelatorioOperadorTurno,
} from './ReportsService';

export class ExportService {
  /**
   * Exportar vendas para CSV
   */
  static async exportVendasCSV(
    data: RelatorioVendasPeriodo[]
  ): Promise<string> {
    const csvStringifier = createObjectCsvStringifier({
      header: [
        { id: 'periodo', title: 'Período' },
        { id: 'totalVendido', title: 'Total Vendido (R$)' },
        { id: 'quantidadeVendas', title: 'Quantidade de Vendas' },
        { id: 'quantidadeIngressos', title: 'Quantidade de Ingressos' },
        { id: 'ticketMedio', title: 'Ticket Médio (R$)' },
        { id: 'totalCancelado', title: 'Total Cancelado (R$)' },
        { id: 'quantidadeCancelamentos', title: 'Cancelamentos' },
        { id: 'dinheiro', title: 'Dinheiro (R$)' },
        { id: 'pix', title: 'PIX (R$)' },
        { id: 'debito', title: 'Débito (R$)' },
        { id: 'credito', title: 'Crédito (R$)' },
      ],
    });

    const records = data.map((item) => ({
      periodo: item.periodo,
      totalVendido: item.totalVendido.toFixed(2),
      quantidadeVendas: item.quantidadeVendas,
      quantidadeIngressos: item.quantidadeIngressos,
      ticketMedio: item.ticketMedio.toFixed(2),
      totalCancelado: item.totalCancelado.toFixed(2),
      quantidadeCancelamentos: item.quantidadeCancelamentos,
      dinheiro: item.porFormaPagamento.dinheiro.toFixed(2),
      pix: item.porFormaPagamento.pix.toFixed(2),
      debito: item.porFormaPagamento.debito.toFixed(2),
      credito: item.porFormaPagamento.credito.toFixed(2),
    }));

    return csvStringifier.getHeaderString() + csvStringifier.stringifyRecords(records);
  }

  /**
   * Exportar visitantes por hora para CSV
   */
  static async exportVisitantesPorHoraCSV(
    data: RelatorioVisitantesPorHora[]
  ): Promise<string> {
    const csvStringifier = createObjectCsvStringifier({
      header: [
        { id: 'hora', title: 'Hora' },
        { id: 'quantidade', title: 'Quantidade de Visitantes' },
        { id: 'percentual', title: 'Percentual (%)' },
      ],
    });

    const records = data.map((item) => ({
      hora: `${String(item.hora).padStart(2, '0')}:00`,
      quantidade: item.quantidade,
      percentual: item.percentual.toFixed(2),
    }));

    return csvStringifier.getHeaderString() + csvStringifier.stringifyRecords(records);
  }

  /**
   * Exportar relatório tributário para CSV
   */
  static async exportTributarioCSV(
    data: RelatorioTributario
  ): Promise<string> {
    const csvStringifier = createObjectCsvStringifier({
      header: [
        { id: 'campo', title: 'Campo' },
        { id: 'valor', title: 'Valor' },
      ],
    });

    const records = [
      { campo: 'Período', valor: data.periodo },
      { campo: 'Total Bruto (R$)', valor: data.totalBruto.toFixed(2) },
      { campo: 'Total Cancelamentos (R$)', valor: data.totalCancelamentos.toFixed(2) },
      { campo: 'Total Líquido (R$)', valor: data.totalLiquido.toFixed(2) },
      { campo: 'NF Emitidas', valor: data.quantidadeNFEmitidas.toString() },
      { campo: 'NF Canceladas', valor: data.quantidadeNFCanceladas.toString() },
      { campo: 'Cortesias', valor: data.quantidadeCortesias.toString() },
      { campo: 'Valor Cortesias (R$)', valor: data.valorCortesias.toFixed(2) },
      { campo: 'Base Cálculo ICMS (R$)', valor: data.baseCalculoICMS.toFixed(2) },
      { campo: '', valor: '' },
      { campo: 'POR TIPO DE INGRESSO', valor: '' },
    ];

    data.porTipoIngresso.forEach((item) => {
      records.push({
        campo: `${item.tipo} - Quantidade`,
        valor: item.quantidade.toString(),
      });
      records.push({
        campo: `${item.tipo} - Valor (R$)`,
        valor: item.valor.toFixed(2),
      });
    });

    return csvStringifier.getHeaderString() + csvStringifier.stringifyRecords(records);
  }

  /**
   * Exportar vendas por operador para CSV
   */
  static async exportVendasPorOperadorCSV(data: any[]): Promise<string> {
    const csvStringifier = createObjectCsvStringifier({
      header: [
        { id: 'nome', title: 'Nome' },
        { id: 'email', title: 'Email' },
        { id: 'role', title: 'Perfil' },
        { id: 'quantidadeVendas', title: 'Quantidade de Vendas' },
        { id: 'totalVendido', title: 'Total Vendido (R$)' },
        { id: 'quantidadeIngressos', title: 'Quantidade de Ingressos' },
        { id: 'ticketMedio', title: 'Ticket Médio (R$)' },
      ],
    });

    const records = data.map((item) => ({
      nome: item.nome,
      email: item.email,
      role: item.role,
      quantidadeVendas: item.quantidadeVendas,
      totalVendido: item.totalVendido.toFixed(2),
      quantidadeIngressos: item.quantidadeIngressos,
      ticketMedio:
        item.quantidadeVendas > 0
          ? (item.totalVendido / item.quantidadeVendas).toFixed(2)
          : '0.00',
    }));

    return csvStringifier.getHeaderString() + csvStringifier.stringifyRecords(records);
  }

  static async exportOperadorTurnoCSV(data: RelatorioOperadorTurno[]): Promise<string> {
    const csvStringifier = createObjectCsvStringifier({
      header: [
        { id: 'data', title: 'Data' },
        { id: 'turno', title: 'Turno' },
        { id: 'operadorNome', title: 'Operador' },
        { id: 'operadorEmail', title: 'Email' },
        { id: 'role', title: 'Perfil' },
        { id: 'quantidadeVendas', title: 'Qtd Vendas' },
        { id: 'quantidadeCancelamentos', title: 'Qtd Cancelamentos' },
        { id: 'quantidadeIngressos', title: 'Qtd Ingressos' },
        { id: 'totalVendido', title: 'Total Vendido (R$)' },
        { id: 'totalCancelado', title: 'Total Cancelado (R$)' },
        { id: 'totalLiquido', title: 'Total Liquido (R$)' },
      ],
    });

    const records = data.map((row) => ({
      ...row,
      totalVendido: row.totalVendido.toFixed(2),
      totalCancelado: row.totalCancelado.toFixed(2),
      totalLiquido: row.totalLiquido.toFixed(2),
    }));

    return csvStringifier.getHeaderString() + csvStringifier.stringifyRecords(records);
  }
}
