import React, { useRef, useImperativeHandle, useState, useEffect, useCallback } from 'react';
import { useReactToPrint } from 'react-to-print';
import { PrintableTicket } from './PrintableTicket';
import type { TicketPrintTemplate } from './PrintableTicket';

interface GeneratedTicket {
  name: string;
  qrToken: string;
  maxUses?: number;
}

interface PrintModalProps {
  tickets: GeneratedTicket[];
  orderId: string;
  onAfterPrint: () => void;
  template?: TicketPrintTemplate;
}

export interface PrintModalRef {
  handlePrint: () => void;
}

export const PrintModal = React.forwardRef<PrintModalRef, PrintModalProps>(
  ({ tickets, orderId, onAfterPrint, template }, ref) => {
    const componentRef = useRef<HTMLDivElement>(null);
    const [readyToPrintCount, setReadyToPrintCount] = useState(0);
    const [hasPrinted, setHasPrinted] = useState(false);
    const selectedTemplate: TicketPrintTemplate = (() => {
      if (template) return template;
      if (typeof window === 'undefined') return 'premium';
      const fromStorage = window.localStorage.getItem('ticket_print_template');
      return fromStorage === 'compacto' ? 'compacto' : 'premium';
    })();

    const handlePrint = useReactToPrint({
      contentRef: componentRef,
      documentTitle: `AquaTicket-${orderId.slice(0, 8)}`,
      onAfterPrint: onAfterPrint,
    });

    const onReady = useCallback(() => {
      setReadyToPrintCount(count => count + 1);
    }, []);

    useEffect(() => {
      if (readyToPrintCount > 0 && readyToPrintCount === tickets.length && !hasPrinted) {
        setHasPrinted(true);
        handlePrint();
      }
    }, [readyToPrintCount, tickets.length, hasPrinted, handlePrint]);

    useImperativeHandle(ref, () => ({
      handlePrint: () => {
        setReadyToPrintCount(0);
        setHasPrinted(false);
      },
    }));

    return (
      <div className="print-ticket-root" aria-hidden="true">
        <div ref={componentRef}>
          {tickets.map((ticket, index) => (
            <div key={index} className="page-break">
              <PrintableTicket 
                ticket={ticket} 
                orderId={orderId} 
                onReady={onReady}
                template={selectedTemplate}
              />
            </div>
          ))}
        </div>
        <style type="text/css">{`
          @media print {
            .page-break {
              display: block;
              break-inside: avoid;
              page-break-inside: avoid;
              break-after: page;
              page-break-after: always;
            }
            .page-break:last-child {
              break-after: auto;
              page-break-after: auto;
            }
          }
        `}</style>
      </div>
    );
  }
);
