const { SerialPort } = require('serialport');
const { ReadlineParser } = require('@serialport/parser-readline');

console.log('=== TESTE DE COMUNICAÇÃO GERTEC PPC 930 ===\n');

// Listar portas disponíveis
SerialPort.list().then((ports) => {
  console.log('📋 Portas COM disponíveis:');
  ports.forEach((port, index) => {
    console.log(`  ${index + 1}. ${port.path}`);
    if (port.manufacturer) console.log(`     Fabricante: ${port.manufacturer}`);
    if (port.serialNumber) console.log(`     Serial: ${port.serialNumber}`);
  });
  console.log('');
});

// Tentar conectar na COM4
setTimeout(() => {
  console.log('🔌 Tentando conectar na COM4...\n');

  const port = new SerialPort({
    path: 'COM4',
    baudRate: 115200,
    dataBits: 8,
    parity: 'none',
    stopBits: 1,
  });

  const parser = port.pipe(new ReadlineParser({ delimiter: '\r\n' }));

  port.on('open', () => {
    console.log('✅ Porta COM4 aberta com sucesso!\n');
    console.log('📤 Enviando comando CLX (limpar display)...');
    
    port.write('CLX\r\n', (err) => {
      if (err) {
        console.error('❌ Erro ao enviar:', err.message);
      } else {
        console.log('✅ Comando enviado: CLX');
      }
    });

    setTimeout(() => {
      console.log('\n📤 Enviando comando DSP (exibir mensagem)...');
      port.write('DSP|TESTE DE COMUNICACAO\r\n', (err) => {
        if (err) {
          console.error('❌ Erro ao enviar:', err.message);
        } else {
          console.log('✅ Comando enviado: DSP|TESTE DE COMUNICACAO');
          console.log('👀 Olhe o display do PinPad - deve mostrar "TESTE DE COMUNICACAO"');
        }
      });
    }, 2000);

    setTimeout(() => {
      console.log('\n🔚 Fechando porta...');
      port.close();
      process.exit(0);
    }, 5000);
  });

  port.on('error', (err) => {
    console.error('❌ ERRO na porta serial:', err.message);
    console.log('\n📝 POSSÍVEIS CAUSAS:');
    console.log('  1. PinPad não está conectado na COM4');
    console.log('  2. Outra aplicação está usando a porta');
    console.log('  3. PinPad está desligado');
    console.log('  4. Drivers não instalados corretamente');
    process.exit(1);
  });

  parser.on('data', (data) => {
    console.log(`📥 RESPOSTA DO PINPAD: ${data}`);
  });

  port.on('data', (data) => {
    console.log(`📥 RAW DATA: ${data.toString('hex')} (${data.toString()})`);
  });
}, 1000);
