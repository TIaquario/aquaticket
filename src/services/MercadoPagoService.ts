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
  private initialized = false;
  private accessToken: string | null = null;
  private readonly apiBase = 'https://api.mercadopago.com';

  constructor() {
    const accessToken = process.env.MERCADO_PAGO_ACCESS_TOKEN;

    if (!accessToken) {
      console.warn('[MercadoPago] Token nao configurado. Usando modo MOCK.');
      return;
    }

    try {
      this.accessToken = accessToken;
      this.initialized = true;
      console.log('[MercadoPago] Inicializado com sucesso');
    } catch (error) {
      console.error('[MercadoPago] Erro ao inicializar:', error);
    }
  }

  private async mpRequest<T>(path: string, init?: RequestInit): Promise<T> {
    if (!this.accessToken) {
      throw new Error('Mercado Pago sem token configurado');
    }
    const response = await fetch(`${this.apiBase}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    });
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Mercado Pago HTTP ${response.status}: ${body.slice(0, 500)}`);
    }
    return (await response.json()) as T;
  }

  async createPixPayment(request: PaymentRequest): Promise<PixPaymentResponse> {
    if (!this.initialized) {
      return this.mockPixPayment(request);
    }

    try {
      const payment = await this.mpRequest<any>('/v1/payments', {
        method: 'POST',
        body: JSON.stringify({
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
        }),
      });

      const qrCodeData = payment.point_of_interaction?.transaction_data;

      return {
        id: String(payment.id ?? ''),
        status: payment.status ?? 'pending',
        qrCode: qrCodeData?.qr_code || '',
        qrCodeBase64: qrCodeData?.qr_code_base64 || '',
        expirationDate: payment.date_of_expiration
          ? new Date(payment.date_of_expiration as any).toISOString()
          : new Date(Date.now() + 30 * 60 * 1000).toISOString(),
      };
    } catch (error) {
      console.error('[MercadoPago] Erro ao criar pagamento PIX:', error);
      throw new Error('Erro ao processar pagamento PIX');
    }
  }

  async createCardPayment(request: CardPaymentRequest): Promise<{ id: string; status: string }> {
    if (!this.initialized) {
      return {
        id: `mock_${Date.now()}`,
        status: 'approved',
      };
    }

    try {
      const payment = await this.mpRequest<any>('/v1/payments', {
        method: 'POST',
        body: JSON.stringify({
          transaction_amount: request.amount,
          token: request.token,
          description: request.description,
          installments: request.installments,
          payment_method_id: 'visa',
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
        }),
      });

      return {
        id: String(payment.id ?? ''),
        status: payment.status ?? 'pending',
      };
    } catch (error) {
      console.error('[MercadoPago] Erro ao criar pagamento com cartao:', error);
      throw new Error('Erro ao processar pagamento com cartao');
    }
  }

  async getPaymentStatus(paymentId: string): Promise<{ status: string; details: any }> {
    if (!this.initialized) {
      return { status: 'approved', details: { mock: true } };
    }

    try {
      const payment = await this.mpRequest<any>(`/v1/payments/${Number(paymentId)}`, {
        method: 'GET',
      });
      return {
        status: payment.status ?? 'unknown',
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

  async refundPayment(paymentId: string): Promise<{ success: boolean; refundId?: string }> {
    if (!this.initialized) {
      return { success: true, refundId: `mock_refund_${Date.now()}` };
    }

    try {
      const refund = await this.mpRequest<any>(`/v1/payments/${Number(paymentId)}/refunds`, {
        method: 'POST',
        body: JSON.stringify({}),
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
