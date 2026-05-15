import React, { useImperativeHandle, useRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PrintableTicket } from './PrintableTicket';
import type { TicketPrintTemplate } from './PrintableTicket';

interface GeneratedTicket {
  name: string;
  qrToken: string;
  maxUses?: number;
  unitPrice?: number;
  price?: number;
}

interface PrintModalProps {
  tickets: GeneratedTicket[];
  orderId: string;
  onAfterPrint: () => void;
  template?: TicketPrintTemplate;
  separateJobs?: boolean;
}

export interface PrintModalRef {
  handlePrint: () => void;
}

const PRINT_TICKET_STYLES = `
  @page { size: 80mm auto; margin: 0; }
  html, body {
    margin: 0 !important;
    padding: 0 !important;
    background: #fff !important;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  body {
    font-family: "Courier New", Courier, monospace;
    color: #000;
  }
  .page-break {
    display: block;
    break-after: page;
    page-break-after: always;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  .page-break:last-child {
    break-after: auto;
    page-break-after: auto;
  }
  .ticket-thermal {
    width: 80mm;
    background: #fff;
    color: #000;
    padding: 2.6mm;
    line-height: 1.25;
    font-weight: 800;
    box-sizing: border-box;
  }
  .ticket-content { width: 100%; }
  .ticket-thermal-header,
  .ticket-section,
  .ticket-footer { text-align: center; }
  .ticket-logo-wrap {
    display: flex;
    justify-content: center;
    margin-bottom: 1.2mm;
  }
  .ticket-logo {
    width: 30mm;
    height: auto;
    border: none;
  }
  .ticket-title {
    font-size: 20px;
    font-weight: 900;
    letter-spacing: 0.4px;
    color: #000 !important;
  }
  .ticket-subtitle,
  .ticket-note,
  .ticket-footer {
    font-size: 13px;
    color: #000 !important;
  }
  .ticket-note {
    margin: 1.4mm auto 0 auto;
    padding: 0.8mm 2.2mm;
    display: inline-block;
    border: 2px solid #000;
    font-size: 18px;
    font-weight: 900;
    line-height: 1.1;
    letter-spacing: 0.4px;
    background: #fff;
    color: #000 !important;
  }
  .ticket-divider {
    border-bottom: 2px dashed #000;
    margin: 1.8mm 0;
  }
  .ticket-product {
    margin: 0;
    font-size: 18px;
    font-weight: 900;
    text-transform: uppercase;
    color: #000 !important;
  }
  .ticket-highlight {
    margin-top: 1mm;
    font-size: 16px;
    font-weight: 900;
    color: #000 !important;
  }
  .ticket-cortesia-wrap { margin-top: 2mm; }
  .ticket-cortesia {
    display: inline-block;
    padding: 1mm 4mm;
    border: 2px solid #000;
    font-weight: 800;
    font-size: 14px;
  }
  .ticket-qr-wrap {
    display: flex;
    justify-content: center;
    margin: 1.6mm 0;
  }
  .ticket-qr-wrap svg {
    width: 46mm !important;
    height: 46mm !important;
  }
  .ticket-template-compacto { padding: 3.2mm; }
  .ticket-template-compacto .ticket-title { font-size: 16px; }
  .ticket-template-compacto .ticket-product { font-size: 14px; }
  .ticket-template-compacto .ticket-highlight { font-size: 12px; }
  .ticket-template-compacto .ticket-subtitle,
  .ticket-template-compacto .ticket-note,
  .ticket-template-compacto .ticket-footer { font-size: 11px; }
  .ticket-template-compacto .ticket-qr-wrap svg {
    width: 43mm !important;
    height: 43mm !important;
  }
  .ticket-footer p { margin: 0.5mm 0; }
  .ticket-legal {
    margin-top: 1.2mm;
    font-size: 11px;
    line-height: 1.2;
    font-weight: 700;
    color: #000 !important;
  }
  .ticket-cut-guide {
    margin-top: 3mm;
    padding-top: 2mm;
    margin-bottom: 4mm;
    border-top: 2px dashed #000;
    text-align: center;
  }
  .ticket-cut-guide span {
    display: inline-block;
    margin-top: 0.8mm;
    font-size: 12px;
    font-weight: 900 !important;
    color: #000 !important;
    letter-spacing: 1px;
  }
`;

export const PrintModal = React.forwardRef<PrintModalRef, PrintModalProps>(
  ({ tickets, orderId, onAfterPrint, template, separateJobs = true }, ref) => {
    const selectedTemplate: TicketPrintTemplate = (() => {
      if (template) return template;
      if (typeof window === 'undefined') return 'premium';
      const fromStorage = window.localStorage.getItem('ticket_print_template');
      return fromStorage === 'compacto' ? 'compacto' : 'premium';
    })();

    const iframeRef = useRef<HTMLIFrameElement | null>(null);
    const printPerfStartedAtRef = useRef<number>(0);

    const cleanupIframe = () => {
      const iframe = iframeRef.current;
      if (iframe?.parentNode) iframe.parentNode.removeChild(iframe);
      iframeRef.current = null;
    };

    const logPrintPerf = (label: string) => {
      if (!printPerfStartedAtRef.current) return;
      const elapsed = Math.round(performance.now() - printPerfStartedAtRef.current);
      console.log(`[PDV][PrintPerf][Modal] ${label}: ${elapsed}ms`);
    };

    const printTickets = (ticketBatch: GeneratedTicket[], documentTitle: string, done: () => void) => {
      cleanupIframe();
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.setAttribute('aria-hidden', 'true');
      document.body.appendChild(iframe);
      iframeRef.current = iframe;
      logPrintPerf(`iframe criado (${ticketBatch.length} ingresso(s))`);

      const markup = ticketBatch
        .map((ticket, index) =>
          `<div class="page-break">${renderToStaticMarkup(
            <PrintableTicket
              key={`${ticket.qrToken}-${index}`}
              ticket={ticket}
              orderId={orderId}
              template={selectedTemplate}
            />
          )}</div>`
        )
        .join('');

      const doc = iframe.contentWindow?.document;
      if (!doc || !iframe.contentWindow) {
        cleanupIframe();
        done();
        return;
      }

      doc.open();
      doc.write(`
        <html>
          <head>
            <title>${documentTitle}</title>
            <style>${PRINT_TICKET_STYLES}</style>
          </head>
          <body>${markup}</body>
        </html>
      `);
      doc.close();
      logPrintPerf('html de impressao escrito');

      const finalize = () => {
        window.setTimeout(() => {
          cleanupIframe();
          done();
        }, 80);
      };

      const triggerBrowserPrint = () => {
        logPrintPerf('chamando window.print()');
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } finally {
          const iframeWindow = iframe.contentWindow;
          if (iframeWindow) {
            iframeWindow.onafterprint = () => {
              logPrintPerf('onafterprint disparado');
              finalize();
            };
          }
          window.setTimeout(() => {
            logPrintPerf('fallback pos-print');
            finalize();
          }, 300);
        }
      };

      const schedulePrint = () => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            triggerBrowserPrint();
          });
        });
      };

      if (iframe.contentWindow) {
        iframe.onload = () => {
          logPrintPerf('iframe onload');
          schedulePrint();
        };
      } else {
        schedulePrint();
      }
    };

    useImperativeHandle(ref, () => ({
      handlePrint: () => {
        if (!tickets.length) return;
        printPerfStartedAtRef.current = performance.now();
        console.log('[PDV][PrintPerf][Modal] handlePrint acionado');

        if (separateJobs) {
          const queue = [...tickets];
          const runNext = (index: number) => {
            const ticket = queue[index];
            if (!ticket) {
              logPrintPerf('fila de impressao concluida');
              onAfterPrint();
              return;
            }
            logPrintPerf(`iniciando job ${index + 1}/${queue.length}`);
            printTickets(
              [ticket],
              `AquaTicket-${orderId.slice(0, 8)}-${String(index + 1).padStart(2, '0')}`,
              () => runNext(index + 1)
            );
          };
          runNext(0);
          return;
        }

        printTickets(tickets, `AquaTicket-${orderId.slice(0, 8)}`, () => {
          logPrintPerf('lote unico concluido');
          onAfterPrint();
        });
      },
    }), [tickets, orderId, onAfterPrint, selectedTemplate, separateJobs]);

    return null;
  }
);
