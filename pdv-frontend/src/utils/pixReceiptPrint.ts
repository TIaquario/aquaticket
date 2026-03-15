import { getBrandPrintProfile } from '../constants/brandPrint';

export interface PixReceiptPayload {
  orderId: string;
  transactionId: string;
  paymentTransactionId?: string | null;
  providerTransactionId?: string | null;
  authorizationCode?: string | null;
  amount: number;
  status: string;
  createdAt: string;
  receipt?: string;
}

const esc = (value: string): string =>
  String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const toAbsoluteLogo = (logoUrl: string): string => {
  const clean = String(logoUrl || '').trim();
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  const path = clean.startsWith('/') ? clean : `/${clean}`;
  return `${window.location.origin}${path}`;
};

export function printPixReceipt(payload: PixReceiptPayload): void {
  const brand = getBrandPrintProfile();
  const created = new Date(payload.createdAt);
  const createdLabel = Number.isNaN(created.getTime())
    ? payload.createdAt
    : created.toLocaleString('pt-BR');
  const amount = Number(payload.amount || 0).toFixed(2);
  const logoSrc = toAbsoluteLogo(brand.logoUrl);

  const baseStructured = [
    `Pedido: ${payload.orderId || '-'}`,
    `Data/Hora: ${createdLabel}`,
    `Valor: R$ ${amount}`,
    `Status: ${payload.status || '-'}`,
    `Tx interna: ${payload.transactionId || '-'}`,
    `Tx pagamento: ${payload.paymentTransactionId || '-'}`,
    `Tx provedor: ${payload.providerTransactionId || '-'}`,
    `Autorizacao: ${payload.authorizationCode || '-'}`,
  ].join('\n');
  const receiptText = String(payload.receipt || '').trim() || baseStructured;

  const renderCopy = (copyLabel: string) => `
    <section class="copy">
      <div class="receipt-logo-wrap">
        ${logoSrc ? `<img class="receipt-logo" src="${esc(logoSrc)}" alt="Logo"/>` : ''}
      </div>
      <div class="receipt-title">${esc(brand.displayName).toUpperCase()} - COMPROVANTE PIX</div>
      <div class="receipt-sub">${esc(brand.addressLine)}</div>
      <div class="receipt-sub">${esc(brand.cityLine)}</div>
      <div class="receipt-sub">CNPJ: ${esc(brand.cnpj)}</div>
      <div class="receipt-sep"></div>
      <div class="receipt-title-sm">${esc(copyLabel)}</div>
      <pre class="raw">${esc(receiptText)}</pre>
      <div class="receipt-sep"></div>
      <div class="receipt-center">${esc(brand.footer || 'Documento auxiliar - Nao e documento fiscal')}</div>
    </section>
  `;

  const html = `
    <html>
      <head>
        <title>Comprovante PIX</title>
        <style>
          @page { size: 80mm auto; margin: 0; }
          body {
            margin: 0;
            padding: 2mm;
            width: 80mm;
            max-width: 80mm;
            background: #fff;
            color: #000;
            font-family: "Courier New", monospace;
            font-size: 15px;
            line-height: 1.3;
            font-weight: 700;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .wrap { width: 100%; box-sizing: border-box; }
          .copy { page-break-after: always; }
          .copy:last-child { page-break-after: auto; }
          .receipt-logo-wrap { display: flex; justify-content: center; margin-bottom: 4px; }
          .receipt-logo { width: 34mm; height: auto; border: none; }
          .receipt-title {
            color: #000;
            font-weight: 900;
            text-align: center;
            font-size: 17px;
            margin-bottom: 4px;
          }
          .receipt-title-sm { color: #000; font-weight: 900; font-size: 15px; margin-bottom: 3px; }
          .receipt-sub { color: #000; font-size: 14px; font-weight: 700; text-align: center; }
          .receipt-sep { border-top: 2px dashed #000; margin: 4px 0; }
          .receipt-row {
            display: flex;
            justify-content: space-between;
            gap: 8px;
            margin: 2px 0;
            color: #000;
            font-weight: 700;
            font-size: 14px;
          }
          .receipt-row.total { font-weight: 900; font-size: 16px; }
          .receipt-center { text-align: center; color: #000; font-weight: 900; }
          .receipt-line { margin: 2px 0; word-break: break-word; color: #000; font-weight: 700; }
          .raw {
            white-space: pre-wrap;
            font-family: "Courier New", monospace;
            font-size: 13px;
            margin: 0;
          }
        </style>
      </head>
      <body>
        <div class="wrap">
          ${renderCopy('VIA ESTABELECIMENTO')}
          ${renderCopy('VIA CLIENTE')}
        </div>
      </body>
    </html>
  `;

  const win = window.open('', '_blank', 'width=390,height=700');
  if (!win) {
    alert('Permita pop-up para imprimir o comprovante PIX.');
    return;
  }

  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 180);
}
