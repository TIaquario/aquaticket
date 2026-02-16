import nodemailer from 'nodemailer';
import QRCode from 'qrcode';

interface EmailTicket {
  qrCode: string;
  ticketType: string;
  ticketId: string;
}

interface SendTicketEmailParams {
  to: string;
  customerName: string;
  orderId: string;
  tickets: EmailTicket[];
  total: number;
  paymentMethod: string;
}

export class EmailService {
  private transporter: nodemailer.Transporter | null = null;

  constructor() {
    const emailUser = process.env.EMAIL_USER;
    const emailPass = process.env.EMAIL_PASS;

    if (!emailUser || !emailPass) {
      console.warn('[Email] Credenciais não configuradas. Emails não serão enviados.');
      return;
    }

    try {
      this.transporter = nodemailer.createTransport({
        service: 'gmail', // ou 'smtp.gmail.com'
        auth: {
          user: emailUser,
          pass: emailPass,
        },
      });

      console.log('[Email] ✅ Transporter configurado');
    } catch (error) {
      console.error('[Email] Erro ao configurar transporter:', error);
    }
  }

  async sendTicketEmail(params: SendTicketEmailParams): Promise<boolean> {
    if (!this.transporter) {
      console.log('[Email] MOCK - Email não enviado (credenciais não configuradas)');
      console.log('[Email] Destinatário:', params.to);
      console.log('[Email] Pedido:', params.orderId);
      console.log('[Email] Tickets:', params.tickets.length);
      return true;
    }

    try {
      // Gerar QR Codes como imagens base64
      const qrCodeImages = await Promise.all(
        params.tickets.map(async (ticket) => {
          const qrCodeDataUrl = await QRCode.toDataURL(ticket.qrCode, {
            width: 300,
            margin: 2,
          });
          return {
            ...ticket,
            qrCodeImage: qrCodeDataUrl,
          };
        })
      );

      // Template HTML do email
      const html = this.generateEmailTemplate({
        ...params,
        ticketsWithImages: qrCodeImages,
      });

      await this.transporter.sendMail({
        from: `"Aquário de Ubatuba" <${process.env.EMAIL_USER}>`,
        to: params.to,
        subject: `🎫 Seus Ingressos - Aquário de Ubatuba - Pedido #${params.orderId.substring(0, 8)}`,
        html,
      });

      console.log(`[Email] ✅ Email enviado para ${params.to} - Pedido: ${params.orderId}`);
      return true;
    } catch (error) {
      console.error('[Email] Erro ao enviar email:', error);
      return false;
    }
  }

  private generateEmailTemplate(params: SendTicketEmailParams & { ticketsWithImages: any[] }): string {
    const ticketsHtml = params.ticketsWithImages
      .map(
        (ticket, index) => `
      <div style="border: 2px solid #3b82f6; border-radius: 12px; padding: 20px; margin: 20px 0; background: white;">
        <h3 style="color: #1e40af; margin-top: 0;">🎟️ Ingresso ${index + 1}</h3>
        <p style="font-size: 16px; margin: 10px 0;">
          <strong>Tipo:</strong> ${ticket.ticketType}
        </p>
        <p style="font-size: 14px; color: #6b7280; margin: 10px 0;">
          ID: ${ticket.ticketId}
        </p>
        <div style="text-align: center; margin: 20px 0;">
          <img src="${ticket.qrCodeImage}" alt="QR Code" style="max-width: 250px; border: 1px solid #e5e7eb; border-radius: 8px; padding: 10px;"/>
        </div>
        <p style="font-size: 12px; color: #6b7280; text-align: center;">
          Código: ${ticket.qrCode}
        </p>
      </div>
    `
      )
      .join('');

    return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Seus Ingressos - Aquário de Ubatuba</title>
</head>
<body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background-color: #f3f4f6;">
  
  <!-- Header -->
  <div style="background: linear-gradient(135deg, #3b82f6 0%, #1e40af 100%); color: white; padding: 30px; text-align: center; border-radius: 12px 12px 0 0;">
    <h1 style="margin: 0; font-size: 28px;">🐠 Aquário de Ubatuba</h1>
    <p style="margin: 10px 0 0 0; font-size: 16px; opacity: 0.9;">Seus ingressos estão prontos!</p>
  </div>

  <!-- Content -->
  <div style="background: #e0f2fe; padding: 30px; border-radius: 0 0 12px 12px;">
    
    <!-- Greeting -->
    <p style="font-size: 18px; margin-top: 0;">
      Olá, <strong>${params.customerName}</strong>! 👋
    </p>
    
    <p style="font-size: 16px; color: #1e40af;">
      Seu pedido foi confirmado com sucesso! Abaixo estão seus ingressos:
    </p>

    <!-- Order Info -->
    <div style="background: white; border-left: 4px solid #3b82f6; padding: 15px; margin: 20px 0; border-radius: 8px;">
      <p style="margin: 5px 0;"><strong>Pedido:</strong> #${params.orderId.substring(0, 8).toUpperCase()}</p>
      <p style="margin: 5px 0;"><strong>Total:</strong> R$ ${params.total.toFixed(2)}</p>
      <p style="margin: 5px 0;"><strong>Pagamento:</strong> ${params.paymentMethod}</p>
      <p style="margin: 5px 0;"><strong>Quantidade:</strong> ${params.tickets.length} ingresso(s)</p>
    </div>

    <!-- Tickets -->
    ${ticketsHtml}

    <!-- Instructions -->
    <div style="background: #fef3c7; border-left: 4px solid #f59e0b; padding: 15px; margin: 30px 0; border-radius: 8px;">
      <h3 style="color: #b45309; margin-top: 0;">📱 Como usar seus ingressos:</h3>
      <ol style="color: #92400e; margin: 10px 0; padding-left: 20px;">
        <li>Salve este email ou tire um print dos QR Codes</li>
        <li>Na entrada do aquário, apresente o QR Code no leitor</li>
        <li>Cada QR Code é válido para 1 entrada</li>
        <li>Traga um documento com foto para conferência</li>
      </ol>
    </div>

    <!-- Info Box -->
    <div style="background: white; padding: 20px; border-radius: 8px; margin: 20px 0;">
      <h3 style="color: #1e40af; margin-top: 0;">ℹ️ Informações Importantes:</h3>
      <ul style="color: #4b5563; margin: 10px 0; padding-left: 20px;">
        <li><strong>Horário:</strong> Terça a domingo, 10h às 18h</li>
        <li><strong>Endereço:</strong> Rua Guarani, 859 - Itaguá, Ubatuba/SP</li>
        <li><strong>Telefone:</strong> (12) 3832-1382</li>
        <li><strong>Cancelamento:</strong> Até 48h antes da visita</li>
      </ul>
    </div>

    <!-- CTA -->
    <div style="text-align: center; margin: 30px 0;">
      <a href="http://localhost:5174" style="background: #3b82f6; color: white; padding: 15px 40px; text-decoration: none; border-radius: 8px; font-weight: bold; display: inline-block; font-size: 16px;">
        Ver Meus Ingressos
      </a>
    </div>

  </div>

  <!-- Footer -->
  <div style="text-align: center; padding: 20px; color: #6b7280; font-size: 14px;">
    <p style="margin: 5px 0;">Dúvidas? Entre em contato: <a href="mailto:contato@aquariodeubatuba.com.br" style="color: #3b82f6;">contato@aquariodeubatuba.com.br</a></p>
    <p style="margin: 5px 0;">© 2026 Aquário de Ubatuba - Todos os direitos reservados</p>
  </div>

</body>
</html>
    `;
  }

  /**
   * Envia email de cancelamento
   */
  async sendCancellationEmail(to: string, customerName: string, orderId: string, refundAmount: number): Promise<boolean> {
    if (!this.transporter) {
      console.log('[Email] MOCK - Email de cancelamento não enviado');
      return true;
    }

    try {
      const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Cancelamento Confirmado</title>
</head>
<body style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
  <div style="background: #fee2e2; border-left: 4px solid #dc2626; padding: 20px; border-radius: 8px;">
    <h2 style="color: #991b1b; margin-top: 0;">❌ Pedido Cancelado</h2>
    <p>Olá, <strong>${customerName}</strong>,</p>
    <p>Seu pedido <strong>#${orderId.substring(0, 8).toUpperCase()}</strong> foi cancelado com sucesso.</p>
    <p><strong>Valor a ser estornado:</strong> R$ ${refundAmount.toFixed(2)}</p>
    <p style="color: #6b7280; font-size: 14px;">O estorno será processado em até 5 dias úteis.</p>
  </div>
</body>
</html>
      `;

      await this.transporter.sendMail({
        from: `"Aquário de Ubatuba" <${process.env.EMAIL_USER}>`,
        to,
        subject: `Cancelamento Confirmado - Pedido #${orderId.substring(0, 8)}`,
        html,
      });

      console.log(`[Email] ✅ Email de cancelamento enviado para ${to}`);
      return true;
    } catch (error) {
      console.error('[Email] Erro ao enviar email de cancelamento:', error);
      return false;
    }
  }

  /**
   * Método genérico para enviar emails
   */
  async sendEmail(params: { to: string; subject: string; html: string }): Promise<boolean> {
    if (!this.transporter) {
      console.log('[Email] MOCK - Email não enviado (credenciais não configuradas)');
      console.log('[Email] Para:', params.to);
      console.log('[Email] Assunto:', params.subject);
      return true;
    }

    try {
      await this.transporter.sendMail({
        from: `"Aquário de Ubatuba" <${process.env.EMAIL_USER}>`,
        to: params.to,
        subject: params.subject,
        html: params.html,
      });

      console.log(`[Email] ✅ Email enviado para ${params.to}`);
      return true;
    } catch (error) {
      console.error('[Email] Erro ao enviar email:', error);
      return false;
    }
  }
}

export const emailService = new EmailService();
