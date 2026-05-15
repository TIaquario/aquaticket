import { useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { getBrandPrintProfile } from '../constants/brandPrint';

interface GeneratedTicket {
  name: string;
  qrToken: string;
  maxUses?: number;
  unitPrice?: number;
  price?: number;
}

export type TicketPrintTemplate = 'premium' | 'compacto';

interface PrintableTicketProps {
  ticket: GeneratedTicket;
  orderId: string;
  onReady?: () => void;
  template?: TicketPrintTemplate;
}

export const PrintableTicket = ({ ticket, orderId, onReady, template = 'premium' }: PrintableTicketProps) => {
  const brand = getBrandPrintProfile();
  const normalizedName = ticket.name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase();
  const isCortesia = normalizedName.includes('CORTESIA');
  const totalEntries = Number.isFinite(ticket.maxUses as number) && Number(ticket.maxUses) > 0 ? Number(ticket.maxUses) : 1;
  const usageText = totalEntries > 1 ? `Válido para ${totalEntries} entradas` : 'Válido para 1 entrada';
  const ticketValue = Number(ticket.unitPrice ?? ticket.price ?? 0);
  const issuedAt = new Date().toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  useEffect(() => {
    let frameA = 0;
    let frameB = 0;
    frameA = requestAnimationFrame(() => {
      frameB = requestAnimationFrame(() => {
        onReady?.();
      });
    });

    return () => {
      cancelAnimationFrame(frameA);
      cancelAnimationFrame(frameB);
    };
  }, [onReady]);

  return (
    <div className={`ticket-thermal ticket-template-${template}`}>
      <div className="ticket-content">
        <header className="ticket-thermal-header">
          <div className="ticket-logo-wrap">
            <img className="ticket-logo" src={brand.logoUrl || '/branding/logo-aquaticket.png'} alt={`Logo ${brand.displayName}`} />
          </div>
          <div className="ticket-title">{(brand.displayName || 'AQUATICKET').toUpperCase()}</div>
          <div className="ticket-divider" />
        </header>

        <section className="ticket-section">
          <h3 className="ticket-product">{ticket.name}</h3>
          <p className="ticket-highlight">{usageText}</p>
          {ticketValue > 0 && <p className="ticket-note">R$ {ticketValue.toFixed(2)}</p>}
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
          <p><strong>Emissão:</strong> {issuedAt}</p>
          <p><strong>Momento especial:</strong> Um passeio em família para guardar na memória.</p>

          {template === 'premium' && (
            <>
              <div className="ticket-divider" />
              <div className="ticket-legal">
                <p>{brand.legalName}</p>
                <p>CNPJ: {brand.cnpj}</p>
              </div>
            </>
          )}
        </footer>

        <div className="ticket-cut-guide">
          <span>PICOTE AQUI</span>
        </div>
      </div>
    </div>
  );
};

