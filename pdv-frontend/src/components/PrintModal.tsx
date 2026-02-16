import React, { useRef, useImperativeHandle, useState, useEffect, useCallback } from 'react';
import { useReactToPrint } from 'react-to-print';
import { PrintableTicket } from './PrintableTicket';

interface GeneratedTicket {
  name: string;
  qrToken: string;
}

interface PrintModalProps {
  tickets: GeneratedTicket[];
  orderId: string;
  onAfterPrint: () => void;
}

export interface PrintModalRef {
  handlePrint: () => void;
}

export const PrintModal = React.forwardRef<PrintModalRef, PrintModalProps>(
  ({ tickets, orderId, onAfterPrint }, ref) => {
    const componentRef = useRef<HTMLDivElement>(null);
    const [readyToPrintCount, setReadyToPrintCount] = useState(0);
    const [hasPrinted, setHasPrinted] = useState(false);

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
      <div className="hidden">
        <div ref={componentRef}>
          {tickets.map((ticket, index) => (
            <div key={index} className="page-break">
              <PrintableTicket 
                ticket={ticket} 
                orderId={orderId} 
                onReady={onReady}
              />
            </div>
          ))}
        </div>
        <style type="text/css">{` @media print { .page-break { page-break-after: always; } } `}</style>
      </div>
    );
  }
);
