import { useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';

interface GeneratedTicket {
  name: string;
  qrToken: string;
}

export type TicketPrintTemplate = 'premium' | 'compacto';

interface PrintableTicketProps {
  ticket: GeneratedTicket;
  orderId: string;
  onReady?: () => void;
  template?: TicketPrintTemplate;
}

export const PrintableTicket = ({ ticket, orderId, onReady, template = 'premium' }: PrintableTicketProps) => {
  const normalizedName = ticket.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  const isCombo = normalizedName.includes('COMBO FAMILIA');
  const isCortesia = normalizedName.includes('CORTESIA');
  const usageText = isCombo ? 'Valido para 4 entradas' : 'Valido para 1 entrada';
  const issuedAt = new Date().toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  useEffect(() => {
    const timer = setTimeout(() => {
      onReady?.();
    }, 160);

    return () => clearTimeout(timer);
  }, [onReady]);

  return (
    <div className={`ticket-thermal ticket-template-${template}`}>
      <div className="ticket-content">
        <header className="ticket-thermal-header">
          <div className="ticket-title">AQUARIO DE UBATUBA</div>
          <div className="ticket-subtitle">Rua Guarani, 859 - Itagua</div>
          {template === 'premium' && <div className="ticket-subtitle">Ubatuba - SP</div>}
          <div className="ticket-divider" />
        </header>

        <section className="ticket-section">
          <h3 className="ticket-product">{ticket.name}</h3>
          <p className="ticket-highlight">{usageText}</p>
          {isCombo && <p className="ticket-note">Leia o mesmo QR Code 4 vezes na catraca</p>}
          {isCortesia && (
            <div className="ticket-cortesia-wrap">
              <span className="ticket-cortesia">CORTESIA</span>
            </div>
          )}
        </section>

        <div className="ticket-divider" />

        <section className="ticket-qr-wrap">
          <QRCodeSVG value={ticket.qrToken} size={template === 'compacto' ? 156 : 180} level="H" includeMargin={true} />
        </section>

        <div className="ticket-divider" />

        <footer className="ticket-footer">
          <p><strong>Pedido:</strong> {orderId.slice(0, 12)}</p>
          <p><strong>Token:</strong> {ticket.qrToken.slice(-8)}</p>
          {template === 'premium' && <p><strong>Emissao:</strong> {issuedAt}</p>}
          <p className="ticket-note">Apresente este QR Code na entrada</p>

          {template === 'premium' && (
            <>
              <div className="ticket-divider" />
              <p className="ticket-highlight">Obrigado pela visita!</p>
              <div className="ticket-legal">
                <p>AQUARIO DE UBATUBA</p>
                <p>CNPJ: 00.000.000/0001-00</p>
                <p>Servico de entretenimento e lazer</p>
                <p>Documento auxiliar - Nao e documento fiscal</p>
              </div>
            </>
          )}
        </footer>
      </div>
    </div>
  );
};
