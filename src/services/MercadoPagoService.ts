import mercadopago from 'mercadopago';

interface PaymentRequest {
  amount: number;
  description: string;
  customerEmail: string;
  customerName: string;
  customerDocument?: string;
  orderId: string;
  items: Array<{
    title: string;
    quantity: number;
    unit_price: number;
  }>;
}

interface PixPaymentResponse {
  id: string;
  status: string;
  qrCode: string;
  qrCodeBase64: string;
  expirationDate: string;
}

interface CardPaymentRequest extends PaymentRequest {
  token: string;
  installments: number;
}

export class MercadoPagoService {
  private initialized: boolean = false;

  constructor() {
    const accessToken = process.env.MERCADO_PAGO_ACCESS_TOKEN;
    
    if (!accessToken) {
      console.warn('[MercadoPago] Token não configurado. Usando modo MOCK.');
      return;
    }

    try {
      mercadopago.configure({
        access_token: accessToken,
      });
      this.initialized = true;
      console.log('[MercadoPago] ✅ Inicializado com sucesso');
    } catch (error) {
      console.error('[MercadoPago] Erro ao inicializar:', error);
    }
  }

  /**
   * Cria pagamento PIX
   */
  async createPixPayment(request: PaymentRequest): Promise<PixPaymentResponse> {
    if (!this.initialized) {
      // MOCK para desenvolvimento
      return this.mockPixPayment(request);
    }

    try {
      const payment = await mercadopago.payment.create({
        transaction_amount: request.amount,
        description: request.description,
        payment_method_id: 'pix',
        payer: {
          email: request.customerEmail,
          first_name: request.customerName.split(' ')[0],
          last_name: request.customerName.split(' ').slice(1).join(' ') || request.customerName,
          identification: request.customerDocument
            ? {
                type: 'CPF',
                number: request.customerDocument,
              }
            : undefined,
        },
        external_reference: request.orderId,
        notification_url: `${process.env.BASE_URL}/api/webhooks/mercadopago`,
      });

      const qrCodeData = payment.point_of_interaction?.transaction_data;

      return {
        id: payment.id!.toString(),
        status: payment.status!,
        qrCode: qrCodeData?.qr_code || '',
        qrCodeBase64: qrCodeData?.qr_code_base64 || '',
        expirationDate: payment.date_of_expiration || new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      };
    } catch (error) {
      console.error('[MercadoPago] Erro ao criar pagamento PIX:', error);
      throw new Error('Erro ao processar pagamento PIX');
    }
  }

  /**
   * Cria pagamento com cartão
   */
  async createCardPayment(request: CardPaymentRequest): Promise<{ id: string; status: string }> {
    if (!this.initialized) {
      // MOCK para desenvolvimento
      return {
        id: `mock_${Date.now()}`,
        status: 'approved',
      };
    }

    try {
      const payment = await mercadopago.payment.create({
        transaction_amount: request.amount,
        token: request.token,
        description: request.description,
        installments: request.installments,
        payment_method_id: 'visa', // Será detectado automaticamente pelo token
        payer: {
          email: request.customerEmail,
          identification: request.customerDocument
            ? {
                type: 'CPF',
                number: request.customerDocument,
              }
            : undefined,
        },
        external_reference: request.orderId,
        notification_url: `${process.env.BASE_URL}/api/webhooks/mercadopago`,
      });

      return {
        id: payment.id!.toString(),
        status: payment.status!,
      };
    } catch (error) {
      console.error('[MercadoPago] Erro ao criar pagamento com cartão:', error);
      throw new Error('Erro ao processar pagamento com cartão');
    }
  }

  /**
   * Consulta status de pagamento
   */
  async getPaymentStatus(paymentId: string): Promise<{ status: string; details: any }> {
    if (!this.initialized) {
      return { status: 'approved', details: { mock: true } };
    }

    try {
      const payment = await mercadopago.payment.get(Number(paymentId));
      return {
        status: payment.status!,
        details: {
          id: payment.id,
          status: payment.status,
          status_detail: payment.status_detail,
          transaction_amount: payment.transaction_amount,
          date_approved: payment.date_approved,
          external_reference: payment.external_reference,
        },
      };
    } catch (error) {
      console.error('[MercadoPago] Erro ao consultar pagamento:', error);
      throw new Error('Erro ao consultar status do pagamento');
    }
  }

  /**
   * Estorna pagamento (cancelamento)
   */
  async refundPayment(paymentId: string): Promise<{ success: boolean; refundId?: string }> {
    if (!this.initialized) {
      return { success: true, refundId: `mock_refund_${Date.now()}` };
    }

    try {
      const refund = await mercadopago.refund.create({
        payment_id: Number(paymentId),
      });

      return {
        success: refund.status === 'approved',
        refundId: refund.id?.toString(),
      };
    } catch (error) {
      console.error('[MercadoPago] Erro ao estornar pagamento:', error);
      throw new Error('Erro ao processar estorno');
    }
  }

  /**
   * Mock de pagamento PIX para desenvolvimento
   */
  private mockPixPayment(request: PaymentRequest): PixPaymentResponse {
    const mockQrCode = `00020126580014br.gov.bcb.pix0136${request.orderId}520400005303986540${request.amount.toFixed(2)}5802BR5925AQUARIO DE UBATUBA6009SAO PAULO62070503***6304`;

    return {
      id: `mock_${Date.now()}`,
      status: 'pending',
      qrCode: mockQrCode,
      qrCodeBase64: Buffer.from(mockQrCode).toString('base64'),
      expirationDate: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    };
  }
}

export const mercadoPagoService = new MercadoPagoService();
