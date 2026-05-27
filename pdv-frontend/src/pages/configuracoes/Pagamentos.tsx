import { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { getPaymentMethodLabel } from '../../utils/paymentMethod';
import { API_BASE_URL, apiUrl } from '../../lib/apiBase';
import { CenteredNotice } from '../../components/CenteredNotice';

interface PinpadStatus {
  isConnected: boolean;
  isReading: boolean;
  lastError?: string;
}

interface PendingTransaction {
  transactionId: string;
  status: string;
  authorizationCode?: string;
  message?: string;
}

interface RecoveryPendingItem {
  transactionId: string;
  orderId: string;
  amount: number;
  lifecycleState: string;
  providerStatus: string;
  lastMessage: string | null;
  recoveryStatus: string | null;
  recoveryCheckedAt: string | null;
  recoveryLastError: string | null;
  createdAt: string;
  updatedAt: string;
}

interface SettlementBatch {
  batchId: string;
  count: number;
  grossAmount: number;
  matchedCount: number;
  divergentCount: number;
}

interface SettlementRow {
  dbTransactionId: string;
  orderId: string;
  method: string;
  amount: number;
  dbStatus: string;
  createdAt: string;
  paymentTransactionId: string | null;
  batchId: string;
  nsu: string | null;
  authorizationCode: string | null;
  providerTransactionId: string | null;
  lifecycleState: string | null;
  providerStatus: string | null;
  capturedAt: string | null;
  reconciliationStatus: string;
}

interface SettlementTotals {
  count: number;
  grossAmount: number;
  matchedCount: number;
  divergentCount: number;
  pendingCount: number;
  missingReferenceCount: number;
}

interface SettlementResponse {
  period: { start: string; end: string };
  totals: SettlementTotals;
  byBatch: SettlementBatch[];
  rows: SettlementRow[];
}

interface SmartTefRuntimeMonitor {
  providerReady: boolean;
  usingOverride: boolean;
  config: {
    apiBaseUrl: string;
    timeoutMs: number;
    defaultTargetMode: 'POS' | 'USER' | 'BROADCAST';
    defaultTargetValue: string | null;
    tokenConfigured: boolean;
  };
  monitor: {
    status: 'READY' | 'INCOMPLETE';
    statusLabel: string;
    logMode: string;
    lastRuntimeSyncAt: string;
    notes: string[];
  };
}

interface SmartTefHistoryItem {
  id: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  event: string;
  message: string;
  details?: Record<string, unknown>;
  createdAt: string;
}

interface SmartTefHistoryFilters {
  level: 'ALL' | 'INFO' | 'WARN' | 'ERROR';
  search: string;
  limit: number;
  startDate: string;
  endDate: string;
}

interface PlugPagDiagnostics {
  success: boolean;
  message?: string;
  config?: {
    baseUrl: string;
    timeoutMs: number;
  };
  health?: {
    ok?: boolean;
    mode?: string;
    paired?: boolean;
    terminalSerial?: string | null;
    terminalName?: string;
    transactions?: number;
  };
  diagnostics?: {
    success?: boolean;
    error?: string;
    message?: string;
    diagnostics?: {
      pythonVersion?: string;
      pythonExecutable?: string;
      pythonBits?: number;
      dllDir?: string;
      bluetoothPort?: string;
      dllFiles?: Record<string, boolean>;
    };
  };
}

type Notice = { type: 'success' | 'error'; text: string } | null;
type PagamentosTab =
  | 'monitoramento'
  | 'sitefConfig'
  | 'plugpagConfig'
  | 'smartTefConfig'
  | 'pixConfig'
  | 'cardConfig'
  | 'loginSocial'
  | 'tefAdmin'
  | 'conciliacao'
  | 'metodos';

interface PaymentChannelSettings {
  pdvPaymentMethodsEnabled: string[];
  sitePaymentMethodsEnabled: string[];
  pdvPrintMode: 'BOTH' | 'TICKETS_ONLY' | 'RECEIPT_ONLY';
  pdvReceiptCopies: number;
  pdvPixReceiptCopies: number;
  pdvTefReceiptCopies: number;
  pdvAllowSingleElectronicCopy: boolean;
  pdvTicketCopies: number;
  pdvReceiptFontSize: 'NORMAL' | 'LARGE' | 'XLARGE';
  pdvTefReceiptCompact: boolean;
  pdvTicketSeparateJobs: boolean;
  tefSitefIp: string;
  tefSitefCodigoLoja: string;
  tefSitefTerminal: string;
  tefSitefParametrosAdicionais: string;
  tefCliSitefDllPath: string;
  smartTefApiBaseUrl: string;
  smartTefApiToken: string;
  smartTefTimeoutMs: number;
  smartTefTargetMode: 'POS' | 'USER' | 'BROADCAST';
  smartTefTargetValue: string;
  plugpagBridgeBaseUrl: string;
  plugpagBridgeTimeoutMs: number;
  pixMode: 'mock' | 'real';
  pixProvider: string;
  pixWebhookSecret: string;
  bradescoPixBaseUrl: string;
  bradescoPixOauthUrl: string;
  bradescoPixClientId: string;
  bradescoPixClientSecret: string;
  bradescoPixKey: string;
  bradescoPixScope: string;
  bradescoPixDevelopmentKey: string;
  bradescoPixCertPath: string;
  bradescoPixKeyPath: string;
  bradescoPixPfxPath: string;
  bradescoPixPfxPassphrase: string;
  bradescoPixTimeoutMs: number;
  publicSiteBaseUrl: string;
  publicApiBaseUrl: string;
  oauthGoogleClientId: string;
  oauthGoogleClientSecret: string;
  oauthFacebookClientId: string;
  oauthFacebookClientSecret: string;
  oauthAppleClientId: string;
  oauthAppleClientSecret: string;
  siteCardProvider: string;
  siteCardApiBaseUrl: string;
  siteCardMerchantId: string;
  siteCardTerminalId: string;
  siteCardApiKey: string;
  siteCardWebhookSecret: string;
  siteCardAcquirer: string;
  siteCardEnvironment: string;
  siteCardAuthorization: string;
  siteCardEncryptionKey: string;
  siteCardAntifraudDisablePassword: string;
  siteCardEnableAntifraud: boolean;
  siteCardRequireBrandCollection: boolean;
  siteCardEnableDebit: boolean;
}

const paymentMethodOptions = [
  { value: 'PIX', label: 'PIX' },
  { value: 'DINHEIRO', label: 'Dinheiro' },
  { value: 'CREDITO', label: 'Crédito' },
  { value: 'DEBITO', label: 'Débito' },
] as const;

const defaultChannelSettings: PaymentChannelSettings = {
  pdvPaymentMethodsEnabled: ['PIX', 'DINHEIRO', 'CREDITO', 'DEBITO'],
  sitePaymentMethodsEnabled: ['PIX', 'CREDITO', 'DEBITO'],
  pdvPrintMode: 'BOTH',
  pdvReceiptCopies: 1,
  pdvPixReceiptCopies: 2,
  pdvTefReceiptCopies: 2,
  pdvAllowSingleElectronicCopy: false,
  pdvTicketCopies: 1,
  pdvReceiptFontSize: 'LARGE',
  pdvTefReceiptCompact: true,
  pdvTicketSeparateJobs: true,
  tefSitefIp: '',
  tefSitefCodigoLoja: '',
  tefSitefTerminal: '',
  tefSitefParametrosAdicionais: '',
  tefCliSitefDllPath: '',
  smartTefApiBaseUrl: '',
  smartTefApiToken: '',
  smartTefTimeoutMs: 60000,
  smartTefTargetMode: 'POS',
  smartTefTargetValue: '',
  plugpagBridgeBaseUrl: 'http://127.0.0.1:3051',
  plugpagBridgeTimeoutMs: 15000,
  pixMode: 'mock',
  pixProvider: 'mock',
  pixWebhookSecret: '',
  bradescoPixBaseUrl: '',
  bradescoPixOauthUrl: '',
  bradescoPixClientId: '',
  bradescoPixClientSecret: '',
  bradescoPixKey: '',
  bradescoPixScope: 'cob.write cob.read',
  bradescoPixDevelopmentKey: '',
  bradescoPixCertPath: '',
  bradescoPixKeyPath: '',
  bradescoPixPfxPath: '',
  bradescoPixPfxPassphrase: '',
  bradescoPixTimeoutMs: 15000,
  publicSiteBaseUrl: '',
  publicApiBaseUrl: '',
  oauthGoogleClientId: '',
  oauthGoogleClientSecret: '',
  oauthFacebookClientId: '',
  oauthFacebookClientSecret: '',
  oauthAppleClientId: '',
  oauthAppleClientSecret: '',
  siteCardProvider: '',
  siteCardApiBaseUrl: '',
  siteCardMerchantId: '',
  siteCardTerminalId: '',
  siteCardApiKey: '',
  siteCardWebhookSecret: '',
  siteCardAcquirer: 'PAGBANK',
  siteCardEnvironment: 'PRODUCAO',
  siteCardAuthorization: '',
  siteCardEncryptionKey: '',
  siteCardAntifraudDisablePassword: '',
  siteCardEnableAntifraud: false,
  siteCardRequireBrandCollection: false,
  siteCardEnableDebit: false,
};

const card =
  'bg-white rounded-xl shadow-md border border-gray-100 p-4 md:p-6 space-y-5';
const input =
  'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:ring-2 focus:ring-blue-500 outline-none';
const label = 'block text-sm font-medium text-gray-700 mb-1';

export function Pagamentos() {
  const { token } = useAuth();
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [loadingPending, setLoadingPending] = useState(false);
  const [loadingRecoveryPending, setLoadingRecoveryPending] = useState(false);
  const [pinpadStatus, setPinpadStatus] = useState<PinpadStatus | null>(null);
  const [pending, setPending] = useState<PendingTransaction[]>([]);
  const [recoveryPending, setRecoveryPending] = useState<RecoveryPendingItem[]>([]);
  const [hasPendingLoaded, setHasPendingLoaded] = useState(false);
  const [txId, setTxId] = useState('');
  const [managerPass, setManagerPass] = useState('');
  const [processing, setProcessing] = useState(false);
  const [activeTab, setActiveTab] = useState<PagamentosTab>('monitoramento');
  const [notice, setNotice] = useState<Notice>(null);
  const [methodsLoading, setMethodsLoading] = useState(false);
  const [methodsSaving, setMethodsSaving] = useState(false);
  const [sitefTesting, setSitefTesting] = useState(false);
  const [smartTefTesting, setSmartTefTesting] = useState(false);
  const [plugPagTesting, setPlugPagTesting] = useState(false);
  const [plugPagDiagnosticsLoading, setPlugPagDiagnosticsLoading] = useState(false);
  const [plugPagDiagnostics, setPlugPagDiagnostics] = useState<PlugPagDiagnostics | null>(null);
  const [smartTefMonitorLoading, setSmartTefMonitorLoading] = useState(false);
  const [smartTefMonitor, setSmartTefMonitor] = useState<SmartTefRuntimeMonitor | null>(null);
  const [smartTefHistoryLoading, setSmartTefHistoryLoading] = useState(false);
  const [pixTesting, setPixTesting] = useState(false);
  const [pixInspectingCert, setPixInspectingCert] = useState(false);
  const [pixUploading, setPixUploading] = useState<'pfx' | 'cert' | 'key' | null>(null);
  const [smartTefHistoryClearing, setSmartTefHistoryClearing] = useState(false);
  const [smartTefHistory, setSmartTefHistory] = useState<SmartTefHistoryItem[]>([]);
  const [smartTefHistoryFilters, setSmartTefHistoryFilters] = useState<SmartTefHistoryFilters>({
    level: 'ALL',
    search: '',
    limit: 10,
    startDate: '',
    endDate: '',
  });
  const [channelSettings, setChannelSettings] = useState<PaymentChannelSettings>(defaultChannelSettings);

  const [reconciliationLoading, setReconciliationLoading] = useState(false);
  const [reconciliationData, setReconciliationData] = useState<SettlementResponse | null>(null);
  const [reconciliationFilters, setReconciliationFilters] = useState({
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    method: '',
    status: '',
    limit: '300',
  });

  const settingsApiUrl = (path: string): string => apiUrl(`/api${path.startsWith('/') ? path : `/${path}`}`);
  const api = API_BASE_URL;
  const getErrorMessage = (error: unknown) =>
    error instanceof Error ? error.message : 'Erro inesperado';

  const filteredSmartTefHistory = smartTefHistory
    .filter((item) => {
      const itemDate = new Date(item.createdAt);
      if (smartTefHistoryFilters.startDate) {
        const start = new Date(`${smartTefHistoryFilters.startDate}T00:00:00`);
        if (itemDate < start) return false;
      }
      if (smartTefHistoryFilters.endDate) {
        const end = new Date(`${smartTefHistoryFilters.endDate}T23:59:59.999`);
        if (itemDate > end) return false;
      }

      if (smartTefHistoryFilters.level !== 'ALL' && item.level !== smartTefHistoryFilters.level) {
        return false;
      }

      const search = smartTefHistoryFilters.search.trim().toLowerCase();
      if (!search) return true;

      const haystack = [
        item.event,
        item.message,
        item.level,
        item.details ? JSON.stringify(item.details) : '',
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(search);
    })
    .slice(0, smartTefHistoryFilters.limit);

  const notify = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice(null), 4000);
  };

  const headers: Record<string, string> | null = token
    ? { Authorization: `Bearer ${token}` }
    : null;

  const normalizeMethod = (value: string): string => {
    const upper = String(value || '').trim().toUpperCase();
    if (upper === 'CREDIT') return 'CREDITO';
    if (upper === 'DEBIT') return 'DEBITO';
    if (upper === 'CASH') return 'DINHEIRO';
    return upper;
  };

  const loadPaymentChannelSettings = async () => {
    if (!token) return;
    setMethodsLoading(true);
    try {
      const res = await fetch(settingsApiUrl('/settings/operational'), { headers: headers ?? undefined });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Falha ao carregar métodos por canal');
      setChannelSettings({
        pdvPaymentMethodsEnabled: Array.isArray(data?.pdvPaymentMethodsEnabled)
          ? data.pdvPaymentMethodsEnabled.map(normalizeMethod)
          : defaultChannelSettings.pdvPaymentMethodsEnabled,
        sitePaymentMethodsEnabled: Array.isArray(data?.sitePaymentMethodsEnabled)
          ? data.sitePaymentMethodsEnabled.map(normalizeMethod)
          : defaultChannelSettings.sitePaymentMethodsEnabled,
        pdvPrintMode:
          data?.pdvPrintMode === 'TICKETS_ONLY' || data?.pdvPrintMode === 'RECEIPT_ONLY'
            ? data.pdvPrintMode
            : 'BOTH',
        pdvReceiptCopies: Number.isFinite(Number(data?.pdvReceiptCopies))
          ? Math.min(5, Math.max(1, Math.floor(Number(data?.pdvReceiptCopies))))
          : 1,
        pdvPixReceiptCopies: Number.isFinite(Number(data?.pdvPixReceiptCopies))
          ? Math.min(5, Math.max(1, Math.floor(Number(data?.pdvPixReceiptCopies))))
          : 2,
        pdvTefReceiptCopies: Number.isFinite(Number(data?.pdvTefReceiptCopies))
          ? Math.min(5, Math.max(1, Math.floor(Number(data?.pdvTefReceiptCopies))))
          : 2,
        pdvAllowSingleElectronicCopy: Boolean(data?.pdvAllowSingleElectronicCopy),
        pdvTicketCopies: Number.isFinite(Number(data?.pdvTicketCopies))
          ? Math.min(5, Math.max(1, Math.floor(Number(data?.pdvTicketCopies))))
          : 1,
        pdvReceiptFontSize:
          data?.pdvReceiptFontSize === 'NORMAL' || data?.pdvReceiptFontSize === 'XLARGE'
            ? data.pdvReceiptFontSize
            : 'LARGE',
        pdvTefReceiptCompact: data?.pdvTefReceiptCompact !== false,
        pdvTicketSeparateJobs: data?.pdvTicketSeparateJobs !== false,
        tefSitefIp: String(data?.tefSitefIp || ''),
        tefSitefCodigoLoja: String(data?.tefSitefCodigoLoja || ''),
        tefSitefTerminal: String(data?.tefSitefTerminal || ''),
        tefSitefParametrosAdicionais: String(data?.tefSitefParametrosAdicionais || ''),
        tefCliSitefDllPath: String(data?.tefCliSitefDllPath || ''),
        smartTefApiBaseUrl: String(data?.smartTefApiBaseUrl || ''),
        smartTefApiToken: String(data?.smartTefApiToken || ''),
        smartTefTimeoutMs: Number.isFinite(Number(data?.smartTefTimeoutMs))
          ? Math.min(300000, Math.max(1000, Math.floor(Number(data?.smartTefTimeoutMs))))
          : 60000,
        smartTefTargetMode:
          data?.smartTefTargetMode === 'USER' || data?.smartTefTargetMode === 'BROADCAST'
            ? data.smartTefTargetMode
            : 'POS',
        smartTefTargetValue: String(data?.smartTefTargetValue || ''),
        plugpagBridgeBaseUrl: String(data?.plugpagBridgeBaseUrl || 'http://127.0.0.1:3051'),
        plugpagBridgeTimeoutMs: Number.isFinite(Number(data?.plugpagBridgeTimeoutMs))
          ? Math.min(300000, Math.max(1000, Math.floor(Number(data?.plugpagBridgeTimeoutMs))))
          : 15000,
        pixMode: String(data?.pixMode || 'mock').toLowerCase() === 'real' ? 'real' : 'mock',
        pixProvider: String(data?.pixProvider || 'mock'),
        pixWebhookSecret: String(data?.pixWebhookSecret || ''),
        bradescoPixBaseUrl: String(data?.bradescoPixBaseUrl || ''),
        bradescoPixOauthUrl: String(data?.bradescoPixOauthUrl || ''),
        bradescoPixClientId: String(data?.bradescoPixClientId || ''),
        bradescoPixClientSecret: String(data?.bradescoPixClientSecret || ''),
        bradescoPixKey: String(data?.bradescoPixKey || ''),
        bradescoPixScope: String(data?.bradescoPixScope || 'cob.write cob.read'),
        bradescoPixDevelopmentKey: String(data?.bradescoPixDevelopmentKey || ''),
        bradescoPixCertPath: String(data?.bradescoPixCertPath || ''),
        bradescoPixKeyPath: String(data?.bradescoPixKeyPath || ''),
        bradescoPixPfxPath: String(data?.bradescoPixPfxPath || ''),
        bradescoPixPfxPassphrase: String(data?.bradescoPixPfxPassphrase || ''),
        bradescoPixTimeoutMs: Number.isFinite(Number(data?.bradescoPixTimeoutMs))
          ? Math.min(300000, Math.max(1000, Math.floor(Number(data?.bradescoPixTimeoutMs))))
          : 15000,
        publicSiteBaseUrl: String(data?.publicSiteBaseUrl || ''),
        publicApiBaseUrl: String(data?.publicApiBaseUrl || ''),
        oauthGoogleClientId: String(data?.oauthGoogleClientId || ''),
        oauthGoogleClientSecret: String(data?.oauthGoogleClientSecret || ''),
        oauthFacebookClientId: String(data?.oauthFacebookClientId || ''),
        oauthFacebookClientSecret: String(data?.oauthFacebookClientSecret || ''),
        oauthAppleClientId: String(data?.oauthAppleClientId || ''),
        oauthAppleClientSecret: String(data?.oauthAppleClientSecret || ''),
        siteCardProvider: String(data?.siteCardProvider || ''),
        siteCardApiBaseUrl: String(data?.siteCardApiBaseUrl || ''),
        siteCardMerchantId: String(data?.siteCardMerchantId || ''),
        siteCardTerminalId: String(data?.siteCardTerminalId || ''),
        siteCardApiKey: String(data?.siteCardApiKey || ''),
        siteCardWebhookSecret: String(data?.siteCardWebhookSecret || ''),
        siteCardAcquirer: String(data?.siteCardAcquirer || 'PAGBANK'),
        siteCardEnvironment: String(data?.siteCardEnvironment || 'PRODUCAO'),
        siteCardAuthorization: String(data?.siteCardAuthorization || ''),
        siteCardEncryptionKey: String(data?.siteCardEncryptionKey || ''),
        siteCardAntifraudDisablePassword: String(data?.siteCardAntifraudDisablePassword || ''),
        siteCardEnableAntifraud: Boolean(data?.siteCardEnableAntifraud),
        siteCardRequireBrandCollection: Boolean(data?.siteCardRequireBrandCollection),
        siteCardEnableDebit: Boolean(data?.siteCardEnableDebit),
      });
    } catch (error: unknown) {
      notify('error', `Erro ao carregar métodos de pagamento: ${getErrorMessage(error)}`);
    } finally {
      setMethodsLoading(false);
    }
  };

  const toggleMethod = (channel: 'pdvPaymentMethodsEnabled' | 'sitePaymentMethodsEnabled', method: string) => {
    setChannelSettings((prev) => {
      const current = prev[channel] || [];
      const has = current.includes(method);
      return {
        ...prev,
        [channel]: has ? current.filter((entry) => entry !== method) : [...current, method],
      };
    });
  };

  const savePaymentChannelSettings = async () => {
    if (!token) return;
    if (channelSettings.pdvPaymentMethodsEnabled.length === 0) {
      notify('error', 'Selecione pelo menos um metodo para o PDV.');
      return;
    }
    if (channelSettings.sitePaymentMethodsEnabled.length === 0) {
      notify('error', 'Selecione pelo menos um metodo para o site publico.');
      return;
    }
    const missingPixFields: string[] = [];
    if (channelSettings.pixMode === 'real' && channelSettings.pixProvider.trim().toLowerCase() === 'bradesco') {
      if (!channelSettings.bradescoPixBaseUrl.trim()) missingPixFields.push('Base URL');
      if (!channelSettings.bradescoPixOauthUrl.trim()) missingPixFields.push('OAuth URL');
      if (!channelSettings.bradescoPixClientId.trim()) missingPixFields.push('Client ID');
      if (!channelSettings.bradescoPixClientSecret.trim()) missingPixFields.push('Client Secret');
      if (!channelSettings.bradescoPixKey.trim()) missingPixFields.push('Chave PIX');
      if (!channelSettings.bradescoPixDevelopmentKey.trim()) missingPixFields.push('Development Key');
      const hasCertKey = Boolean(channelSettings.bradescoPixCertPath.trim() && channelSettings.bradescoPixKeyPath.trim());
      const hasPfx = Boolean(channelSettings.bradescoPixPfxPath.trim());
      if (!hasCertKey && !hasPfx) {
        missingPixFields.push('Certificados (CRT+KEY ou PFX)');
      }
    }
    if (missingPixFields.length > 0) {
      notify('error', `Preencha os campos PIX obrigatórios: ${missingPixFields.join(', ')}`);
      return;
    }

    setMethodsSaving(true);
    try {
      const res = await fetch(settingsApiUrl('/settings/operational'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(headers ?? {}),
        },
        body: JSON.stringify({
          pdvPaymentMethodsEnabled: channelSettings.pdvPaymentMethodsEnabled,
          sitePaymentMethodsEnabled: channelSettings.sitePaymentMethodsEnabled,
          pdvPrintMode: channelSettings.pdvPrintMode,
          pdvReceiptCopies: channelSettings.pdvReceiptCopies,
          pdvPixReceiptCopies: channelSettings.pdvPixReceiptCopies,
          pdvTefReceiptCopies: channelSettings.pdvTefReceiptCopies,
          pdvAllowSingleElectronicCopy: channelSettings.pdvAllowSingleElectronicCopy,
          pdvTicketCopies: channelSettings.pdvTicketCopies,
          pdvReceiptFontSize: channelSettings.pdvReceiptFontSize,
          pdvTefReceiptCompact: channelSettings.pdvTefReceiptCompact,
          pdvTicketSeparateJobs: channelSettings.pdvTicketSeparateJobs,
          tefSitefIp: channelSettings.tefSitefIp.trim(),
          tefSitefCodigoLoja: channelSettings.tefSitefCodigoLoja.trim(),
          tefSitefTerminal: channelSettings.tefSitefTerminal.trim(),
          tefSitefParametrosAdicionais: channelSettings.tefSitefParametrosAdicionais.trim(),
          tefCliSitefDllPath: channelSettings.tefCliSitefDllPath.trim(),
          smartTefApiBaseUrl: channelSettings.smartTefApiBaseUrl.trim(),
          smartTefApiToken: channelSettings.smartTefApiToken.trim(),
          smartTefTimeoutMs: channelSettings.smartTefTimeoutMs,
          smartTefTargetMode: channelSettings.smartTefTargetMode,
          smartTefTargetValue: channelSettings.smartTefTargetValue.trim(),
          plugpagBridgeBaseUrl: channelSettings.plugpagBridgeBaseUrl.trim(),
          plugpagBridgeTimeoutMs: channelSettings.plugpagBridgeTimeoutMs,
          pixMode: channelSettings.pixMode,
          pixProvider: channelSettings.pixProvider.trim(),
          pixWebhookSecret: channelSettings.pixWebhookSecret.trim(),
          bradescoPixBaseUrl: channelSettings.bradescoPixBaseUrl.trim(),
          bradescoPixOauthUrl: channelSettings.bradescoPixOauthUrl.trim(),
          bradescoPixClientId: channelSettings.bradescoPixClientId.trim(),
          bradescoPixClientSecret: channelSettings.bradescoPixClientSecret.trim(),
          bradescoPixKey: channelSettings.bradescoPixKey.trim(),
          bradescoPixScope: channelSettings.bradescoPixScope.trim(),
          bradescoPixDevelopmentKey: channelSettings.bradescoPixDevelopmentKey.trim(),
          bradescoPixCertPath: channelSettings.bradescoPixCertPath.trim(),
          bradescoPixKeyPath: channelSettings.bradescoPixKeyPath.trim(),
          bradescoPixPfxPath: channelSettings.bradescoPixPfxPath.trim(),
          bradescoPixPfxPassphrase: channelSettings.bradescoPixPfxPassphrase.trim(),
          bradescoPixTimeoutMs: channelSettings.bradescoPixTimeoutMs,
          publicSiteBaseUrl: channelSettings.publicSiteBaseUrl.trim(),
          publicApiBaseUrl: channelSettings.publicApiBaseUrl.trim(),
          oauthGoogleClientId: channelSettings.oauthGoogleClientId.trim(),
          oauthGoogleClientSecret: channelSettings.oauthGoogleClientSecret.trim(),
          oauthFacebookClientId: channelSettings.oauthFacebookClientId.trim(),
          oauthFacebookClientSecret: channelSettings.oauthFacebookClientSecret.trim(),
          oauthAppleClientId: channelSettings.oauthAppleClientId.trim(),
          oauthAppleClientSecret: channelSettings.oauthAppleClientSecret.trim(),
          siteCardProvider: channelSettings.siteCardProvider.trim(),
          siteCardApiBaseUrl: channelSettings.siteCardApiBaseUrl.trim(),
          siteCardMerchantId: channelSettings.siteCardMerchantId.trim(),
          siteCardTerminalId: channelSettings.siteCardTerminalId.trim(),
          siteCardApiKey: channelSettings.siteCardApiKey.trim(),
          siteCardWebhookSecret: channelSettings.siteCardWebhookSecret.trim(),
          siteCardAcquirer: channelSettings.siteCardAcquirer.trim(),
          siteCardEnvironment: channelSettings.siteCardEnvironment.trim().toUpperCase(),
          siteCardAuthorization: channelSettings.siteCardAuthorization.trim(),
          siteCardEncryptionKey: channelSettings.siteCardEncryptionKey.trim(),
          siteCardAntifraudDisablePassword: channelSettings.siteCardAntifraudDisablePassword.trim(),
          siteCardEnableAntifraud: Boolean(channelSettings.siteCardEnableAntifraud),
          siteCardRequireBrandCollection: Boolean(channelSettings.siteCardRequireBrandCollection),
          siteCardEnableDebit: Boolean(channelSettings.siteCardEnableDebit),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new Error(data?.error || 'Falha ao salvar métodos por canal');
      notify('success', 'Metodos de pagamento por canal salvos.');
      await loadPaymentChannelSettings();
      await loadSmartTefMonitor();
      await loadSmartTefHistory();
    } catch (error: unknown) {
      notify('error', `Erro ao salvar métodos de pagamento: ${getErrorMessage(error)}`);
    } finally {
      setMethodsSaving(false);
    }
  };

  const applyMethodPreset = (preset: 'pix_only' | 'pix_cards' | 'recommended' | 'high_season') => {
    if (preset === 'pix_only') {
      setChannelSettings((prev) => ({
        ...prev,
        pdvPaymentMethodsEnabled: ['PIX'],
        sitePaymentMethodsEnabled: ['PIX'],
        pdvPrintMode: 'BOTH',
        pdvReceiptCopies: 1,
        pdvPixReceiptCopies: 2,
        pdvTefReceiptCopies: 2,
        pdvAllowSingleElectronicCopy: false,
        pdvTicketCopies: 1,
        pdvReceiptFontSize: 'LARGE',
        pdvTefReceiptCompact: true,
        pdvTicketSeparateJobs: true,
      }));
      return;
    }

    if (preset === 'pix_cards') {
      setChannelSettings((prev) => ({
        ...prev,
        pdvPaymentMethodsEnabled: ['PIX', 'CREDITO', 'DEBITO'],
        sitePaymentMethodsEnabled: ['PIX', 'CREDITO', 'DEBITO'],
        pdvPrintMode: 'BOTH',
        pdvReceiptCopies: 1,
        pdvPixReceiptCopies: 2,
        pdvTefReceiptCopies: 2,
        pdvAllowSingleElectronicCopy: false,
        pdvTicketCopies: 1,
        pdvReceiptFontSize: 'LARGE',
        pdvTefReceiptCompact: true,
        pdvTicketSeparateJobs: true,
      }));
      return;
    }

    if (preset === 'high_season') {
      setChannelSettings((prev) => ({
        ...prev,
        pdvPaymentMethodsEnabled: ['PIX', 'DINHEIRO', 'CREDITO', 'DEBITO'],
        sitePaymentMethodsEnabled: ['PIX', 'CREDITO', 'DEBITO'],
        pdvPrintMode: 'BOTH',
        pdvReceiptCopies: 1,
        pdvPixReceiptCopies: 2,
        pdvTefReceiptCopies: 2,
        pdvAllowSingleElectronicCopy: false,
        pdvTicketCopies: 1,
        pdvReceiptFontSize: 'LARGE',
        pdvTefReceiptCompact: true,
        pdvTicketSeparateJobs: true,
      }));
      return;
    }

    setChannelSettings(defaultChannelSettings);
  };

  useEffect(() => {
    if (!token) return;
    void loadPaymentChannelSettings();
    void loadSmartTefMonitor();
    void loadSmartTefHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const checkPinpad = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    setLoadingStatus(true);
    try {
      const res = await fetch(`${api}/hardware/pinpad/status`, { headers: headers ?? undefined });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao consultar pinpad');
      setPinpadStatus(data);
      notify('success', 'Status do pinpad atualizado.');
    } catch (error: unknown) {
      notify('error', `Erro no status do pinpad: ${getErrorMessage(error)}`);
    } finally {
      setLoadingStatus(false);
    }
  };

  const fetchPending = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    setLoadingPending(true);
    try {
      const res = await fetch(`${api}/payment/tef/pending`, { headers: headers ?? undefined });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao consultar pendentes');
      setPending(data.transactions || []);
      setHasPendingLoaded(true);
      notify('success', 'Consulta de pendências concluída.');
    } catch (error: unknown) {
      notify('error', `Erro ao buscar pendentes: ${getErrorMessage(error)}`);
    } finally {
      setLoadingPending(false);
    }
  };

  const fetchRecoveryPending = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    setLoadingRecoveryPending(true);
    try {
      const res = await fetch(`${api}/payment/tef/recovery-pending`, { headers: headers ?? undefined });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao consultar pendências pós-reinício');
      setRecoveryPending(Array.isArray(data?.items) ? data.items : []);
      notify('success', 'Pendências pós-reinício consultadas.');
    } catch (error: unknown) {
      notify('error', `Erro ao consultar pendências pós-reinício: ${getErrorMessage(error)}`);
    } finally {
      setLoadingRecoveryPending(false);
    }
  };

  const testSitefCommunication = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }

    setSitefTesting(true);
    try {
      const res = await fetch(settingsApiUrl('/settings/operational/tef/sitef/test'), {
        method: 'POST',
        headers: headers ?? undefined,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.message || data?.error || 'Falha ao testar comunicação com o SiTef');
      }
      notify('success', data?.message || 'Teste de comunicação com o SiTef concluído.');
    } catch (error: unknown) {
      notify('error', `Erro no teste do SiTef: ${getErrorMessage(error)}`);
    } finally {
      setSitefTesting(false);
    }
  };

  const testSmartTefConfiguration = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }

    setSmartTefTesting(true);
    try {
      const res = await fetch(settingsApiUrl('/settings/operational/tef/smarttef/test'), {
        method: 'POST',
        headers: headers ?? undefined,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.message || data?.error || 'Falha ao validar a configuração Smart TEF');
      }
      notify('success', data?.message || 'Configuração Smart TEF validada.');
      await loadSmartTefMonitor();
      await loadSmartTefHistory();
    } catch (error: unknown) {
      notify('error', `Erro no Smart TEF: ${getErrorMessage(error)}`);
    } finally {
      setSmartTefTesting(false);
    }
  };

  const testPlugPagConfiguration = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }

    setPlugPagTesting(true);
    try {
      const res = await fetch(settingsApiUrl('/settings/operational/tef/plugpag/test'), {
        method: 'POST',
        headers: headers ?? undefined,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.message || data?.error || 'Falha ao validar a bridge PlugPag');
      }
      notify('success', data?.message || 'Bridge PlugPag validada.');
    } catch (error: unknown) {
      notify('error', `Erro na bridge PlugPag: ${getErrorMessage(error)}`);
    } finally {
      setPlugPagTesting(false);
    }
  };

  const testPixConfiguration = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    const missingPixFields: string[] = [];
    if (channelSettings.pixMode === 'real' && channelSettings.pixProvider.trim().toLowerCase() === 'bradesco') {
      if (!channelSettings.bradescoPixBaseUrl.trim()) missingPixFields.push('Base URL');
      if (!channelSettings.bradescoPixOauthUrl.trim()) missingPixFields.push('OAuth URL');
      if (!channelSettings.bradescoPixClientId.trim()) missingPixFields.push('Client ID');
      if (!channelSettings.bradescoPixClientSecret.trim()) missingPixFields.push('Client Secret');
      if (!channelSettings.bradescoPixKey.trim()) missingPixFields.push('Chave PIX');
      if (!channelSettings.bradescoPixDevelopmentKey.trim()) missingPixFields.push('Development Key');
      const hasCertKey = Boolean(channelSettings.bradescoPixCertPath.trim() && channelSettings.bradescoPixKeyPath.trim());
      const hasPfx = Boolean(channelSettings.bradescoPixPfxPath.trim());
      if (!hasCertKey && !hasPfx) {
        missingPixFields.push('Certificados (CRT+KEY ou PFX)');
      }
    }
    if (missingPixFields.length > 0) {
      notify('error', `Preencha os campos PIX obrigatórios: ${missingPixFields.join(', ')}`);
      return;
    }

    setPixTesting(true);
    try {
      const res = await fetch(settingsApiUrl('/settings/operational/pix/test'), {
        method: 'POST',
        headers: headers ?? undefined,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.message || data?.error || 'Falha ao validar configuração PIX');
      }
      notify('success', data?.message || 'Configuração PIX validada.');
    } catch (error: unknown) {
      notify('error', `Erro no teste PIX: ${getErrorMessage(error)}`);
    } finally {
      setPixTesting(false);
    }
  };

  const uploadPixCertificate = async (kind: 'pfx' | 'cert' | 'key', file: File | null) => {
    if (!file) return;
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }

    setPixUploading(kind);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch(settingsApiUrl(`/settings/operational/pix/certificate/upload?kind=${kind}`), {
        method: 'POST',
        headers: headers ?? undefined,
        body: formData,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.message || data?.error || 'Falha no upload do certificado PIX');
      }

      const uploadedPath = String(data?.path || '').trim();
      if (!uploadedPath) {
        throw new Error('Upload concluído sem caminho de arquivo retornado.');
      }

      setChannelSettings((prev) => ({
        ...prev,
        ...(kind === 'pfx' ? { bradescoPixPfxPath: uploadedPath } : {}),
        ...(kind === 'cert' ? { bradescoPixCertPath: uploadedPath } : {}),
        ...(kind === 'key' ? { bradescoPixKeyPath: uploadedPath } : {}),
      }));
      notify('success', `Arquivo ${kind.toUpperCase()} enviado com sucesso.`);
    } catch (error: unknown) {
      notify('error', `Erro no upload do certificado PIX: ${getErrorMessage(error)}`);
    } finally {
      setPixUploading(null);
    }
  };

  const inspectPixCertificate = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    setPixInspectingCert(true);
    try {
      const res = await fetch(settingsApiUrl('/settings/operational/pix/certificate/inspect'), {
        method: 'POST',
        headers: headers ?? undefined,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.message || data?.error || 'Falha na inspeção do certificado PIX');
      }
      notify('success', data?.message || 'Certificado PIX validado com sucesso.');
    } catch (error: unknown) {
      notify('error', `Erro na inspeção do certificado PIX: ${getErrorMessage(error)}`);
    } finally {
      setPixInspectingCert(false);
    }
  };

  const runPlugPagDiagnostics = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }

    setPlugPagDiagnosticsLoading(true);
    try {
      const res = await fetch(settingsApiUrl('/settings/operational/tef/plugpag/diagnostics'), {
        method: 'POST',
        headers: headers ?? undefined,
      });
      const data = await res.json().catch(() => null);
      setPlugPagDiagnostics(data);
      if (!res.ok) {
        throw new Error(data?.message || data?.error || 'Falha ao executar diagnóstico da bridge PlugPag');
      }
      notify('success', data?.message || 'Diagnóstico PlugPag concluído.');
    } catch (error: unknown) {
      notify('error', `Erro no diagnóstico PlugPag: ${getErrorMessage(error)}`);
    } finally {
      setPlugPagDiagnosticsLoading(false);
    }
  };

  const loadSmartTefMonitor = async (showSuccessNotice = false) => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }

    setSmartTefMonitorLoading(true);
    try {
      const res = await fetch(settingsApiUrl('/settings/operational/tef/smarttef/runtime'), {
        headers: headers ?? undefined,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.message || data?.error || 'Falha ao carregar o monitor Smart TEF');
      }

      setSmartTefMonitor({
        providerReady: Boolean(data?.providerReady),
        usingOverride: Boolean(data?.usingOverride),
        config: {
          apiBaseUrl: String(data?.config?.apiBaseUrl || ''),
          timeoutMs: Number(data?.config?.timeoutMs || 60000),
          defaultTargetMode:
            data?.config?.defaultTargetMode === 'USER' || data?.config?.defaultTargetMode === 'BROADCAST'
              ? data.config.defaultTargetMode
              : 'POS',
          defaultTargetValue: data?.config?.defaultTargetValue
            ? String(data.config.defaultTargetValue)
            : null,
          tokenConfigured: Boolean(data?.config?.tokenConfigured),
        },
        monitor: {
          status: data?.monitor?.status === 'READY' ? 'READY' : 'INCOMPLETE',
          statusLabel: String(data?.monitor?.statusLabel || 'Monitor Smart TEF'),
          logMode: String(data?.monitor?.logMode || 'LOCAL_ONLY'),
          lastRuntimeSyncAt: String(data?.monitor?.lastRuntimeSyncAt || new Date().toISOString()),
          notes: Array.isArray(data?.monitor?.notes) ? data.monitor.notes.map(String) : [],
        },
      });

      if (showSuccessNotice) {
        notify('success', 'Monitor Smart TEF atualizado.');
      }
    } catch (error: unknown) {
      notify('error', `Erro ao carregar monitor Smart TEF: ${getErrorMessage(error)}`);
    } finally {
      setSmartTefMonitorLoading(false);
    }
  };

  const loadSmartTefHistory = async (showSuccessNotice = false) => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }

    setSmartTefHistoryLoading(true);
    try {
      const res = await fetch(settingsApiUrl('/settings/operational/tef/smarttef/logs'), {
        headers: headers ?? undefined,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.message || data?.error || 'Falha ao carregar histórico Smart TEF');
      }
      setSmartTefHistory(Array.isArray(data?.items) ? data.items : []);
      if (showSuccessNotice) {
        notify('success', 'Histórico Smart TEF atualizado.');
      }
    } catch (error: unknown) {
      notify('error', `Erro ao carregar histórico Smart TEF: ${getErrorMessage(error)}`);
    } finally {
      setSmartTefHistoryLoading(false);
    }
  };

  const clearSmartTefHistory = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }

    setSmartTefHistoryClearing(true);
    try {
      const res = await fetch(settingsApiUrl('/settings/operational/tef/smarttef/logs'), {
        method: 'DELETE',
        headers: headers ?? undefined,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.message || data?.error || 'Falha ao limpar histórico Smart TEF');
      }
      notify('success', data?.message || 'Histórico Smart TEF limpo.');
      await loadSmartTefHistory();
    } catch (error: unknown) {
      notify('error', `Erro ao limpar histórico Smart TEF: ${getErrorMessage(error)}`);
    } finally {
      setSmartTefHistoryClearing(false);
    }
  };

  const exportSmartTefHistoryJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      filters: smartTefHistoryFilters,
      totalItems: smartTefHistory.length,
      exportedItems: filteredSmartTefHistory.length,
      items: filteredSmartTefHistory,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `smarttef-history-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    notify('success', 'Histórico Smart TEF exportado em JSON.');
  };

  const postAction = async (url: string, body: Record<string, unknown>) => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return null;
    }
    if (!txId.trim() && url !== '/payment/tef/close-batch') {
      notify('error', 'Informe um Transaction ID válido.');
      return null;
    }
    setProcessing(true);
    try {
      const res = await fetch(`${api}${url}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(headers ?? {}),
        },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha na operacao');
      notify('success', data.message || 'Operação executada com sucesso.');
      return data;
    } catch (error: unknown) {
      notify('error', `Erro: ${getErrorMessage(error)}`);
      return null;
    } finally {
      setProcessing(false);
    }
  };

  const closeBatch = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    setProcessing(true);
    try {
      const res = await fetch(`${api}/payment/tef/close-batch`, {
        method: 'POST',
        headers: headers ?? undefined,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao fechar lote');
      notify('success', data.message || 'Lote fechado com sucesso.');
    } catch (error: unknown) {
      notify('error', `Erro ao fechar lote: ${getErrorMessage(error)}`);
    } finally {
      setProcessing(false);
    }
  };

  const fetchReconciliation = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }

    setReconciliationLoading(true);
    try {
      const params = new URLSearchParams();
      if (reconciliationFilters.startDate) params.set('startDate', reconciliationFilters.startDate);
      if (reconciliationFilters.endDate) params.set('endDate', reconciliationFilters.endDate);
      if (reconciliationFilters.method) params.set('method', reconciliationFilters.method);
      if (reconciliationFilters.status) params.set('status', reconciliationFilters.status);
      if (reconciliationFilters.limit) params.set('limit', reconciliationFilters.limit);

      const res = await fetch(`${api}/payment/reconciliation/settlement?${params.toString()}`, {
        headers: headers ?? undefined,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Falha ao consultar conciliacao');

      setReconciliationData(data);
      notify('success', 'Concilia\u00e7\u00e3o carregada com sucesso.');
    } catch (error: unknown) {
      notify('error', `Erro ao carregar conciliacao: ${getErrorMessage(error)}`);
    } finally {
      setReconciliationLoading(false);
    }
  };

  const exportReconciliationXlsx = async () => {
    if (!token) {
      notify('error', 'Sessão expirada. Faça login novamente.');
      return;
    }
    if (!reconciliationData?.rows?.length) {
      notify('error', 'Consulte a conciliação antes de exportar.');
      return;
    }

    setReconciliationLoading(true);
    try {
      const rows = reconciliationData.rows.map((row) => ({
        pedido: row.orderId,
        metodo: getPaymentMethodLabel(row.method),
        valor: row.amount,
        statusDB: row.dbStatus,
        dataCriacao: row.createdAt,
        conciliacao: row.reconciliationStatus,
        lote: row.batchId,
        nsu: row.nsu || '',
        autorizacao: row.authorizationCode || '',
        statusProvedor: row.providerStatus || '',
      }));

      const res = await fetch(`${api}/relatorios/catalogo/xlsx-custom`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(headers ?? {}),
        },
        body: JSON.stringify({
          reportTitle: 'Concilia\u00e7\u00e3o de Pagamentos',
          data: rows,
        }),
      });

      if (!res.ok) {
        const txt = await res.text();
        throw new Error(txt || 'Falha ao exportar XLSX');
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `conciliacao_pagamentos_${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify('success', 'XLSX de conciliacao exportado.');
    } catch (error: unknown) {
      notify('error', `Erro ao exportar XLSX: ${getErrorMessage(error)}`);
    } finally {
      setReconciliationLoading(false);
    }
  };

  return (
    <div className="p-3 sm:p-4 md:p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-800">Pagamentos e Integrações</h1>
        <p className="text-sm text-gray-500 mt-1">
          Painel administrativo de TEF, pinpad e transações operacionais.
        </p>
      </div>

      <CenteredNotice notice={notice} />

      <section className={card}>
        <div className="overflow-x-auto pb-1">
          <div className="flex w-max min-w-full gap-2">
          {[
            { id: 'monitoramento', label: 'Monitoramento PinPad' },
            { id: 'sitefConfig', label: 'SiTef / CliSiTef' },
            { id: 'plugpagConfig', label: 'PlugPag Windows' },
            { id: 'smartTefConfig', label: 'Smart TEF' },
            { id: 'pixConfig', label: 'PIX (API)' },
            { id: 'cardConfig', label: 'Cartão (API)' },
            { id: 'loginSocial', label: 'Login Social' },
            { id: 'tefAdmin', label: 'A\u00e7\u00f5es TEF' },
            { id: 'conciliacao', label: 'Concilia\u00e7\u00e3o' },
            { id: 'metodos', label: 'Esp\u00e9cies por Canal' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as PagamentosTab)}
              className={`px-4 py-2 rounded-lg text-sm font-semibold border ${
                activeTab === tab.id
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
          </div>
        </div>
      </section>

      {activeTab === 'monitoramento' && (
      <section className={card}>
        <h2 className="text-lg font-semibold text-gray-800">Estado atual do ambiente</h2>
        <p className="text-sm text-gray-600">
          Consulte o pinpad, acompanhe pendências TEF e valide o ambiente antes da operação.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <button onClick={checkPinpad} disabled={loadingStatus} className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold w-full">
            {loadingStatus ? 'Consultando...' : 'Status do PinPad'}
          </button>
          <button onClick={fetchPending} disabled={loadingPending} className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 disabled:opacity-60 text-sm font-semibold w-full">
            {loadingPending ? 'Consultando...' : 'Transações pendentes'}
          </button>
        </div>

        {pinpadStatus && (
          <div className="border border-gray-200 rounded-lg p-4 text-sm bg-gray-50">
            <p>Conectado: <strong>{pinpadStatus.isConnected ? 'SIM' : 'NÃO'}</strong></p>
            <p>Lendo cartão: <strong>{pinpadStatus.isReading ? 'SIM' : 'NÃO'}</strong></p>
            {pinpadStatus.lastError && <p>Último erro: <strong>{pinpadStatus.lastError}</strong></p>}
          </div>
        )}

        {pending.length > 0 && (
          <div className="border border-gray-200 rounded-lg p-4">
            <p className="font-semibold mb-2">Pendentes:</p>
            <div className="space-y-2">
              {pending.map((p) => (
                <div key={p.transactionId} className="border border-gray-200 rounded-lg p-3 text-sm">
                  <p><strong>ID:</strong> {p.transactionId}</p>
                  <p><strong>Status:</strong> {p.status}</p>
                  {p.authorizationCode && <p><strong>Autorização:</strong> {p.authorizationCode}</p>}
                  {p.message && <p><strong>Mensagem:</strong> {p.message}</p>}
                </div>
              ))}
            </div>
          </div>
        )}

        {hasPendingLoaded && pending.length === 0 && (
          <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600">
            Nenhuma transação pendente no momento.
          </div>
        )}
      </section>
      )}

      {activeTab === 'plugpagConfig' && (
        <section className={card}>
          <h2 className="text-lg font-semibold text-gray-800">Configuração da bridge PlugPag Windows</h2>
          <p className="text-sm text-gray-600">
            Use esta área para apontar o AquaTicket para a bridge local do PlugPag Windows que roda no caixa.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={label}>URL base da bridge</label>
              <input
                className={input}
                value={channelSettings.plugpagBridgeBaseUrl}
                onChange={(e) =>
                  setChannelSettings((prev) => ({ ...prev, plugpagBridgeBaseUrl: e.target.value }))
                }
                placeholder="http://127.0.0.1:3051"
              />
              <p className="text-xs text-gray-500 mt-1">
                Normalmente será a bridge local no próprio Windows do caixa.
              </p>
            </div>

            <div>
              <label className={label}>Timeout da bridge (ms)</label>
              <input
                type="number"
                min={1000}
                max={300000}
                className={input}
                value={channelSettings.plugpagBridgeTimeoutMs}
                onChange={(e) =>
                  setChannelSettings((prev) => ({
                    ...prev,
                    plugpagBridgeTimeoutMs: Math.min(300000, Math.max(1000, Number(e.target.value) || 15000)),
                  }))
                }
              />
              <p className="text-xs text-gray-500 mt-1">
                Intervalo máximo para responder quando o backend consultar a bridge local.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={savePaymentChannelSettings}
              disabled={methodsSaving}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-60"
            >
              {methodsSaving ? 'Salvando...' : 'Salvar configuração PlugPag'}
            </button>
            <button
              onClick={testPlugPagConfiguration}
              disabled={plugPagTesting}
              className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60"
            >
              {plugPagTesting ? 'Validando...' : 'Validar bridge PlugPag'}
            </button>
            <button
              onClick={runPlugPagDiagnostics}
              disabled={plugPagDiagnosticsLoading}
              className="px-4 py-2 rounded-lg border border-emerald-300 text-emerald-800 text-sm font-semibold hover:bg-emerald-50 disabled:opacity-60"
            >
              {plugPagDiagnosticsLoading ? 'Diagnosticando...' : 'Diagnóstico SDK PlugPag'}
            </button>
          </div>

          <div className="rounded-xl border border-emerald-100 bg-emerald-50/70 p-4 text-sm text-emerald-900">
            <p className="font-semibold">Próximo passo operacional</p>
            <p className="mt-1">
              Depois da validação, suba a bridge local com <code>npm run dev:plugpag-bridge</code> e teste o endpoint <code>/health</code> antes de integrar o SDK oficial.
            </p>
          </div>

          {plugPagDiagnostics && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3 text-sm text-slate-800">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-semibold">Resultado do diagnóstico</span>
                <span
                  className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
                    plugPagDiagnostics.success
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {plugPagDiagnostics.success ? 'Pronto para teste real' : 'Pendências encontradas'}
                </span>
              </div>

              {plugPagDiagnostics.message && <p>{plugPagDiagnostics.message}</p>}
              {plugPagDiagnostics.diagnostics?.error && (
                <p className="text-amber-900 font-medium">{plugPagDiagnostics.diagnostics.error}</p>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Bridge</p>
                  <p><strong>URL:</strong> {plugPagDiagnostics.config?.baseUrl || '-'}</p>
                  <p><strong>Modo:</strong> {plugPagDiagnostics.health?.mode || '-'}</p>
                  <p><strong>Pareada:</strong> {plugPagDiagnostics.health?.paired ? 'Sim' : 'Não'}</p>
                  <p><strong>Terminal:</strong> {plugPagDiagnostics.health?.terminalName || '-'}</p>
                </div>

                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-500">Python / DLL</p>
                  <p><strong>Python:</strong> {plugPagDiagnostics.diagnostics?.diagnostics?.pythonExecutable || '-'}</p>
                  <p><strong>Bits:</strong> {plugPagDiagnostics.diagnostics?.diagnostics?.pythonBits || '-'}</p>
                  <p><strong>Bluetooth:</strong> {plugPagDiagnostics.diagnostics?.diagnostics?.bluetoothPort || '-'}</p>
                  <p><strong>DLL dir:</strong> {plugPagDiagnostics.diagnostics?.diagnostics?.dllDir || '-'}</p>
                </div>
              </div>

              {plugPagDiagnostics.diagnostics?.diagnostics?.dllFiles && (
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <p className="text-xs uppercase tracking-wide text-slate-500 mb-2">Arquivos da DLL</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    {Object.entries(plugPagDiagnostics.diagnostics.diagnostics.dllFiles).map(([file, exists]) => (
                      <div key={file} className="flex items-center justify-between rounded-md border border-slate-200 px-3 py-2">
                        <span>{file}</span>
                        <span className={exists ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                          {exists ? 'OK' : 'Faltando'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {activeTab === 'smartTefConfig' && (
      <section className={card}>
        <div className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold text-gray-800">Configuração administrativa do Smart TEF</h2>
          <p className="text-sm text-gray-600">
            Prepare a URL da API, token, timeout e estratégia de direcionamento. A integração real será conectada assim que os endpoints oficiais forem confirmados.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={label}>URL base da API</label>
            <input
              className={input}
              placeholder="https://api.smarttef.exemplo"
              value={channelSettings.smartTefApiBaseUrl}
              onChange={(e) => setChannelSettings((prev) => ({ ...prev, smartTefApiBaseUrl: e.target.value }))}
            />
          </div>
          <div>
            <label className={label}>Token da API</label>
            <input
              className={input}
              type="password"
              placeholder="Token fornecido pelo Smart TEF"
              value={channelSettings.smartTefApiToken}
              onChange={(e) => setChannelSettings((prev) => ({ ...prev, smartTefApiToken: e.target.value }))}
            />
          </div>
          <div>
            <label className={label}>Timeout da operação (ms)</label>
            <input
              className={input}
              type="number"
              min={1000}
              max={300000}
              value={channelSettings.smartTefTimeoutMs}
              onChange={(e) =>
                setChannelSettings((prev) => ({
                  ...prev,
                  smartTefTimeoutMs: Math.min(300000, Math.max(1000, Number(e.target.value || 60000))),
                }))
              }
            />
          </div>
          <div>
            <label className={label}>Modo de direcionamento</label>
            <select
              className={input}
              value={channelSettings.smartTefTargetMode}
              onChange={(e) =>
                setChannelSettings((prev) => ({
                  ...prev,
                  smartTefTargetMode:
                    e.target.value === 'USER' || e.target.value === 'BROADCAST' ? e.target.value : 'POS',
                }))
              }
            >
              <option value="POS">Por POS</option>
              <option value="USER">Por usuário</option>
              <option value="BROADCAST">Todos os POS</option>
            </select>
          </div>
        </div>

        <div>
          <label className={label}>Terminal / usuário padrão</label>
          <input
            className={input}
            placeholder="Número de série, nome do terminal ou usuário"
            value={channelSettings.smartTefTargetValue}
            onChange={(e) => setChannelSettings((prev) => ({ ...prev, smartTefTargetValue: e.target.value }))}
          />
        </div>

        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3 text-sm text-emerald-800">
          Recomendação: mantenha um terminal padrão por caixa e valide o token antes de começar a implementação da venda real.
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <button
            disabled={methodsSaving}
            onClick={savePaymentChannelSettings}
            className="bg-slate-800 text-white px-4 py-2 rounded-lg hover:bg-slate-900 disabled:opacity-60 text-sm font-semibold"
          >
            {methodsSaving ? 'Salvando...' : 'Salvar configuração Smart TEF'}
          </button>
          <button
            disabled={smartTefTesting}
            onClick={testSmartTefConfiguration}
            className="bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 disabled:opacity-60 text-sm font-semibold"
          >
            {smartTefTesting ? 'Validando...' : 'Validar configuração Smart TEF'}
          </button>
        </div>

        <div className="border border-gray-200 rounded-xl p-4 md:p-5 space-y-4 bg-gray-50">
          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <div>
              <h3 className="text-base font-semibold text-gray-800">Monitor Smart TEF</h3>
              <p className="text-sm text-gray-600">
                Resumo da configuração ativa no backend, alvo padrão e trilha local do provider.
              </p>
            </div>
            <button
              disabled={smartTefMonitorLoading}
              onClick={() => void loadSmartTefMonitor(true)}
              className="bg-white border border-gray-300 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-100 disabled:opacity-60 text-sm font-semibold"
            >
              {smartTefMonitorLoading ? 'Atualizando...' : 'Atualizar monitor'}
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="rounded-lg border border-gray-200 bg-white p-4">
              <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Status</p>
              <p className={`text-sm font-semibold ${smartTefMonitor?.providerReady ? 'text-emerald-700' : 'text-amber-700'}`}>
                {smartTefMonitor?.monitor.statusLabel || 'Aguardando leitura'}
              </p>
            </div>
            <div className="rounded-lg border border-gray-200 bg-white p-4">
              <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Token</p>
              <p className="text-sm font-semibold text-gray-800">
                {smartTefMonitor?.config.tokenConfigured ? 'Configurado' : 'Pendente'}
              </p>
            </div>
            <div className="rounded-lg border border-gray-200 bg-white p-4">
              <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Direcionamento</p>
              <p className="text-sm font-semibold text-gray-800">
                {smartTefMonitor?.config.defaultTargetMode || channelSettings.smartTefTargetMode}
              </p>
            </div>
            <div className="rounded-lg border border-gray-200 bg-white p-4">
              <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-2">Timeout</p>
              <p className="text-sm font-semibold text-gray-800">
                {smartTefMonitor?.config.timeoutMs || channelSettings.smartTefTimeoutMs} ms
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-4">
            <div className="rounded-lg border border-gray-200 bg-white p-4 space-y-3">
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-1">Endpoint ativo</p>
                <p className="text-sm font-semibold text-gray-800 break-all">
                  {smartTefMonitor?.config.apiBaseUrl || 'URL base ainda não configurada'}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-1">Alvo padrão</p>
                <p className="text-sm text-gray-700">
                  {smartTefMonitor?.config.defaultTargetValue || 'Nenhum terminal ou usuário padrão definido.'}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-[0.2em] text-gray-500 mb-1">Última sincronização</p>
                <p className="text-sm text-gray-700">
                  {smartTefMonitor?.monitor.lastRuntimeSyncAt
                    ? new Date(smartTefMonitor.monitor.lastRuntimeSyncAt).toLocaleString('pt-BR')
                    : 'Ainda não sincronizado'}
                </p>
              </div>
            </div>

            <div className="rounded-lg border border-gray-200 bg-white p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs uppercase tracking-[0.2em] text-gray-500">Trilha local</p>
                  <p className="text-sm font-semibold text-gray-800">
                    {smartTefMonitor?.monitor.logMode === 'LOCAL_ONLY' ? 'Somente configuração local' : smartTefMonitor?.monitor.logMode || 'Aguardando integração'}
                  </p>
                </div>
                <span className="rounded-full bg-blue-50 border border-blue-200 px-3 py-1 text-xs font-semibold text-blue-700">
                  Runtime
                </span>
              </div>
              <div className="space-y-2">
                {(smartTefMonitor?.monitor.notes || [
                  'Assim que a API oficial estiver conectada, este bloco mostrará o comportamento real do provider.',
                ]).map((note, index) => (
                  <div key={`${note}-${index}`} className="rounded-lg bg-gray-50 border border-gray-200 px-3 py-2 text-sm text-gray-700">
                    {note}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div className="border border-gray-200 rounded-xl p-4 md:p-5 space-y-4 bg-white">
          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <div>
              <h3 className="text-base font-semibold text-gray-800">Histórico Smart TEF</h3>
              <p className="text-sm text-gray-600">
                Trilha local dos eventos do provider enquanto a API oficial ainda não está conectada.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                disabled={smartTefHistoryLoading}
                onClick={() => void loadSmartTefHistory(true)}
                className="bg-white border border-gray-300 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-100 disabled:opacity-60 text-sm font-semibold"
              >
                {smartTefHistoryLoading ? 'Atualizando...' : 'Atualizar histórico'}
              </button>
              <button
                disabled={smartTefHistoryClearing}
                onClick={() => void clearSmartTefHistory()}
                className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-2 rounded-lg hover:bg-rose-100 disabled:opacity-60 text-sm font-semibold"
              >
                {smartTefHistoryClearing ? 'Limpando...' : 'Limpar histórico'}
              </button>
              <button
                disabled={smartTefHistory.length === 0}
                onClick={exportSmartTefHistoryJson}
                className="bg-slate-800 text-white px-4 py-2 rounded-lg hover:bg-slate-900 disabled:opacity-60 text-sm font-semibold"
              >
                Exportar JSON
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-[0.7fr_1.15fr_0.7fr_0.8fr_0.8fr] gap-3">
            <div>
              <label className={label}>Nível</label>
              <select
                className={input}
                value={smartTefHistoryFilters.level}
                onChange={(e) =>
                  setSmartTefHistoryFilters((prev) => ({
                    ...prev,
                    level:
                      e.target.value === 'INFO' || e.target.value === 'WARN' || e.target.value === 'ERROR'
                        ? e.target.value
                        : 'ALL',
                  }))
                }
              >
                <option value="ALL">Todos</option>
                <option value="INFO">INFO</option>
                <option value="WARN">WARN</option>
                <option value="ERROR">ERROR</option>
              </select>
            </div>
            <div>
              <label className={label}>Buscar por evento ou mensagem</label>
              <input
                className={input}
                placeholder="Ex.: runtime, token, scaffold, configuração"
                value={smartTefHistoryFilters.search}
                onChange={(e) =>
                  setSmartTefHistoryFilters((prev) => ({
                    ...prev,
                    search: e.target.value,
                  }))
                }
              />
            </div>
            <div>
              <label className={label}>Itens visíveis</label>
              <select
                className={input}
                value={String(smartTefHistoryFilters.limit)}
                onChange={(e) =>
                  setSmartTefHistoryFilters((prev) => ({
                    ...prev,
                    limit: Number(e.target.value || 10),
                  }))
                }
              >
                <option value="5">5</option>
                <option value="10">10</option>
                <option value="20">20</option>
                <option value="50">50</option>
              </select>
            </div>
            <div>
              <label className={label}>Data inicial</label>
              <input
                className={input}
                type="date"
                value={smartTefHistoryFilters.startDate}
                onChange={(e) =>
                  setSmartTefHistoryFilters((prev) => ({
                    ...prev,
                    startDate: e.target.value,
                  }))
                }
              />
            </div>
            <div>
              <label className={label}>Data final</label>
              <input
                className={input}
                type="date"
                value={smartTefHistoryFilters.endDate}
                onChange={(e) =>
                  setSmartTefHistoryFilters((prev) => ({
                    ...prev,
                    endDate: e.target.value,
                  }))
                }
              />
            </div>
          </div>

          {smartTefHistory.length === 0 ? (
            <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600">
              Nenhum evento local registrado ainda. Assim que houver sincronização de runtime, teste de configuração ou tentativa de uso do provider, o histórico aparecerá aqui.
            </div>
          ) : filteredSmartTefHistory.length === 0 ? (
            <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600">
              Nenhum item encontrado com os filtros atuais.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredSmartTefHistory.map((item) => (
                <div key={item.id} className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 space-y-2">
                  <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
                          item.level === 'ERROR'
                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                            : item.level === 'WARN'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-blue-50 text-blue-700 border-blue-200'
                        }`}
                      >
                        {item.level}
                      </span>
                      <span className="text-sm font-semibold text-gray-800">{item.event}</span>
                    </div>
                    <span className="text-xs text-gray-500">
                      {new Date(item.createdAt).toLocaleString('pt-BR')}
                    </span>
                  </div>
                  <p className="text-sm text-gray-700">{item.message}</p>
                  {item.details && Object.keys(item.details).length > 0 && (
                    <pre className="rounded-lg bg-slate-900 text-slate-100 text-xs p-3 overflow-x-auto">
                      {JSON.stringify(item.details, null, 2)}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
      )}

      {activeTab === 'pixConfig' && (
        <section className={card}>
          <h2 className="text-lg font-semibold text-gray-800">Configuração PIX (API)</h2>
          <p className="text-sm text-gray-600">
            Configure o provedor PIX real para cobrança, confirmação e estorno financeiro no banco.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={label}>Modo PIX</label>
              <select
                className={input}
                value={channelSettings.pixMode}
                onChange={(e) =>
                  setChannelSettings((prev) => ({
                    ...prev,
                    pixMode: e.target.value === 'real' ? 'real' : 'mock',
                  }))
                }
              >
                <option value="mock">Mock (simulado)</option>
                <option value="real">Real (banco)</option>
              </select>
            </div>
            <div>
              <label className={label}>Provedor PIX</label>
              <select
                className={input}
                value={channelSettings.pixProvider}
                onChange={(e) =>
                  setChannelSettings((prev) => ({
                    ...prev,
                    pixProvider: e.target.value,
                  }))
                }
              >
                <option value="mock">Mock</option>
                <option value="bradesco">Bradesco</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className={label}>Segredo do webhook PIX</label>
              <input
                className={input}
                type="password"
                value={channelSettings.pixWebhookSecret}
                onChange={(e) =>
                  setChannelSettings((prev) => ({ ...prev, pixWebhookSecret: e.target.value }))
                }
                placeholder="x-pix-signature secret"
              />
            </div>
          </div>

          <h3 className="text-base font-semibold text-gray-800 mt-2">Credenciais Bradesco</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={label}>Base URL</label>
              <input className={input} value={channelSettings.bradescoPixBaseUrl} onChange={(e) => setChannelSettings((prev) => ({ ...prev, bradescoPixBaseUrl: e.target.value }))} />
            </div>
            <div>
              <label className={label}>OAuth URL</label>
              <input className={input} value={channelSettings.bradescoPixOauthUrl} onChange={(e) => setChannelSettings((prev) => ({ ...prev, bradescoPixOauthUrl: e.target.value }))} />
            </div>
            <div>
              <label className={label}>Client ID</label>
              <input className={input} value={channelSettings.bradescoPixClientId} onChange={(e) => setChannelSettings((prev) => ({ ...prev, bradescoPixClientId: e.target.value }))} />
            </div>
            <div>
              <label className={label}>Client Secret</label>
              <input type="password" className={input} value={channelSettings.bradescoPixClientSecret} onChange={(e) => setChannelSettings((prev) => ({ ...prev, bradescoPixClientSecret: e.target.value }))} />
            </div>
            <div>
              <label className={label}>Chave PIX</label>
              <input className={input} value={channelSettings.bradescoPixKey} onChange={(e) => setChannelSettings((prev) => ({ ...prev, bradescoPixKey: e.target.value }))} />
            </div>
            <div>
              <label className={label}>Scope</label>
              <input className={input} value={channelSettings.bradescoPixScope} onChange={(e) => setChannelSettings((prev) => ({ ...prev, bradescoPixScope: e.target.value }))} />
            </div>
            <div>
              <label className={label}>Development Key (opcional)</label>
              <input
                className={input}
                value={channelSettings.bradescoPixDevelopmentKey}
                onChange={(e) => setChannelSettings((prev) => ({ ...prev, bradescoPixDevelopmentKey: e.target.value }))}
                placeholder="Chave de desenvolvimento do app PIX no banco"
              />
            </div>
            <div>
              <label className={label}>Cert Path (opcional)</label>
              <input className={input} value={channelSettings.bradescoPixCertPath} onChange={(e) => setChannelSettings((prev) => ({ ...prev, bradescoPixCertPath: e.target.value }))} />
              <label className="mt-2 inline-flex cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                {pixUploading === 'cert' ? 'Enviando CRT...' : 'Selecionar CRT/PEM'}
                <input
                  type="file"
                  className="hidden"
                  accept=".crt,.cer,.pem"
                  onChange={(e) => {
                    void uploadPixCertificate('cert', e.target.files?.[0] || null);
                    e.currentTarget.value = '';
                  }}
                  disabled={pixUploading !== null}
                />
              </label>
            </div>
            <div>
              <label className={label}>Key Path (opcional)</label>
              <input className={input} value={channelSettings.bradescoPixKeyPath} onChange={(e) => setChannelSettings((prev) => ({ ...prev, bradescoPixKeyPath: e.target.value }))} />
              <label className="mt-2 inline-flex cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                {pixUploading === 'key' ? 'Enviando KEY...' : 'Selecionar KEY/PEM'}
                <input
                  type="file"
                  className="hidden"
                  accept=".key,.pem"
                  onChange={(e) => {
                    void uploadPixCertificate('key', e.target.files?.[0] || null);
                    e.currentTarget.value = '';
                  }}
                  disabled={pixUploading !== null}
                />
              </label>
            </div>
            <div>
              <label className={label}>PFX Path (opcional)</label>
              <input className={input} value={channelSettings.bradescoPixPfxPath} onChange={(e) => setChannelSettings((prev) => ({ ...prev, bradescoPixPfxPath: e.target.value }))} />
              <label className="mt-2 inline-flex cursor-pointer rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                {pixUploading === 'pfx' ? 'Enviando PFX...' : 'Selecionar PFX/P12'}
                <input
                  type="file"
                  className="hidden"
                  accept=".pfx,.p12"
                  onChange={(e) => {
                    void uploadPixCertificate('pfx', e.target.files?.[0] || null);
                    e.currentTarget.value = '';
                  }}
                  disabled={pixUploading !== null}
                />
              </label>
            </div>
            <div>
              <label className={label}>PFX Passphrase (opcional)</label>
              <input type="password" className={input} value={channelSettings.bradescoPixPfxPassphrase} onChange={(e) => setChannelSettings((prev) => ({ ...prev, bradescoPixPfxPassphrase: e.target.value }))} />
            </div>
            <div>
              <label className={label}>Timeout (ms)</label>
              <input
                type="number"
                min={1000}
                max={300000}
                className={input}
                value={channelSettings.bradescoPixTimeoutMs}
                onChange={(e) =>
                  setChannelSettings((prev) => ({
                    ...prev,
                    bradescoPixTimeoutMs: Math.min(300000, Math.max(1000, Number(e.target.value) || 15000)),
                  }))
                }
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={savePaymentChannelSettings}
              disabled={methodsSaving}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-60"
            >
              {methodsSaving ? 'Salvando...' : 'Salvar configuração PIX'}
            </button>
            <button
              onClick={testPixConfiguration}
              disabled={pixTesting}
              className="px-4 py-2 rounded-lg border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60"
            >
              {pixTesting ? 'Validando...' : 'Testar configuração PIX'}
            </button>
            <button
              onClick={inspectPixCertificate}
              disabled={pixInspectingCert}
              className="px-4 py-2 rounded-lg border border-amber-300 text-amber-800 text-sm font-semibold hover:bg-amber-50 disabled:opacity-60"
            >
              {pixInspectingCert ? 'Inspecionando certificado...' : 'Inspecionar certificado PIX'}
            </button>
          </div>

          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            Após salvar e validar em modo real, reinicie o backend para aplicar o provider PIX no fluxo principal.
          </div>

        </section>
      )}

      {activeTab === 'loginSocial' && (
        <section className={card}>
          <h2 className="text-lg font-semibold text-gray-800">Login Social (Site Público)</h2>
          <p className="text-sm text-gray-600">
            Configure Google, Facebook e Apple para habilitar login social sem editar arquivo de ambiente.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={label}>URL base do Site Público</label>
              <input
                className={input}
                placeholder="https://seudominio.com.br"
                value={channelSettings.publicSiteBaseUrl}
                onChange={(e) => setChannelSettings((prev) => ({ ...prev, publicSiteBaseUrl: e.target.value }))}
              />
            </div>
            <div>
              <label className={label}>URL base da API Pública</label>
              <input
                className={input}
                placeholder="https://api.seudominio.com.br"
                value={channelSettings.publicApiBaseUrl}
                onChange={(e) => setChannelSettings((prev) => ({ ...prev, publicApiBaseUrl: e.target.value }))}
              />
            </div>
            <div>
              <label className={label}>Google Client ID</label>
              <input
                className={input}
                value={channelSettings.oauthGoogleClientId}
                onChange={(e) => setChannelSettings((prev) => ({ ...prev, oauthGoogleClientId: e.target.value }))}
              />
            </div>
            <div>
              <label className={label}>Google Client Secret</label>
              <input
                type="password"
                className={input}
                value={channelSettings.oauthGoogleClientSecret}
                onChange={(e) =>
                  setChannelSettings((prev) => ({ ...prev, oauthGoogleClientSecret: e.target.value }))
                }
              />
            </div>
            <div>
              <label className={label}>Facebook Client ID</label>
              <input
                className={input}
                value={channelSettings.oauthFacebookClientId}
                onChange={(e) => setChannelSettings((prev) => ({ ...prev, oauthFacebookClientId: e.target.value }))}
              />
            </div>
            <div>
              <label className={label}>Facebook Client Secret</label>
              <input
                type="password"
                className={input}
                value={channelSettings.oauthFacebookClientSecret}
                onChange={(e) =>
                  setChannelSettings((prev) => ({ ...prev, oauthFacebookClientSecret: e.target.value }))
                }
              />
            </div>
            <div>
              <label className={label}>Apple Client ID (Service ID)</label>
              <input
                className={input}
                value={channelSettings.oauthAppleClientId}
                onChange={(e) => setChannelSettings((prev) => ({ ...prev, oauthAppleClientId: e.target.value }))}
              />
            </div>
            <div>
              <label className={label}>Apple Client Secret (JWT)</label>
              <input
                type="password"
                className={input}
                value={channelSettings.oauthAppleClientSecret}
                onChange={(e) =>
                  setChannelSettings((prev) => ({ ...prev, oauthAppleClientSecret: e.target.value }))
                }
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={savePaymentChannelSettings}
              disabled={methodsSaving}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-60"
            >
              {methodsSaving ? 'Salvando...' : 'Salvar configuração de Login Social'}
            </button>
          </div>

          <div className="rounded-lg bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-700">
            Os callbacks usam automaticamente a URL da API pública configurada:
            <br />
            <code>/api/public/auth/oauth/google/callback</code>,
            <code> /api/public/auth/oauth/facebook/callback</code>,
            <code> /api/public/auth/oauth/apple/callback</code>.
          </div>
        </section>
      )}

      {activeTab === 'cardConfig' && (
        <section className={card}>
          <h2 className="text-lg font-semibold text-gray-800">Configuração de Cartão (Site Público)</h2>
          <p className="text-sm text-gray-600">
            Campos no padrão Limber para facilitar replicar a mesma adquirente/configuração usada hoje.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={label}>Adquirente</label>
              <select
                className={input}
                value={channelSettings.siteCardAcquirer}
                onChange={(e) => setChannelSettings((prev) => ({ ...prev, siteCardAcquirer: e.target.value }))}
              >
                <option value="PAGBANK">PAGBANK</option>
                <option value="CIELO">CIELO</option>
                <option value="REDE">REDE</option>
                <option value="STONE">STONE</option>
                <option value="OUTRO">OUTRO</option>
              </select>
            </div>
            <div>
              <label className={label}>Ambiente</label>
              <select
                className={input}
                value={channelSettings.siteCardEnvironment}
                onChange={(e) => setChannelSettings((prev) => ({ ...prev, siteCardEnvironment: e.target.value }))}
              >
                <option value="PRODUCAO">Produção</option>
                <option value="HOMOLOGACAO">Homologação</option>
              </select>
            </div>
            <div>
              <label className={label}>Authorization</label>
              <input
                className={input}
                value={channelSettings.siteCardAuthorization}
                onChange={(e) => setChannelSettings((prev) => ({ ...prev, siteCardAuthorization: e.target.value }))}
              />
            </div>
            <div>
              <label className={label}>Senha para desabilitar antifraude (opcional)</label>
              <input
                type="password"
                className={input}
                value={channelSettings.siteCardAntifraudDisablePassword}
                onChange={(e) =>
                  setChannelSettings((prev) => ({ ...prev, siteCardAntifraudDisablePassword: e.target.value }))
                }
              />
            </div>

            <div className="md:col-span-2">
              <label className={label}>Encryption Key</label>
              <input
                className={input}
                value={channelSettings.siteCardEncryptionKey}
                onChange={(e) => setChannelSettings((prev) => ({ ...prev, siteCardEncryptionKey: e.target.value }))}
              />
            </div>

            <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-3 gap-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-3">
              <label className="inline-flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={channelSettings.siteCardEnableAntifraud}
                  onChange={(e) => setChannelSettings((prev) => ({ ...prev, siteCardEnableAntifraud: e.target.checked }))}
                />
                Preenche informações para Antifraude
              </label>
              <label className="inline-flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={channelSettings.siteCardRequireBrandCollection}
                  onChange={(e) =>
                    setChannelSettings((prev) => ({ ...prev, siteCardRequireBrandCollection: e.target.checked }))
                  }
                />
                Coleta bandeira obrigatoriamente
              </label>
              <label className="inline-flex items-center gap-2 text-sm text-gray-700">
                <input
                  type="checkbox"
                  checked={channelSettings.siteCardEnableDebit}
                  onChange={(e) => setChannelSettings((prev) => ({ ...prev, siteCardEnableDebit: e.target.checked }))}
                />
                Habilita pagamento com cartão de débito
              </label>
            </div>

            <div>
              <label className={label}>Provider técnico (interno)</label>
              <input
                className={input}
                placeholder="Ex.: limber"
                value={channelSettings.siteCardProvider}
                onChange={(e) => setChannelSettings((prev) => ({ ...prev, siteCardProvider: e.target.value }))}
              />
            </div>
            <div>
              <label className={label}>URL base da API de cartão (interno)</label>
              <input
                className={input}
                placeholder="https://api.cartao.exemplo"
                value={channelSettings.siteCardApiBaseUrl}
                onChange={(e) => setChannelSettings((prev) => ({ ...prev, siteCardApiBaseUrl: e.target.value }))}
              />
            </div>
            <div>
              <label className={label}>Merchant / estabelecimento (interno)</label>
              <input
                className={input}
                value={channelSettings.siteCardMerchantId}
                onChange={(e) => setChannelSettings((prev) => ({ ...prev, siteCardMerchantId: e.target.value }))}
              />
            </div>
            <div>
              <label className={label}>Terminal (interno)</label>
              <input
                className={input}
                value={channelSettings.siteCardTerminalId}
                onChange={(e) => setChannelSettings((prev) => ({ ...prev, siteCardTerminalId: e.target.value }))}
              />
            </div>
            <div>
              <label className={label}>API Key / Token (interno)</label>
              <input
                type="password"
                className={input}
                value={channelSettings.siteCardApiKey}
                onChange={(e) => setChannelSettings((prev) => ({ ...prev, siteCardApiKey: e.target.value }))}
              />
            </div>
            <div>
              <label className={label}>Segredo do webhook (interno, opcional)</label>
              <input
                type="password"
                className={input}
                value={channelSettings.siteCardWebhookSecret}
                onChange={(e) => setChannelSettings((prev) => ({ ...prev, siteCardWebhookSecret: e.target.value }))}
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              onClick={savePaymentChannelSettings}
              disabled={methodsSaving}
              className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-60"
            >
              {methodsSaving ? 'Salvando...' : 'Salvar configuração de Cartão'}
            </button>
          </div>
        </section>
      )}

      {activeTab === 'sitefConfig' && (
      <section className={card}>
        <div className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold text-gray-800">Configuração administrativa do SiTef</h2>
          <p className="text-sm text-gray-600">
            Salve IP, loja, terminal e caminho da DLL para o ambiente TEF. O teste abaixo valida a configuração carregada pelo backend.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={label}>IP do servidor SiTef</label>
            <input
              className={input}
              placeholder="192.168.0.10"
              value={channelSettings.tefSitefIp}
              onChange={(e) => setChannelSettings((prev) => ({ ...prev, tefSitefIp: e.target.value }))}
            />
          </div>
          <div>
            <label className={label}>Código da loja</label>
            <input
              className={input}
              placeholder="00000000"
              value={channelSettings.tefSitefCodigoLoja}
              onChange={(e) => setChannelSettings((prev) => ({ ...prev, tefSitefCodigoLoja: e.target.value }))}
            />
          </div>
          <div>
            <label className={label}>Código do terminal</label>
            <input
              className={input}
              placeholder="SW000001"
              value={channelSettings.tefSitefTerminal}
              onChange={(e) => setChannelSettings((prev) => ({ ...prev, tefSitefTerminal: e.target.value }))}
            />
          </div>
          <div>
            <label className={label}>Caminho da DLL CliSiTef</label>
            <input
              className={input}
              placeholder="D:\\clisitef\\CliSiTef32I.dll"
              value={channelSettings.tefCliSitefDllPath}
              onChange={(e) => setChannelSettings((prev) => ({ ...prev, tefCliSitefDllPath: e.target.value }))}
            />
          </div>
        </div>

        <div>
          <label className={label}>Parâmetros adicionais</label>
          <textarea
            className={input}
            rows={4}
            placeholder="Ex.: [TipoPinPad=ANDROID_BT];[ParmsClient=...]"
            value={channelSettings.tefSitefParametrosAdicionais}
            onChange={(e) =>
              setChannelSettings((prev) => ({ ...prev, tefSitefParametrosAdicionais: e.target.value }))
            }
          />
        </div>

        <div className="rounded-lg bg-blue-50 border border-blue-200 px-4 py-3 text-sm text-blue-800">
          Dica operacional: primeiro salve a configuração. Em seguida, use o teste para validar se o backend consegue carregar a DLL e iniciar a comunicação com o SiTef.
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <button
            disabled={methodsSaving}
            onClick={savePaymentChannelSettings}
            className="bg-slate-800 text-white px-4 py-2 rounded-lg hover:bg-slate-900 disabled:opacity-60 text-sm font-semibold"
          >
            {methodsSaving ? 'Salvando...' : 'Salvar configuração SiTef'}
          </button>
          <button
            disabled={sitefTesting}
            onClick={testSitefCommunication}
            className="bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 disabled:opacity-60 text-sm font-semibold"
          >
            {sitefTesting ? 'Testando...' : 'Testar comunicação SiTef'}
          </button>
        </div>
      </section>
      )}

      {activeTab === 'tefAdmin' && (
      <section className={card}>
        <h2 className="text-lg font-semibold text-gray-800">Ações administrativas TEF</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={label}>Transaction ID</label>
            <input
              className={input}
              placeholder="ID da transação"
              value={txId}
              onChange={(e) => setTxId(e.target.value)}
            />
          </div>
          <div>
            <label className={label}>Senha gerencial</label>
            <input
              className={input}
              placeholder="Obrigatoria para cancelamento admin"
              type="password"
              value={managerPass}
              onChange={(e) => setManagerPass(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-2">
          <button disabled={!txId.trim() || processing} onClick={() => postAction('/payment/tef/approve', { transactionId: txId.trim() })} className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 disabled:opacity-60 text-sm font-semibold">
            Aprovar
          </button>
          <button disabled={!txId.trim() || processing} onClick={() => postAction('/payment/tef/decline', { transactionId: txId.trim() })} className="bg-yellow-600 text-white px-4 py-2 rounded-lg hover:bg-yellow-700 disabled:opacity-60 text-sm font-semibold">
            Recusar
          </button>
          <button disabled={!txId.trim() || processing} onClick={() => postAction('/payment/tef/reprint', { transactionId: txId.trim() })} className="bg-indigo-600 text-white px-4 py-2 rounded-lg hover:bg-indigo-700 disabled:opacity-60 text-sm font-semibold">
            Reimprimir
          </button>
          <button disabled={!txId.trim() || !managerPass.trim() || processing} onClick={() => postAction('/payment/tef/admin-cancel', { transactionId: txId.trim(), password: managerPass.trim() })} className="bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 disabled:opacity-60 text-sm font-semibold">
            Cancelamento admin
          </button>
          <button disabled={processing} onClick={closeBatch} className="bg-gray-700 text-white px-4 py-2 rounded-lg hover:bg-gray-800 disabled:opacity-60 text-sm font-semibold">
            Fechar lote
          </button>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-3">
          <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <div>
              <p className="font-semibold text-slate-800">Pendências TEF pós-reinício</p>
              <p className="text-sm text-slate-600">
                Use esta lista para revisar transações que ficaram abertas após queda de energia, encerramento forçado ou reinício do backend.
              </p>
            </div>
            <button
              disabled={loadingRecoveryPending}
              onClick={fetchRecoveryPending}
              className="bg-slate-800 text-white px-4 py-2 rounded-lg hover:bg-slate-900 disabled:opacity-60 text-sm font-semibold"
            >
              {loadingRecoveryPending ? 'Consultando...' : 'Consultar pendências pós-reinício'}
            </button>
          </div>

          {recoveryPending.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="min-w-full text-xs border border-slate-200 rounded-lg overflow-hidden">
                <thead className="bg-slate-100 text-slate-700">
                  <tr>
                    <th className="px-3 py-2 text-left">Transação</th>
                    <th className="px-3 py-2 text-left">Pedido</th>
                    <th className="px-3 py-2 text-right">Valor</th>
                    <th className="px-3 py-2 text-left">Estado</th>
                    <th className="px-3 py-2 text-left">Recuperação</th>
                    <th className="px-3 py-2 text-left">Mensagem</th>
                  </tr>
                </thead>
                <tbody>
                  {recoveryPending.map((item) => (
                    <tr key={item.transactionId} className="border-t border-slate-200">
                      <td className="px-3 py-2 font-mono">{item.transactionId}</td>
                      <td className="px-3 py-2 font-mono">{item.orderId}</td>
                      <td className="px-3 py-2 text-right">R$ {Number(item.amount || 0).toFixed(2)}</td>
                      <td className="px-3 py-2">{item.lifecycleState} / {item.providerStatus}</td>
                      <td className="px-3 py-2">{item.recoveryStatus || '-'}</td>
                      <td className="px-3 py-2 text-slate-600">{item.lastMessage || item.recoveryLastError || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
              Nenhuma pendência pós-reinício encontrada no momento.
            </div>
          )}
        </div>

        <div className="rounded-lg bg-blue-50 border border-blue-200 px-4 py-3 text-sm text-blue-800">
          Boas práticas: valide pendências antes de fechar lote e mantenha senha gerencial restrita à supervisão.
        </div>
      </section>
      )}

      {activeTab === 'conciliacao' && (
      <section className={card}>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <h2 className="text-lg font-semibold text-gray-800">{'Concilia\u00e7\u00e3o financeira'}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full md:w-auto">
            <button
              onClick={fetchReconciliation}
              disabled={reconciliationLoading}
              className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold w-full"
            >
              {reconciliationLoading ? 'Carregando...' : 'Consultar'}
            </button>
            <button
              onClick={exportReconciliationXlsx}
              disabled={reconciliationLoading}
              className="bg-emerald-600 text-white px-4 py-2 rounded-lg hover:bg-emerald-700 disabled:opacity-60 text-sm font-semibold w-full"
            >
              Exportar XLSX
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
          <div>
            <label className={label}>Data inicial</label>
            <input
              className={input}
              type="date"
              value={reconciliationFilters.startDate}
              onChange={(e) =>
                setReconciliationFilters({ ...reconciliationFilters, startDate: e.target.value })
              }
            />
          </div>
          <div>
            <label className={label}>Data final</label>
            <input
              className={input}
              type="date"
              value={reconciliationFilters.endDate}
              onChange={(e) =>
                setReconciliationFilters({ ...reconciliationFilters, endDate: e.target.value })
              }
            />
          </div>
          <div>
            <label className={label}>Método</label>
            <select
              className={input}
              value={reconciliationFilters.method}
              onChange={(e) =>
                setReconciliationFilters({ ...reconciliationFilters, method: e.target.value })
              }
            >
              <option value="">Todos</option>
              <option value="PIX">PIX</option>
              <option value="CREDITO">CRÉDITO</option>
              <option value="DEBITO">DÉBITO</option>
              <option value="DINHEIRO">Dinheiro</option>
            </select>
          </div>
          <div>
            <label className={label}>Status DB</label>
            <input
              className={input}
              placeholder="APPROVED"
              value={reconciliationFilters.status}
              onChange={(e) =>
                setReconciliationFilters({ ...reconciliationFilters, status: e.target.value.toUpperCase() })
              }
            />
          </div>
          <div>
            <label className={label}>Limite</label>
            <input
              className={input}
              type="number"
              min={1}
              max={2000}
              value={reconciliationFilters.limit}
              onChange={(e) =>
                setReconciliationFilters({ ...reconciliationFilters, limit: e.target.value })
              }
            />
          </div>
        </div>

        {reconciliationData && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-sm">
              <div className="rounded-lg border border-gray-200 p-3 bg-gray-50">
                <p className="text-gray-500">Transacoes</p>
                <p className="font-bold text-gray-800">{reconciliationData.totals.count}</p>
              </div>
              <div className="rounded-lg border border-gray-200 p-3 bg-gray-50">
                <p className="text-gray-500">Bruto</p>
                <p className="font-bold text-gray-800">R$ {reconciliationData.totals.grossAmount.toFixed(2)}</p>
              </div>
              <div className="rounded-lg border border-green-200 p-3 bg-green-50">
                <p className="text-green-700">Capturadas</p>
                <p className="font-bold text-green-800">{reconciliationData.totals.matchedCount}</p>
              </div>
              <div className="rounded-lg border border-red-200 p-3 bg-red-50">
                <p className="text-red-700">Divergentes</p>
                <p className="font-bold text-red-800">{reconciliationData.totals.divergentCount}</p>
              </div>
              <div className="rounded-lg border border-yellow-200 p-3 bg-yellow-50">
                <p className="text-yellow-700">Pendentes</p>
                <p className="font-bold text-yellow-800">{reconciliationData.totals.pendingCount}</p>
              </div>
              <div className="rounded-lg border border-orange-200 p-3 bg-orange-50">
                <p className="text-orange-700">Sem referencia</p>
                <p className="font-bold text-orange-800">{reconciliationData.totals.missingReferenceCount}</p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-semibold text-gray-700">Consolidado por lote</p>
              <div className="overflow-x-auto">
                <table className="min-w-full text-xs border border-gray-200 rounded-lg overflow-hidden">
                  <thead className="bg-gray-100 text-gray-700">
                    <tr>
                      <th className="px-3 py-2 text-left">Lote</th>
                      <th className="px-3 py-2 text-right">Qtd</th>
                      <th className="px-3 py-2 text-right">Bruto</th>
                      <th className="px-3 py-2 text-right">Capturadas</th>
                      <th className="px-3 py-2 text-right">Divergentes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reconciliationData.byBatch.map((batch) => (
                      <tr key={batch.batchId} className="border-t border-gray-200">
                        <td className="px-3 py-2 font-mono">{batch.batchId}</td>
                        <td className="px-3 py-2 text-right">{batch.count}</td>
                        <td className="px-3 py-2 text-right">R$ {batch.grossAmount.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right text-green-700 font-semibold">{batch.matchedCount}</td>
                        <td className="px-3 py-2 text-right text-red-700 font-semibold">{batch.divergentCount}</td>
                      </tr>
                    ))}
                    {reconciliationData.byBatch.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-3 py-4 text-center text-gray-500">Sem dados de lote no periodo.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-semibold text-gray-700">Transacoes conciliadas</p>
              <div className="overflow-x-auto">
                <table className="min-w-full text-xs border border-gray-200 rounded-lg overflow-hidden">
                  <thead className="bg-gray-100 text-gray-700">
                    <tr>
                      <th className="px-3 py-2 text-left">Pedido</th>
                      <th className="px-3 py-2 text-left">Método</th>
                      <th className="px-3 py-2 text-right">Valor</th>
                        <th className="px-3 py-2 text-left">NSU/Autorização</th>
                      <th className="px-3 py-2 text-left">Lote</th>
                      <th className="px-3 py-2 text-left">Orquestrador</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reconciliationData.rows.map((row) => (
                      <tr key={row.dbTransactionId} className="border-t border-gray-200">
                        <td className="px-3 py-2 font-mono">{row.orderId.slice(0, 10)}...</td>
                        <td className="px-3 py-2">{getPaymentMethodLabel(row.method)}</td>
                        <td className="px-3 py-2 text-right">R$ {row.amount.toFixed(2)}</td>
                        <td className="px-3 py-2 font-mono">{row.authorizationCode || row.nsu || '-'}</td>
                        <td className="px-3 py-2 font-mono">{row.batchId}</td>
                        <td className="px-3 py-2">
                          <span className={`px-2 py-1 rounded text-[11px] font-semibold ${
                            row.reconciliationStatus === 'MATCHED_CAPTURED'
                              ? 'bg-green-100 text-green-800'
                              : row.reconciliationStatus === 'DIVERGENT_FAILED'
                              ? 'bg-red-100 text-red-800'
                              : row.reconciliationStatus === 'PENDING'
                              ? 'bg-yellow-100 text-yellow-800'
                              : 'bg-gray-100 text-gray-700'
                          }`}>
                            {row.reconciliationStatus}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {reconciliationData.rows.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-3 py-4 text-center text-gray-500">Nenhuma transação encontrada.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {!reconciliationData && (
          <div className="rounded-lg bg-blue-50 border border-blue-200 px-4 py-3 text-sm text-blue-800">
            Use os filtros e clique em Consultar para carregar consolidacao por lote, NSU e autorizacao.
          </div>
        )}
      </section>
      )}

      {activeTab === 'metodos' && (
      <section className={card}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-gray-800">{'Esp\u00e9cies de pagamento por canal'}</h2>
          <button
            onClick={savePaymentChannelSettings}
            disabled={methodsSaving || methodsLoading}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 disabled:opacity-60 text-sm font-semibold"
          >
            {methodsSaving ? 'Salvando...' : 'Salvar configuração'}
          </button>
        </div>

        <p className="text-sm text-gray-600">
          Defina quais formas de pagamento ficam disponíveis no PDV e no site público.
        </p>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => applyMethodPreset('recommended')}
            className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
          >
            Padrão recomendado
          </button>
          <button
            type="button"
            onClick={() => applyMethodPreset('pix_cards')}
            className="rounded-lg border border-blue-300 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
          >
            PIX + Cartões
          </button>
          <button
            type="button"
            onClick={() => applyMethodPreset('pix_only')}
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Somente PIX
          </button>
          <button
            type="button"
            onClick={() => applyMethodPreset('high_season')}
            className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-700 hover:bg-amber-100"
          >
            Todos PDV / Site sem dinheiro
          </button>
        </div>

        {methodsLoading ? (
          <div className="rounded-lg border border-gray-200 bg-gray-50 px-4 py-3 text-sm text-gray-600">Carregando configuracoes...</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-800">PDV Bilheteria</h3>
              {paymentMethodOptions.map((method) => (
                <label key={`pdv-${method.value}`} className="flex items-center gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={channelSettings.pdvPaymentMethodsEnabled.includes(method.value)}
                    onChange={() => toggleMethod('pdvPaymentMethodsEnabled', method.value)}
                  />
                  {method.label}
                </label>
              ))}
            </div>

            <div className="rounded-xl border border-cyan-200 bg-cyan-50 p-4 space-y-3">
              <h3 className="text-sm font-bold text-slate-800">Site publico</h3>
              <label className="flex items-start gap-2 rounded-lg border border-cyan-300 bg-white/80 p-3 text-sm text-slate-700">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={Boolean(channelSettings.siteCardEnableDebit)}
                  onChange={(e) =>
                    setChannelSettings((prev) => {
                      const enabled = e.target.checked;
                      const nextMethods = enabled
                        ? prev.sitePaymentMethodsEnabled
                        : prev.sitePaymentMethodsEnabled.filter((m) => m !== 'DEBITO');
                      return {
                        ...prev,
                        siteCardEnableDebit: enabled,
                        sitePaymentMethodsEnabled: nextMethods,
                      };
                    })
                  }
                />
                <span>
                  <strong>Mostrar débito no site público</strong>
                  <span className="block text-xs text-slate-500">
                    Recomendado manter desligado até conclusão/homologação total do 3DS.
                  </span>
                </span>
              </label>
              {paymentMethodOptions
                .filter((method) => method.value !== 'DINHEIRO')
                .map((method) => (
                  <label key={`site-${method.value}`} className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={channelSettings.sitePaymentMethodsEnabled.includes(method.value)}
                      disabled={method.value === 'DEBITO' && !channelSettings.siteCardEnableDebit}
                      onChange={() => toggleMethod('sitePaymentMethodsEnabled', method.value)}
                    />
                    {method.label}
                  </label>
                ))}
            </div>
          </div>
        )}

        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 space-y-3">
          <h3 className="text-sm font-bold text-slate-800">Impressao automatica no fechamento da venda (PDV)</h3>
          <p className="text-xs text-slate-600">
            Define o que sera impresso ao finalizar a venda.
          </p>
          <div className="space-y-2 text-sm text-slate-700">
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="pdvPrintMode"
                checked={channelSettings.pdvPrintMode === 'BOTH'}
                onChange={() => setChannelSettings((prev) => ({ ...prev, pdvPrintMode: 'BOTH' }))}
              />
              Ingresso + comprovante (recomendado)
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="pdvPrintMode"
                checked={channelSettings.pdvPrintMode === 'TICKETS_ONLY'}
                onChange={() => setChannelSettings((prev) => ({ ...prev, pdvPrintMode: 'TICKETS_ONLY' }))}
              />
              Somente ingressos
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="pdvPrintMode"
                checked={channelSettings.pdvPrintMode === 'RECEIPT_ONLY'}
                onChange={() => setChannelSettings((prev) => ({ ...prev, pdvPrintMode: 'RECEIPT_ONLY' }))}
              />
              Somente comprovante
            </label>
          </div>
          <div className="pt-2">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Quantidade de vias do ingresso
            </label>
            <input
              type="number"
              min={1}
              max={5}
              value={channelSettings.pdvTicketCopies}
              onChange={(e) =>
                setChannelSettings((prev) => ({
                  ...prev,
                  pdvTicketCopies: Math.min(5, Math.max(1, Math.floor(Number(e.target.value || 1)))),
                }))
              }
              className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>
          <div className="pt-1">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Quantidade de vias do comprovante de pagamento
            </label>
            <input
              type="number"
              min={1}
              max={5}
              value={channelSettings.pdvReceiptCopies}
              onChange={(e) =>
                setChannelSettings((prev) => ({
                  ...prev,
                  pdvReceiptCopies: Math.min(5, Math.max(1, Math.floor(Number(e.target.value || 1)))),
                }))
              }
              className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 pt-1 md:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Vias do comprovante PIX
              </label>
              <input
                type="number"
                min={1}
                max={5}
                value={channelSettings.pdvPixReceiptCopies}
                onChange={(e) =>
                  setChannelSettings((prev) => ({
                    ...prev,
                    pdvPixReceiptCopies: Math.min(5, Math.max(1, Math.floor(Number(e.target.value || 2)))),
                  }))
                }
                className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Vias TEF (Crédito/Débito)
              </label>
              <input
                type="number"
                min={1}
                max={5}
                value={channelSettings.pdvTefReceiptCopies}
                onChange={(e) =>
                  setChannelSettings((prev) => ({
                    ...prev,
                    pdvTefReceiptCopies: Math.min(5, Math.max(1, Math.floor(Number(e.target.value || 2)))),
                  }))
                }
                className="w-28 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
            <label className="flex items-center gap-2 text-sm font-semibold text-amber-900">
              <input
                type="checkbox"
                checked={channelSettings.pdvAllowSingleElectronicCopy}
                onChange={(e) =>
                  setChannelSettings((prev) => ({
                    ...prev,
                    pdvAllowSingleElectronicCopy: e.target.checked,
                  }))
                }
              />
              Permitir 1 via em comprovante eletrônico (somente admin)
            </label>
            <p className="mt-1 text-xs text-amber-800">
              Recomendado manter desativado para garantir mínimo de 2 vias (estabelecimento e cliente) em PIX/TEF.
            </p>
          </div>
          <div className="pt-1">
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tamanho da fonte do comprovante
            </label>
            <select
              value={channelSettings.pdvReceiptFontSize}
              onChange={(e) =>
                setChannelSettings((prev) => ({
                  ...prev,
                  pdvReceiptFontSize:
                    e.target.value === 'NORMAL' || e.target.value === 'XLARGE'
                      ? e.target.value
                      : 'LARGE',
                }))
              }
              className="w-56 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="NORMAL">Normal</option>
              <option value="LARGE">Grande (recomendado)</option>
              <option value="XLARGE">Extra grande</option>
            </select>
          </div>
          <div className="rounded-lg border border-slate-300 bg-white p-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Preview do comprovante
            </p>
            <pre
              className="overflow-auto whitespace-pre-wrap font-bold text-slate-900"
              style={{
                fontFamily: '"Courier New", monospace',
                fontSize:
                  channelSettings.pdvReceiptFontSize === 'NORMAL'
                    ? '15px'
                    : channelSettings.pdvReceiptFontSize === 'XLARGE'
                      ? '19px'
                      : '17px',
                lineHeight:
                  channelSettings.pdvReceiptFontSize === 'NORMAL'
                    ? 1.3
                    : channelSettings.pdvReceiptFontSize === 'XLARGE'
                      ? 1.45
                      : 1.4,
              }}
            >
{`********************************
*** VIA CLIENTE ***
*** COMPROVANTE OPERACIONAL ***
********************************
Pedido: #ABC123
Método: CRÉDITO
Valor: R$ 70,00
Status: APROVADO
--------------------------------
PICOTE AQUI`}
            </pre>
          </div>
          <div className="mt-2 rounded-lg border border-emerald-300 bg-emerald-50 p-3">
            <label className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
              <input
                type="checkbox"
                checked={channelSettings.pdvTefReceiptCompact}
                onChange={(e) =>
                  setChannelSettings((prev) => ({
                    ...prev,
                    pdvTefReceiptCompact: e.target.checked,
                  }))
                }
              />
              Comprovante TEF resumido
            </label>
            <p className="mt-1 text-xs text-emerald-800">
              Ativado: imprime apenas dados essenciais do cartão. Desativado: imprime comprovante completo.
            </p>
          </div>
          <div className="mt-2 rounded-lg border border-cyan-300 bg-cyan-50 p-3">
            <label className="flex items-center gap-2 text-sm font-semibold text-cyan-900">
              <input
                type="checkbox"
                checked={channelSettings.pdvTicketSeparateJobs}
                onChange={(e) =>
                  setChannelSettings((prev) => ({
                    ...prev,
                    pdvTicketSeparateJobs: e.target.checked,
                  }))
                }
              />
              Modo guilhotina: cortar ingresso por ingresso
            </label>
            <p className="mt-1 text-xs text-cyan-800">
              Ativado: envia 1 ingresso por trabalho de impressão (ideal para corte automático).
            </p>
          </div>
        </div>
      </section>
      )}
    </div>
  );
}








