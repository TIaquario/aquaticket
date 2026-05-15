import { getBrandPrintProfile } from '../constants/brandPrint';

type PrintMode = 'IFRAME' | 'POPUP';

export interface ThermalReceiptPrintOptions {
  title: string;
  text: string;
  copyLabel?: string;
  copies?: number;
  separateCopies?: boolean;
  mode?: PrintMode;
  fontSize?: number;
  lineHeight?: number;
  labelFontSize?: number;
  includeBrandHeader?: boolean;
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

const buildHtml = (options: Required<Omit<ThermalReceiptPrintOptions, 'title' | 'text'>> & { title: string; text: string }): string => {
  const brand = getBrandPrintProfile();
  const logoSrc = toAbsoluteLogo(brand.logoUrl);

  const renderCopy = (copyLabel: string) => `
    <section class="copy">
      ${
        options.includeBrandHeader
          ? `
      <div class="receipt-logo-wrap">${logoSrc ? `<img class="receipt-logo" src="${esc(logoSrc)}" alt="Logo"/>` : ''}</div>
      <div class="receipt-title">${esc(brand.displayName).toUpperCase()} - ${esc(options.title).toUpperCase()}</div>
      <div class="receipt-sub">${esc(brand.addressLine)}</div>
      <div class="receipt-sub">${esc(brand.cityLine)}</div>
      <div class="receipt-sub">CNPJ: ${esc(brand.cnpj)}</div>
      <div class="receipt-sep"></div>
      `
          : `<div class="receipt-title">${esc(options.title).toUpperCase()}</div><div class="receipt-sep"></div>`
      }
      <div class="receipt-title-sm">${esc(copyLabel)}</div>
      <pre class="raw">${esc(options.text)}</pre>
      <div class="receipt-sep"></div>
      <div class="receipt-center">${esc(brand.footer || 'Documento auxiliar - Nao e documento fiscal')}</div>
    </section>
  `;

  const copyBlocks = Array.from({ length: options.copies }, (_, index) => {
    const copyLabel = options.copyLabel || (options.copies === 1 ? 'VIA CLIENTE' : index % 2 === 0 ? 'VIA ESTABELECIMENTO' : 'VIA CLIENTE');
    return renderCopy(copyLabel);
  }).join('');

  return `
    <html>
      <head>
        <title>${esc(options.title)}</title>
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
            font-size: ${options.fontSize}px;
            line-height: ${options.lineHeight};
            font-weight: 700;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .copy { page-break-after: always; }
          .copy:last-child { page-break-after: auto; }
          .receipt-logo-wrap { display: flex; justify-content: center; margin-bottom: 4px; }
          .receipt-logo { width: 34mm; height: auto; border: none; }
          .receipt-title { text-align: center; font-size: ${options.labelFontSize + 1}px; font-weight: 900; margin-bottom: 4px; }
          .receipt-title-sm { font-size: ${options.labelFontSize}px; font-weight: 900; margin-bottom: 3px; text-align: center; }
          .receipt-sub { font-size: ${Math.max(12, options.fontSize - 1)}px; font-weight: 700; text-align: center; }
          .receipt-sep { border-top: 2px dashed #000; margin: 4px 0; }
          .receipt-center { text-align: center; font-weight: 900; }
          .raw {
            white-space: pre-wrap;
            word-break: break-word;
            font-family: "Courier New", monospace;
            font-size: ${Math.max(12, options.fontSize - 1)}px;
            margin: 0;
          }
        </style>
      </head>
      <body>${copyBlocks}</body>
    </html>
  `;
};

export function printThermalReceipt(input: ThermalReceiptPrintOptions): void {
  const options = {
    copies: Math.min(5, Math.max(1, Math.floor(Number(input.copies || 1)))),
    separateCopies: !!input.separateCopies,
    mode: input.mode || 'IFRAME',
    fontSize: input.fontSize || 15,
    lineHeight: input.lineHeight || 1.3,
    labelFontSize: input.labelFontSize || 14,
    includeBrandHeader: input.includeBrandHeader !== false,
    copyLabel: input.copyLabel || '',
    title: String(input.title || 'Comprovante'),
    text: String(input.text || ''),
  };

  const html = buildHtml(options);

  if (options.separateCopies && options.copies > 1) {
    const singleCopyOptions = { ...options, copies: 1 };
    const printSingle = (copyIndex: number) => {
      const perCopyLabel =
        input.copyLabel || (copyIndex % 2 === 0 ? 'VIA ESTABELECIMENTO' : 'VIA CLIENTE');
      const singleHtml = buildHtml({
        ...singleCopyOptions,
        copyLabel: perCopyLabel,
      });

      if (options.mode === 'POPUP') {
        const win = window.open('', '_blank', 'width=390,height=700');
        if (!win) {
          alert('Permita pop-up para imprimir o comprovante.');
          return;
        }
        win.document.open();
        win.document.write(singleHtml);
        win.document.close();
        win.focus();
        setTimeout(() => {
          win.print();
          setTimeout(() => {
            try {
              win.close();
            } catch {
              // noop
            }
          }, 400);
        }, 180);
        return;
      }

      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.setAttribute('aria-hidden', 'true');
      document.body.appendChild(iframe);

      const doc = iframe.contentWindow?.document;
      if (!doc || !iframe.contentWindow) {
        document.body.removeChild(iframe);
        return;
      }

      doc.open();
      doc.write(singleHtml);
      doc.close();

      window.setTimeout(() => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } finally {
          window.setTimeout(() => {
            if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
          }, 700);
        }
      }, 60 + copyIndex * 120);
    };

    for (let i = 0; i < options.copies; i += 1) {
      printSingle(i);
    }
    return;
  }

  if (options.mode === 'POPUP') {
    const win = window.open('', '_blank', 'width=390,height=700');
    if (!win) {
      alert('Permita pop-up para imprimir o comprovante.');
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
    win.focus();
    setTimeout(() => win.print(), 180);
    return;
  }

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      window.setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 700);
    }
  }, 60);
}
