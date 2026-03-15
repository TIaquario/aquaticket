# Sistema de Pagamentos - AquaTicket

## 📋 Visão Geral

O sistema implementa uma **arquitetura modular e extensível** para pagamentos, suportando:

- **PIX**: QR Code dinâmico com confirmação automática
- **TEF (Crédito/Débito)**: Integração com terminais de pagamento
- **Dinheiro**: Aprovação imediata (sem integração necessária)

### Status Atual
✅ Arquitetura completa implementada  
✅ Mocks funcionais (PIX e TEF)  
⚠️ **Pronto para integração com provedores reais**

---

## 🏗️ Arquitetura

```
src/services/payment/
├── PaymentGateway.ts        # Interfaces e tipos base
├── PaymentService.ts         # Gerenciador central de pagamentos
├── MockPixProvider.ts        # Mock PIX (substitua por provider real)
└── MockTefProvider.ts        # Mock TEF (substitua por provider real)
```

### Fluxo de Pagamento

```
PDV Frontend
    ↓
[POST /payment/initiate]
    ↓
PaymentService
    ↓
Provider (PIX/TEF)
    ↓
[Polling: GET /payment/status/:id]
    ↓
Confirmação/Recusa
```

---

## 🔌 Integrando Provedores Reais

### 1. Integração PIX

#### Provedor: **Mercado Pago**

**Passo 1:** Instalar SDK
```bash
npm install mercadopago
```

**Passo 2:** Criar `MercadoPagoPixProvider.ts`
```typescript
import mercadopago from 'mercadopago';
import { IPixProvider, InitiatePaymentRequest, InitiatePaymentResponse, PaymentStatus } from './PaymentGateway';

export class MercadoPagoPixProvider implements IPixProvider {
  constructor() {
    mercadopago.configure({
      access_token: process.env.MERCADOPAGO_ACCESS_TOKEN!,
    });
  }

  async initiatePayment(request: InitiatePaymentRequest): Promise<InitiatePaymentResponse> {
    const payment = await mercadopago.payment.create({
      transaction_amount: request.amount,
      description: request.description || 'Ingresso Aquário',
      payment_method_id: 'pix',
      payer: {
        email: 'cliente@email.com',
        identification: {
          type: 'CPF',
          number: request.customerDocument || '00000000000',
        },
      },
    });

    return {
      transactionId: payment.body.id.toString(),
      status: PaymentStatus.PENDING,
      qrCode: payment.body.point_of_interaction.transaction_data.qr_code,
      qrCodeBase64: payment.body.point_of_interaction.transaction_data.qr_code_base64,
      expiresAt: new Date(payment.body.date_of_expiration),
    };
  }

  async queryPayment(transactionId: string): Promise<QueryPaymentResponse> {
    const payment = await mercadopago.payment.get(parseInt(transactionId));
    
    let status: PaymentStatus;
    switch (payment.body.status) {
      case 'approved':
        status = PaymentStatus.APPROVED;
        break;
      case 'pending':
        status = PaymentStatus.PENDING;
        break;
      case 'cancelled':
        status = PaymentStatus.CANCELED;
        break;
      default:
        status = PaymentStatus.ERROR;
    }

    return {
      transactionId,
      status,
      message: payment.body.status_detail,
    };
  }

  async cancelPayment(request: CancelPaymentRequest): Promise<CancelPaymentResponse> {
    const result = await mercadopago.payment.cancel(parseInt(request.transactionId));
    return {
      success: result.status === 200,
      message: 'Pagamento cancelado',
    };
  }

  async isQrCodeValid(transactionId: string): Promise<boolean> {
    const payment = await mercadopago.payment.get(parseInt(transactionId));
    return payment.body.status === 'pending';
  }

  async handlePixConfirmation(providerTransactionId: string): Promise<void> {
    // Implementar lógica de webhook do Mercado Pago
  }
}
```

**Passo 3:** Atualizar `PaymentService.ts`
```typescript
import { MercadoPagoPixProvider } from './MercadoPagoPixProvider';

constructor() {
  // Substituir mock por provider real
  this.pixProvider = new MercadoPagoPixProvider();
  this.tefProvider = new MockTefProvider();
}
```

**Passo 4:** Configurar Webhook no Mercado Pago
- URL: `https://seu-dominio.com/payment/pix/webhook`
- Eventos: `payment.created`, `payment.updated`

---

#### Provedor: **Gerencianet (Efi)**

**Passo 1:** Instalar SDK
```bash
npm install sdk-node-apis-efi
```

**Passo 2:** Criar `EfiPixProvider.ts`
```typescript
import EfiPay from 'sdk-node-apis-efi';
import { IPixProvider } from './PaymentGateway';

export class EfiPixProvider implements IPixProvider {
  private efipay: any;

  constructor() {
    this.efipay = new EfiPay({
      sandbox: process.env.NODE_ENV !== 'production',
      client_id: process.env.EFI_CLIENT_ID!,
      client_secret: process.env.EFI_CLIENT_SECRET!,
      certificate: process.env.EFI_CERTIFICATE_PATH!,
    });
  }

  async initiatePayment(request: InitiatePaymentRequest): Promise<InitiatePaymentResponse> {
    const body = {
      calendario: { expiracao: 3600 },
      valor: { original: request.amount.toFixed(2) },
      chave: process.env.EFI_PIX_KEY!,
      solicitacaoPagador: request.description,
    };

    const pix = await this.efipay.pixCreateImmediateCharge(null, body);
    const qrcode = await this.efipay.pixGenerateQRCode({ id: pix.loc.id });

    return {
      transactionId: pix.txid,
      status: PaymentStatus.PENDING,
      qrCode: qrcode.qrcode,
      qrCodeBase64: qrcode.imagemQrcode,
      expiresAt: new Date(Date.now() + 3600 * 1000),
    };
  }

  // Implementar outros métodos...
}
```

---

### 2. Integração TEF

#### Provedor: **Sitef (Software Express)**

**Passo 1:** Instalar biblioteca de comunicação
```bash
npm install node-sitef
```

**Passo 2:** Criar `SitefProvider.ts`
```typescript
import { ITefProvider } from './PaymentGateway';
import { Sitef } from 'node-sitef';

export class SitefProvider implements ITefProvider {
  private sitef: Sitef;

  constructor() {
    this.sitef = new Sitef({
      empresaSitef: process.env.SITEF_EMPRESA_CODE!,
      enderecoSitef: process.env.SITEF_IP!,
      porta: parseInt(process.env.SITEF_PORT || '7777'),
    });
  }

  async initiatePayment(request: InitiatePaymentRequest): Promise<InitiatePaymentResponse> {
    const modalidade = request.method === 'CREDITO' ? 3 : 2; // 2=débito, 3=crédito

    const result = await this.sitef.executaFuncao(
      {
        codigoFuncao: 1, // Venda
        valor: Math.round(request.amount * 100).toString(), // Valor em centavos
        numeroCupom: request.orderId,
        dataHora: new Date().toISOString(),
        operador: '001',
        restricoes: modalidade.toString(),
      }
    );

    if (result.codigo === 0) {
      return {
        transactionId: result.nsuSitef,
        status: PaymentStatus.APPROVED,
        message: 'Transação aprovada',
      };
    }

    return {
      transactionId: result.nsuSitef || 'error',
      status: PaymentStatus.DECLINED,
      message: result.mensagem,
    };
  }

  async cancelPayment(request: CancelPaymentRequest): Promise<CancelPaymentResponse> {
    const result = await this.sitef.executaFuncao({
      codigoFuncao: 200, // Cancelamento
      valor: '0',
      numeroCupom: request.orderId,
      dataHora: new Date().toISOString(),
    });

    return {
      success: result.codigo === 0,
      message: result.mensagem,
    };
  }

  adminOperations = {
    async closeBatch() {
      const result = await this.sitef.executaFuncao({
        codigoFuncao: 111, // Fechamento
        valor: '0',
        numeroCupom: '0',
        dataHora: new Date().toISOString(),
      });

      return {
        success: result.codigo === 0,
        message: result.mensagem,
      };
    },
    // ... outros métodos administrativos
  };
}
```

---

#### Provedor: **Stone / PagSeguro**

**Stone:** Usar SDK oficial `stone-pos-sdk`  
**PagSeguro:** Usar API REST do PagSeguro Moderninha

Ambos seguem padrão similar ao Sitef, com comunicação USB/Bluetooth.

---

## ⚙️ Variáveis de Ambiente

Criar arquivo `.env`:

```env
# PIX - Mercado Pago
MERCADOPAGO_ACCESS_TOKEN=your_access_token
MERCADOPAGO_PUBLIC_KEY=your_public_key

# PIX - Gerencianet (Efi)
EFI_CLIENT_ID=your_client_id
EFI_CLIENT_SECRET=your_client_secret
EFI_CERTIFICATE_PATH=/path/to/certificate.pem
EFI_PIX_KEY=seu@email.com

# TEF - Sitef
SITEF_EMPRESA_CODE=00000000
SITEF_IP=127.0.0.1
SITEF_PORT=7777

# TEF - Stone
STONE_STONE_CODE=your_stone_code
STONE_SAK=your_sak
```

---

## 🧪 Testando Mocks

### PIX (Mock)
1. Inicia pagamento → gera QR Code
2. Após **5 segundos**, confirma automaticamente
3. Frontend faz polling de status

### TEF (Mock)
1. Inicia pagamento → status `PROCESSING`
2. Após **3 segundos**, aprova/recusa baseado em config
3. Gera comprovante simulado

---

## 📦 Rotas da API

| Método | Rota | Descrição |
|--------|------|-----------|
| POST | `/payment/initiate` | Iniciar pagamento |
| GET | `/payment/status/:id` | Consultar status |
| POST | `/payment/cancel` | Cancelar pagamento |
| POST | `/payment/tef/reprint` | Reimprimir comprovante |
| POST | `/payment/tef/admin-cancel` | Cancelamento administrativo |
| POST | `/payment/tef/close-batch` | Fechar lote TEF |
| GET | `/payment/tef/pending` | Transações pendentes |
| POST | `/payment/pix/webhook` | Webhook PIX |

---

## 🔐 Segurança

1. **Webhooks PIX**: Validar assinatura/token do provider
2. **TEF**: Criptografar comunicação com terminal
3. **Admin**: Senha gerencial para cancelamentos
4. **Logs**: Nunca logar dados sensíveis de cartão

---

## 📝 Próximos Passos

1. ✅ Testar fluxo com mocks
2. ⏳ Escolher provedores reais
3. ⏳ Obter credenciais sandbox
4. ⏳ Implementar providers reais
5. ⏳ Testar em homologação
6. ⏳ Deploy em produção

---

## 🆘 Suporte

Para dúvidas sobre integrações específicas:
- **Mercado Pago**: https://www.mercadopago.com.br/developers
- **Efi (Gerencianet)**: https://dev.efipay.com.br
- **Sitef**: Contatar Software Express
- **Stone**: https://sdkdocs.stone.com.br
