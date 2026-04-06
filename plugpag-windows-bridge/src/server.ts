import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import Fastify from 'fastify';
import { MockPlugPagProvider } from './providers/mockProvider';
import { PythonSdkPlugPagProvider } from './providers/pythonSdkProvider';
import {
  BridgeConfig,
  BridgeLogEntry,
  BridgeStore,
  BridgeTransaction,
  PaymentCancelPayload,
  PaymentInitiatePayload,
  PaymentReprintPayload,
  PlugPagBridgeProvider,
} from './types';

const runtimeDir = path.join(process.cwd(), 'runtime', 'plugpag-windows-bridge');
const configPath = path.join(runtimeDir, 'config.json');
const transactionsPath = path.join(runtimeDir, 'transactions.json');
const logsPath = path.join(runtimeDir, 'logs.json');

const defaultConfig: BridgeConfig = {
  port: 3051,
  host: '127.0.0.1',
  mode: 'mock',
  pythonExecutable: 'python',
  bluetoothPort: 'COM12',
  dllDirectory: path.join(process.cwd(), '_vendor', 'plugpag', '1.x', 'windows', '1.3.3', 'x86'),
  appName: 'AquaTicket',
  appVersion: '1.0.0',
  activationCode: '',
  terminalSerial: '',
  terminalName: 'Terminal PlugPag Windows',
  paired: false,
  printReceipt: true,
  autoApproveMs: 2500,
};

const execFileAsync = promisify(execFile);
const adapterScript = path.join(process.cwd(), 'plugpag-windows-bridge', 'python_adapter', 'plugpag_sdk_adapter.py');

function ensureRuntime(): void {
  fs.mkdirSync(runtimeDir, { recursive: true });
}

function readJsonFile<T>(filePath: string, fallback: T): T {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return fallback;
  }
}

function writeJsonFile<T>(filePath: string, data: T): void {
  ensureRuntime();
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
}

let bridgeConfig: BridgeConfig = {
  ...defaultConfig,
  ...readJsonFile<Partial<BridgeConfig>>(configPath, {}),
};
let transactions = readJsonFile<BridgeTransaction[]>(transactionsPath, []);
let logs = readJsonFile<BridgeLogEntry[]>(logsPath, []);

function persistState(): void {
  writeJsonFile(configPath, bridgeConfig);
  writeJsonFile(transactionsPath, transactions);
  writeJsonFile(logsPath, logs);
}

const store: BridgeStore = {
  getConfig: () => bridgeConfig,
  saveConfig(next) {
    bridgeConfig = next;
    persistState();
  },
  getTransactions: () => transactions,
  setTransactions(next) {
    transactions = next;
    persistState();
  },
  findTransaction(id) {
    return transactions.find((tx) => tx.id === id);
  },
  appendLog(level, event, message, details) {
    logs.unshift({
      id: `bridge_log_${crypto.randomBytes(8).toString('hex')}`,
      level,
      event,
      message,
      details,
      createdAt: new Date().toISOString(),
    });
    logs = logs.slice(0, 200);
    writeJsonFile(logsPath, logs);
  },
};

function resolveProvider(): PlugPagBridgeProvider {
  return bridgeConfig.mode === 'sdk'
    ? new PythonSdkPlugPagProvider(store)
    : new MockPlugPagProvider(store);
}

const app = Fastify({ logger: true });

app.get('/health', async () => {
  return {
    ok: true,
    bridge: 'plugpag-windows',
    mode: bridgeConfig.mode,
    paired: bridgeConfig.paired,
    terminalSerial: bridgeConfig.terminalSerial || null,
    terminalName: bridgeConfig.terminalName,
    transactions: transactions.length,
    lastLogAt: logs[0]?.createdAt || null,
  };
});

app.get('/config', async () => {
  return {
    ...bridgeConfig,
    activationCodeConfigured: Boolean(bridgeConfig.activationCode),
  };
});

app.post('/config', async (request, reply) => {
  const body = (request.body || {}) as Partial<BridgeConfig>;
  bridgeConfig = {
    ...bridgeConfig,
    host: String(body.host || bridgeConfig.host),
    port: Number(body.port || bridgeConfig.port),
    mode: body.mode === 'sdk' ? 'sdk' : body.mode === 'mock' ? 'mock' : bridgeConfig.mode,
    pythonExecutable:
      typeof body.pythonExecutable === 'string' ? body.pythonExecutable : bridgeConfig.pythonExecutable,
    bluetoothPort: typeof body.bluetoothPort === 'string' ? body.bluetoothPort : bridgeConfig.bluetoothPort,
    dllDirectory: typeof body.dllDirectory === 'string' ? body.dllDirectory : bridgeConfig.dllDirectory,
    appName: typeof body.appName === 'string' ? body.appName : bridgeConfig.appName,
    appVersion: typeof body.appVersion === 'string' ? body.appVersion : bridgeConfig.appVersion,
    activationCode: typeof body.activationCode === 'string' ? body.activationCode : bridgeConfig.activationCode,
    terminalSerial: typeof body.terminalSerial === 'string' ? body.terminalSerial : bridgeConfig.terminalSerial,
    terminalName: typeof body.terminalName === 'string' ? body.terminalName : bridgeConfig.terminalName,
    paired: typeof body.paired === 'boolean' ? body.paired : bridgeConfig.paired,
    printReceipt: typeof body.printReceipt === 'boolean' ? body.printReceipt : bridgeConfig.printReceipt,
    autoApproveMs:
      Number.isFinite(Number(body.autoApproveMs)) && Number(body.autoApproveMs) >= 0
        ? Number(body.autoApproveMs)
        : bridgeConfig.autoApproveMs,
  };
  persistState();
  store.appendLog('INFO', 'CONFIG_UPDATED', 'Configuração da bridge PlugPag Windows atualizada.', {
    mode: bridgeConfig.mode,
    terminalSerial: bridgeConfig.terminalSerial || null,
    paired: bridgeConfig.paired,
    pythonExecutable: bridgeConfig.pythonExecutable,
    bluetoothPort: bridgeConfig.bluetoothPort,
    dllDirectory: bridgeConfig.dllDirectory,
  });
  return reply.send({
    success: true,
    message: 'Configuração da bridge atualizada com sucesso.',
    config: {
      ...bridgeConfig,
      activationCodeConfigured: Boolean(bridgeConfig.activationCode),
    },
  });
});

app.get('/logs', async () => ({ items: logs }));

app.delete('/logs', async () => {
  logs = [];
  persistState();
  store.appendLog('INFO', 'LOGS_CLEARED', 'Histórico local da bridge limpo.');
  return { success: true, message: 'Histórico limpo com sucesso.' };
});

app.get('/transactions', async () => ({ items: transactions }));

app.get('/transactions/:id', async (request, reply) => {
  const { id } = request.params as { id: string };
  const tx = store.findTransaction(id);
  if (!tx) {
    return reply.status(404).send({ success: false, error: 'Transação não encontrada.' });
  }
  return { success: true, transaction: tx };
});

app.post('/payment/initiate', async (request, reply) => {
  const provider = resolveProvider();
  const result = await provider.initiatePayment((request.body || {}) as PaymentInitiatePayload);
  if (!result.success) {
    return reply.status(result.code || 500).send(result);
  }
  return reply.send(result);
});

app.post('/payment/cancel', async (request, reply) => {
  const provider = resolveProvider();
  const result = await provider.cancelPayment((request.body || {}) as PaymentCancelPayload);
  if (!result.success) {
    return reply.status(result.code || 500).send(result);
  }
  return reply.send(result);
});

app.post('/payment/reprint', async (request, reply) => {
  const provider = resolveProvider();
  const result = await provider.reprintReceipt((request.body || {}) as PaymentReprintPayload);
  if (!result.success) {
    return reply.status(result.code || 500).send(result);
  }
  return reply.send(result);
});

app.post('/pairing/activate', async (request) => {
  const body = (request.body || {}) as { activationCode?: string; terminalSerial?: string; terminalName?: string };
  bridgeConfig.activationCode = String(body.activationCode || bridgeConfig.activationCode || '');
  bridgeConfig.terminalSerial = String(body.terminalSerial || bridgeConfig.terminalSerial || '');
  bridgeConfig.terminalName = String(body.terminalName || bridgeConfig.terminalName || 'Terminal PlugPag Windows');
  bridgeConfig.paired = true;
  persistState();
  store.appendLog('INFO', 'PAIRING_ACTIVATED', 'Pareamento/ativação registrados na bridge PlugPag Windows.', {
    terminalSerial: bridgeConfig.terminalSerial || null,
    terminalName: bridgeConfig.terminalName,
  });
  return {
    success: true,
    message: 'Bridge marcada como ativada/pareada.',
    config: {
      terminalSerial: bridgeConfig.terminalSerial,
      terminalName: bridgeConfig.terminalName,
      paired: bridgeConfig.paired,
      activationCodeConfigured: Boolean(bridgeConfig.activationCode),
    },
  };
});

app.post('/sdk/diagnostics', async (_request, reply) => {
  const args = [
    adapterScript,
    '--dll-dir',
    bridgeConfig.dllDirectory,
    '--bluetooth-port',
    bridgeConfig.bluetoothPort,
    '--app-name',
    bridgeConfig.appName,
    '--app-version',
    bridgeConfig.appVersion,
    'diagnostics',
  ];

  try {
    const { stdout } = await execFileAsync(bridgeConfig.pythonExecutable || 'python', args, {
      cwd: process.cwd(),
      windowsHide: true,
      timeout: 120000,
      maxBuffer: 1024 * 1024,
    });
    const data = JSON.parse(String(stdout || '').trim() || '{}') as Record<string, unknown>;
    const ok = Boolean(data.success);
    store.appendLog(
      ok ? 'INFO' : 'WARN',
      'SDK_DIAGNOSTICS',
      ok ? 'Diagnóstico do adaptador Python PlugPag concluído.' : 'Diagnóstico do adaptador Python PlugPag encontrou pendências.',
      {
        pythonExecutable: bridgeConfig.pythonExecutable,
        bluetoothPort: bridgeConfig.bluetoothPort,
        dllDirectory: bridgeConfig.dllDirectory,
        success: ok,
      }
    );
    return reply.status(ok ? 200 : 400).send(data);
  } catch (error: any) {
    const stderr = String(error?.stderr || '').trim();
    const stdout = String(error?.stdout || '').trim();
    const message =
      stderr || stdout || error?.message || 'Falha ao executar diagnóstico do adaptador Python PlugPag.';
    store.appendLog('ERROR', 'SDK_DIAGNOSTICS_ERROR', 'Falha ao executar diagnóstico do adaptador Python PlugPag.', {
      pythonExecutable: bridgeConfig.pythonExecutable,
      bluetoothPort: bridgeConfig.bluetoothPort,
      dllDirectory: bridgeConfig.dllDirectory,
      error: message,
    });
    return reply.status(500).send({
      success: false,
      error: message,
      diagnostics: {
        pythonExecutable: bridgeConfig.pythonExecutable,
        bluetoothPort: bridgeConfig.bluetoothPort,
        dllDirectory: bridgeConfig.dllDirectory,
      },
    });
  }
});

async function bootstrap() {
  ensureRuntime();
  persistState();
  store.appendLog('INFO', 'BRIDGE_BOOT', 'Bridge PlugPag Windows iniciada.', {
    mode: bridgeConfig.mode,
    host: bridgeConfig.host,
    port: bridgeConfig.port,
  });

  await app.listen({
    host: bridgeConfig.host,
    port: bridgeConfig.port,
  });
}

bootstrap().catch((error) => {
  app.log.error(error);
  process.exit(1);
});
