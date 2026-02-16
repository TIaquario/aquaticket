import { useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';

interface GeneratedTicket {
  name: string;
  qrToken: string;
}

interface PrintableTicketProps {
  ticket: GeneratedTicket;
  orderId: string;
  onReady?: () => void;
}

export const PrintableTicket = ({ ticket, orderId, onReady }: PrintableTicketProps) => {
  const isCombo = ticket.name.includes('Combo Família');
  const isCortesia = ticket.name.includes('CORTESIA');
  const usesText = isCombo ? 'Valido para 4 entradas' : 'Valido para uma entrada';

  useEffect(() => {
    // Simular delay para garantir renderização do QR Code
    const timer = setTimeout(() => {
      if (onReady) {
        onReady();
      }
    }, 100);
    return () => clearTimeout(timer);
  }, [onReady]);

  return (
    <div className="ticket-thermal" style={{ width: '80mm', fontFamily: 'monospace' }}>
      <div className="ticket-content">
        <header className="ticket-thermal-header">
          <div className="text-center font-bold text-sm mb-1">
            🐠 AQUARIO DE UBATUBA
          </div>
          <div className="text-center text-xs mb-2">
            Rua Guarani, 859 - Itagua
          </div>
          <div className="ticket-divider"></div>
        </header>

        <section className="text-center my-3">
          <h3 className="text-base font-bold uppercase mb-1">{ticket.name}</h3>
          <p className="text-xs font-semibold">{usesText}</p>
          {isCombo && (
            <p className="text-xs mt-1">
              Leia o QR Code 4 vezes na catraca
            </p>
          )}
          {isCortesia && (
            <div className="my-2">
              <span className="inline-block border-2 border-black px-4 py-1 font-bold text-sm">
                CORTESIA
              </span>
            </div>
          )}
        </section>

        <div className="ticket-divider"></div>

        <section className="flex justify-center my-4">
          <QRCodeSVG 
            value={ticket.qrToken}
            size={180}
            level="H"
            includeMargin={false}
          />
        </section>

        <div className="ticket-divider"></div>

        <footer className="text-xs text-center">
          <p className="font-semibold mb-1">Pedido: {orderId.slice(0, 12)}...</p>
          <p className="text-xs my-2">
            Apresente este QR Code na catraca
          </p>
          
          <div className="ticket-divider my-2"></div>
          
          <p className="font-bold text-sm my-1">Obrigado pela visita!</p>
          
          <div className="my-2 text-[10px]">
            <p>AQUARIO DE UBATUBA</p>
            <p>CNPJ: 00.000.000/0001-00</p>
            <p className="mt-1">Servico de entretenimento e lazer</p>
            <p>Documento auxiliar - Nao e documento fiscal</p>
          </div>
        </footer>
      </div>
    </div>
  );
};
