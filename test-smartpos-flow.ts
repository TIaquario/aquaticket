async function testFlow() {
  const BASE_URL = 'http://localhost:3000';
  // Tentando com o email do Operador de Caixa
  const EMAIL = 'operador@aquaticket.com';
  const PASSWORD = '123456';
  const DEVICE_SECRET = 'minha_chave_secreta_123';

  try {
    console.log('--- Iniciando Teste de Fluxo SmartPOS ---');

    // 1. Login para obter JWT
    console.log(`1. Autenticando com ${EMAIL}...`);
    const loginRes = await fetch(`${BASE_URL}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: EMAIL, password: PASSWORD })
    });

    if (!loginRes.ok) {
        throw new Error(`Login falhou: ${loginRes.status} ${await loginRes.text()}`);
    }

    const loginData: any = await loginRes.json();
    const token = loginData.token;
    console.log('✅ Autenticado com sucesso.');

    const headers = {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
    };

    // 2. Iniciar uma transação TEF (Simulando o que o PDV faz)
    console.log('\n2. Iniciando transação TEF no backend...');
    const initRes = await fetch(`${BASE_URL}/payment/initiate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        orderId: 'TEST-SMARTPOS-' + Date.now(),
        amount: 1.50,
        method: 'DEBITO'
      })
    });

    if (!initRes.ok) {
        throw new Error(`Initiate falhou: ${initRes.status} ${await initRes.text()}`);
    }

    const initData: any = await initRes.json();
    const { transactionId, status } = initData;
    console.log(`✅ Transação iniciada: ID=${transactionId}, Status=${status}`);

    if (status !== 'PROCESSING') {
      console.error(`❌ Erro: O status deveria ser PROCESSING para PlugPag Android, mas foi ${status}.`);
      console.log('Verifique se TEF_PROVIDER=plugpag_android e reinicie o servidor.');
      return;
    }

    // 3. Simular o retorno do App Android (POST /payment/tef/device-result)
    console.log('\n3. Simulando retorno do App Android (SmartPOS aprovando)...');
    const deviceHeaders: any = { ...headers };
    deviceHeaders['x-plugpag-android-secret'] = DEVICE_SECRET;

    const deviceRes = await fetch(`${BASE_URL}/payment/tef/device-result`, {
      method: 'POST',
      headers: deviceHeaders,
      body: JSON.stringify({
        transactionId,
        orderId: initData.orderId || 'TEST-SMARTPOS-001',
        status: 'APPROVED',
        message: 'TRANSACAO APROVADA VIA SMARTPOS',
        providerTransactionId: 'PAGBANK-123456',
        authorizationCode: '998877',
        receipt: '--- COMPROVANTE PAGBANK ---\nVALOR: R$ 1,50\nAPROVADO'
      })
    });

    if (!deviceRes.ok) {
        throw new Error(`Device result falhou: ${deviceRes.status} ${await deviceRes.text()}`);
    }

    const deviceData = await deviceRes.json();
    console.log('✅ Retorno do dispositivo processado pelo servidor.');

    // 4. Verificar status final via polling
    console.log('\n4. Verificando status final (Simulando polling do PDV)...');
    const statusRes = await fetch(`${BASE_URL}/payment/status/${transactionId}`, {
      headers
    });

    const statusData: any = await statusRes.json();
    console.log('✅ Status final da transação:', statusData.status);

    if (statusData.status === 'APPROVED') {
      console.log('\n🚀 TESTE CONCLUÍDO COM SUCESSO! O fluxo SmartPOS está operacional.');
    } else {
      console.log('\n❌ FALHA NO TESTE: O status final não é APPROVED.');
    }

  } catch (error: any) {
    console.error('\n❌ ERRO DURANTE O TESTE:');
    console.error(error.message);
  }
}

testFlow();
