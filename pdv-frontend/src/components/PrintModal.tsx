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
  separateJobs?: boolean;
}

export interface PrintModalRef {
  handlePrint: () => void;
}

export const PrintModal = React.forwardRef<PrintModalRef, PrintModalProps>(
  ({ tickets, orderId, onAfterPrint, template, separateJobs = true }, ref) => {
    const componentRef = useRef<HTMLDivElement>(null);
    const hasPrintedRef = useRef(false);
    const [readyToPrintCount, setReadyToPrintCount] = useState(0);
    const [renderCycle, setRenderCycle] = useState(0);
    const [currentTicketIndex, setCurrentTicketIndex] = useState(0);
    const selectedTemplate: TicketPrintTemplate = (() => {
      if (template) return template;
      if (typeof window === 'undefined') return 'premium';
      const fromStorage = window.localStorage.getItem('ticket_print_template');
      return fromStorage === 'compacto' ? 'compacto' : 'premium';
    })();

    const ticketsToPrint = separateJobs
      ? (tickets[currentTicketIndex] ? [tickets[currentTicketIndex]] : [])
      : tickets;

    const triggerPrint = useReactToPrint({
      contentRef: componentRef,
      documentTitle: separateJobs
        ? `AquaTicket-${orderId.slice(0, 8)}-${String(currentTicketIndex + 1).padStart(2, '0')}`
        : `AquaTicket-${orderId.slice(0, 8)}`,
      onAfterPrint: () => {
        if (separateJobs && currentTicketIndex < tickets.length - 1) {
          hasPrintedRef.current = false;
          window.setTimeout(() => {
            setReadyToPrintCount(0);
            setRenderCycle((value) => value + 1);
            setCurrentTicketIndex((value) => value + 1);
          }, 220);
          return;
        }

        setCurrentTicketIndex(0);
        onAfterPrint();
      },
    });

    const onReady = useCallback(() => {
      setReadyToPrintCount(count => count + 1);
    }, []);

    useEffect(() => {
      if (readyToPrintCount > 0 && readyToPrintCount === ticketsToPrint.length && !hasPrintedRef.current) {
        hasPrintedRef.current = true;
        triggerPrint();
      }
    }, [readyToPrintCount, ticketsToPrint.length, triggerPrint]);

    useImperativeHandle(ref, () => ({
      handlePrint: () => {
        if (!tickets.length) return;
        setCurrentTicketIndex(0);
        setReadyToPrintCount(0);
        hasPrintedRef.current = false;
        setRenderCycle((value) => value + 1);
      },
    }), [tickets.length]);

    return (
      <div className="print-ticket-root" aria-hidden="true">
        <div ref={componentRef}>
          {ticketsToPrint.map((ticket, index) => (
            <div key={`${index}-${renderCycle}`} className="page-break">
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
