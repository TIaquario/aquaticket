import { FastifyInstance } from 'fastify';
import fs from 'fs';
import path from 'path';
import tls from 'tls';
import { pipeline } from 'stream/promises';
import { authenticateToken, requireAdmin } from '../middleware/auth';
import { SettingsService } from '../services/SettingsService';
import { AuditTrailService } from '../services/AuditTrailService';
import { PublicSiteThemeService } from '../services/PublicSiteThemeService';
import { PublicSiteThemeAnalyticsService } from '../services/PublicSiteThemeAnalyticsService';
import {
  applyCliSitefOperationalSettings,
  getCliSitefRuntimeInfo,
  getCliSitefService,
} from '../services/payment/CliSitefService';
import {
  applySmartTefOperationalSettings,
  clearSmartTefLocalLogs,
  getSmartTefLocalLogs,
  getSmartTefRuntimeInfo,
} from '../services/payment/SmartTefProvider';
import {
  applyPlugPagBridgeOperationalSettings,
  getPlugPagBridgeRuntimeInfo,
} from '../services/payment/PlugPagBridgeTefProvider';
import { applyPixOperationalSettings } from '../services/payment/PaymentService';
import { BradescoPixProvider } from '../services/payment/BradescoPixProvider';

export async function settingsRoutes(server: FastifyInstance) {
  const getUserAgent = (request: any): string | null => {
    const raw = request?.headers?.['user-agent'];
    return Array.isArray(raw) ? raw.join('; ') : raw || null;
  };

  const audit = async (
    request: any,
    action: string,
    status: 'SUCCESS' | 'FAILURE',
    details?: unknown
  ) => {
    try {
      await AuditTrailService.log({
        userId: request?.user?.userId || null,
        userEmail: request?.user?.email || null,
        userRole: request?.user?.role || null,
        action,
        entityType: 'SYSTEM_SETTINGS',
        status,
        details: details || {},
        ipAddress: request?.ip || null,
        userAgent: getUserAgent(request),
      });
    } catch (error) {
      server.log.error({ error, action }, 'Falha ao registrar auditoria de configuracoes');
    }
  };

  server.get('/api/settings/company', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (_request, reply) => {
    try {
      const settings = await SettingsService.getCompanySettings();

      if (!settings) {
        return reply.send({});
      }

      return reply.send(settings);
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao buscar configuracoes' });
    }
  });

  server.post('/api/settings/company', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (request, reply) => {
    try {
      const settings = await SettingsService.saveCompanySettings(request.body as any);
      await audit(request, 'SETTINGS_COMPANY_SAVE', 'SUCCESS');
      return reply.send(settings);
    } catch (error) {
      await audit(request, 'SETTINGS_COMPANY_SAVE', 'FAILURE', { error: (error as Error).message });
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao salvar configuracoes' });
    }
  });

  server.get('/api/settings/fiscal', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (_request, reply) => {
    try {
      const settings = await SettingsService.getFiscalSettings();

      if (settings) {
        return reply.send({
          ...settings,
          nfeCertificate: settings.nfeCertificate ? '***' : null,
          nfeCertificatePass: settings.nfeCertificatePass ? '***' : null,
          nfceCsc: settings.nfceCsc ? '***' : null,
        });
      }

      return reply.send(settings);
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao buscar configuracoes fiscais' });
    }
  });

  server.post('/api/settings/fiscal', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (request, reply) => {
    try {
      const settings = await SettingsService.saveFiscalSettings(request.body as any);
      await audit(request, 'SETTINGS_FISCAL_SAVE', 'SUCCESS');
      return reply.send(settings);
    } catch (error) {
      await audit(request, 'SETTINGS_FISCAL_SAVE', 'FAILURE', { error: (error as Error).message });
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao salvar configuracoes fiscais' });
    }
  });

  server.post('/api/settings/fiscal/validate-certificate', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (request, reply) => {
    try {
      const { certificate, password } = request.body as any;

      if (!certificate || !password) {
        return reply.status(400).send({ error: 'Certificado e senha sao obrigatorios' });
      }

      const validation = await SettingsService.validateCertificate(certificate, password);
      return reply.send(validation);
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao validar certificado' });
    }
  });

  server.get('/api/settings/operational', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (_request, reply) => {
    try {
      const settings = await SettingsService.getOperationalSettings();
      return reply.send(settings);
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao buscar configuracoes operacionais' });
    }
  });

  server.post('/api/settings/operational', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (request, reply) => {
    try {
      const settings = await SettingsService.saveOperationalSettings(request.body as any);
      applyCliSitefOperationalSettings(settings as Record<string, unknown>);
      applySmartTefOperationalSettings(settings as Record<string, unknown>);
      applyPlugPagBridgeOperationalSettings(settings as Record<string, unknown>);
      applyPixOperationalSettings(settings as Record<string, unknown>);
      await audit(request, 'SETTINGS_OPERATIONAL_SAVE', 'SUCCESS');
      return reply.send(settings);
    } catch (error) {
      await audit(request, 'SETTINGS_OPERATIONAL_SAVE', 'FAILURE', { error: (error as Error).message });
      server.log.error(error);
      return reply.status(500).send({
        error: 'Erro ao salvar configuracoes operacionais',
        message: (error as Error).message || 'Erro interno sem detalhes',
      });
    }
  });

  server.post('/api/settings/operational/tef/sitef/test', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (_request, reply) => {
    try {
      const settings = await SettingsService.getOperationalSettings();
      applyCliSitefOperationalSettings(settings as Record<string, unknown>);
      const runtime = getCliSitefRuntimeInfo();

      if ((runtime.mode || '').trim().toLowerCase() === 'mock') {
        return reply.send({
          success: true,
          mode: runtime.mode,
          usingOverride: runtime.usingOverride,
          config: runtime.config,
          message: 'CliSiTef está em modo mock. Ajuste CLISITEF_MODE=real para validar a comunicação real com o SiTef.',
        });
      }

      const cliSitef = getCliSitefService();
      await cliSitef.configurar();

      return reply.send({
        success: true,
        mode: runtime.mode,
        usingOverride: runtime.usingOverride,
        config: runtime.config,
        message: 'Configuração validada. DLL carregada e comunicação inicial com o SiTef concluída.',
      });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({
        success: false,
        error: 'Falha no teste de comunicação com o SiTef',
        message: (error as Error).message,
      });
    }
  });

  server.post('/api/settings/operational/tef/smarttef/test', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (_request, reply) => {
    try {
      const settings = await SettingsService.getOperationalSettings();
      applySmartTefOperationalSettings(settings as Record<string, unknown>);
      const runtime = getSmartTefRuntimeInfo();

      if (!runtime.config.apiBaseUrl || !runtime.config.apiToken) {
        return reply.status(400).send({
          success: false,
          error: 'Configuração incompleta do Smart TEF',
          message: 'Preencha URL base e token antes de testar a integração Smart TEF.',
        });
      }

      return reply.send({
        success: true,
        usingOverride: runtime.usingOverride,
        config: {
          apiBaseUrl: runtime.config.apiBaseUrl,
          timeoutMs: runtime.config.timeoutMs,
          defaultTargetMode: runtime.config.defaultTargetMode,
          defaultTargetValue: runtime.config.defaultTargetValue || null,
          tokenConfigured: Boolean(runtime.config.apiToken),
        },
        message:
          'Configuração Smart TEF carregada com sucesso. A chamada real à API será ativada assim que os endpoints oficiais forem conectados.',
      });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({
        success: false,
        error: 'Falha ao validar a configuração Smart TEF',
        message: (error as Error).message,
      });
    }
  });

  server.get('/api/settings/operational/tef/smarttef/runtime', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (_request, reply) => {
    try {
      const settings = await SettingsService.getOperationalSettings();
      applySmartTefOperationalSettings(settings as Record<string, unknown>);
      const runtime = getSmartTefRuntimeInfo();

      return reply.send({
        success: true,
        providerReady: runtime.providerReady,
        usingOverride: runtime.usingOverride,
        config: runtime.summary,
        monitor: {
          status: runtime.providerReady ? 'READY' : 'INCOMPLETE',
          statusLabel: runtime.providerReady ? 'Pronto para integração' : 'Configuração incompleta',
          logMode: 'LOCAL_ONLY',
          lastRuntimeSyncAt: new Date().toISOString(),
          notes: runtime.providerReady
            ? [
                'A configuração base do Smart TEF já está carregada no backend.',
                'Os logs reais de transação aparecerão quando os endpoints oficiais forem conectados.',
              ]
            : [
                'Preencha URL base e token para preparar o provider.',
                'Quando a API oficial estiver conectada, este monitor mostrará trilha local de chamadas e status.',
              ],
        },
      });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({
        success: false,
        error: 'Falha ao carregar o monitor Smart TEF',
        message: (error as Error).message,
      });
    }
  });

  server.post('/api/settings/operational/tef/plugpag/test', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (_request, reply) => {
    try {
      const settings = await SettingsService.getOperationalSettings();
      applyPlugPagBridgeOperationalSettings(settings as Record<string, unknown>);
      const runtime = getPlugPagBridgeRuntimeInfo();

      if (!runtime.config.baseUrl) {
        return reply.status(400).send({
          success: false,
          error: 'Configuração incompleta da bridge PlugPag',
          message: 'Preencha a URL base da bridge PlugPag Windows antes de testar.',
        });
      }

      return reply.send({
        success: true,
        usingOverride: runtime.usingOverride,
        providerReady: runtime.providerReady,
        config: runtime.config,
        message: 'Configuração da bridge PlugPag carregada com sucesso. O próximo passo é validar o endpoint /health da bridge local.',
      });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({
        success: false,
        error: 'Falha ao validar a bridge PlugPag',
        message: (error as Error).message,
      });
    }
  });

  server.post('/api/settings/operational/tef/plugpag/diagnostics', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (_request, reply) => {
    try {
      const settings = await SettingsService.getOperationalSettings();
      applyPlugPagBridgeOperationalSettings(settings as Record<string, unknown>);
      const runtime = getPlugPagBridgeRuntimeInfo();

      if (!runtime.config.baseUrl) {
        return reply.status(400).send({
          success: false,
          error: 'Configuração incompleta da bridge PlugPag',
          message: 'Preencha a URL base da bridge PlugPag Windows antes de executar o diagnóstico.',
        });
      }

      const healthResponse = await fetch(`${runtime.config.baseUrl}/health`);
      const healthData = await healthResponse.json().catch(() => null);
      if (!healthResponse.ok) {
        return reply.status(502).send({
          success: false,
          error: 'Bridge PlugPag indisponível',
          message: 'A bridge local não respondeu ao endpoint /health.',
          health: healthData,
        });
      }

      const diagnosticsResponse = await fetch(`${runtime.config.baseUrl}/sdk/diagnostics`, {
        method: 'POST',
      });
      const diagnosticsData = await diagnosticsResponse.json().catch(() => null);

      return reply.status(diagnosticsResponse.ok ? 200 : 400).send({
        success: diagnosticsResponse.ok,
        message: diagnosticsResponse.ok
          ? 'Diagnóstico da bridge PlugPag executado.'
          : 'O diagnóstico encontrou pendências na máquina do caixa.',
        config: runtime.config,
        health: healthData,
        diagnostics: diagnosticsData,
      });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({
        success: false,
        error: 'Falha ao executar diagnóstico da bridge PlugPag',
        message: (error as Error).message,
      });
    }
  });

  server.post('/api/settings/operational/pix/test', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (_request, reply) => {
    try {
      const settings = await SettingsService.getOperationalSettings() as Record<string, unknown>;
      const pixMode = String(settings.pixMode || 'mock').trim().toLowerCase();
      const pixProvider = String(settings.pixProvider || 'mock').trim().toLowerCase();

      if (pixMode !== 'real') {
        return reply.send({
          success: true,
          mode: pixMode,
          provider: pixProvider,
          message: 'PIX em modo mock. Ajuste para modo real para validar conexão com banco.',
        });
      }

      if (pixProvider !== 'bradesco') {
        return reply.status(400).send({
          success: false,
          error: 'Provedor PIX real não suportado neste teste automático.',
          message: `Provedor atual: ${pixProvider}.`,
        });
      }

      const required = [
        ['bradescoPixBaseUrl', 'BRADESCO_PIX_BASE_URL'],
        ['bradescoPixOauthUrl', 'BRADESCO_PIX_OAUTH_URL'],
        ['bradescoPixClientId', 'BRADESCO_PIX_CLIENT_ID'],
        ['bradescoPixClientSecret', 'BRADESCO_PIX_CLIENT_SECRET'],
        ['bradescoPixKey', 'BRADESCO_PIX_KEY'],
      ] as const;
      const missing = required
        .filter(([key]) => !String(settings[key] || '').trim())
        .map(([, envName]) => envName);

      if (missing.length) {
        return reply.status(400).send({
          success: false,
          error: 'Configuração PIX incompleta.',
          message: `Campos obrigatórios ausentes: ${missing.join(', ')}`,
        });
      }

      process.env.PIX_MODE = 'real';
      process.env.PIX_PROVIDER = 'bradesco';
      process.env.BRADESCO_PIX_BASE_URL = String(settings.bradescoPixBaseUrl || '').trim();
      process.env.BRADESCO_PIX_OAUTH_URL = String(settings.bradescoPixOauthUrl || '').trim();
      process.env.BRADESCO_PIX_CLIENT_ID = String(settings.bradescoPixClientId || '').trim();
      process.env.BRADESCO_PIX_CLIENT_SECRET = String(settings.bradescoPixClientSecret || '').trim();
      process.env.BRADESCO_PIX_KEY = String(settings.bradescoPixKey || '').trim();
      process.env.BRADESCO_PIX_SCOPE = String(settings.bradescoPixScope || 'cob.write cob.read').trim();
      process.env.BRADESCO_PIX_DEVELOPMENT_KEY = String(settings.bradescoPixDevelopmentKey || '').trim();
      process.env.BRADESCO_PIX_CERT_PATH = String(settings.bradescoPixCertPath || '').trim();
      process.env.BRADESCO_PIX_KEY_PATH = String(settings.bradescoPixKeyPath || '').trim();
      process.env.BRADESCO_PIX_PFX_PATH = String(settings.bradescoPixPfxPath || '').trim();
      process.env.BRADESCO_PIX_PFX_PASSPHRASE = String(settings.bradescoPixPfxPassphrase || '').trim();
      process.env.BRADESCO_PIX_TIMEOUT_MS = String(settings.bradescoPixTimeoutMs || 15000).trim();
      process.env.PIX_WEBHOOK_SECRET = String(settings.pixWebhookSecret || '').trim();

      // Validação estrutural de configuração (constructor lança erro se incompleto)
      // Não executa transação financeira real neste teste.
      const provider = new BradescoPixProvider();
      if (!provider) {
        throw new Error('Falha ao inicializar provider PIX.');
      }

      return reply.send({
        success: true,
        mode: pixMode,
        provider: pixProvider,
        message:
          'Configuração PIX validada. Reinicie o backend para aplicar no fluxo principal de pagamentos.',
        requiresRestart: true,
      });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({
        success: false,
        error: 'Falha ao validar configuração PIX',
        message: (error as Error).message,
      });
    }
  });

  server.post('/api/settings/operational/pix/certificate/upload', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (request, reply) => {
    try {
      const reqAny = request as any;
      if (typeof reqAny.file !== 'function') {
        return reply.status(500).send({ error: 'Upload de arquivo nao habilitado no servidor' });
      }

      const kindRaw = String((request.query as any)?.kind || '').trim().toLowerCase();
      const kind = kindRaw === 'pfx' || kindRaw === 'cert' || kindRaw === 'key' ? kindRaw : '';
      if (!kind) {
        return reply.status(400).send({ error: 'Parametro kind invalido. Use: pfx, cert ou key.' });
      }

      const upload = await reqAny.file({
        limits: {
          fileSize: 10 * 1024 * 1024,
        },
      });
      if (!upload) {
        return reply.status(400).send({ error: 'Arquivo nao enviado.' });
      }

      const originalName = String(upload.filename || '').trim();
      const ext = path.extname(originalName).toLowerCase();
      const allowedByKind: Record<string, string[]> = {
        pfx: ['.pfx', '.p12'],
        cert: ['.pem', '.crt', '.cer'],
        key: ['.pem', '.key'],
      };
      const allowed = allowedByKind[kind] || [];
      if (!allowed.includes(ext)) {
        return reply.status(400).send({
          error: `Extensao invalida para ${kind}. Permitidas: ${allowed.join(', ')}`,
        });
      }

      const safeBase = path.basename(originalName, ext).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100) || 'certificado';
      const targetDir = path.join(process.cwd(), 'uploads', 'pix-certificates');
      await fs.promises.mkdir(targetDir, { recursive: true });
      const filename = `${Date.now()}_${kind}_${safeBase}${ext}`;
      const targetPath = path.join(targetDir, filename);

      await pipeline(upload.file, fs.createWriteStream(targetPath));

      return reply.send({
        success: true,
        kind,
        filename,
        path: targetPath,
      });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao fazer upload do certificado PIX', message: (error as Error).message });
    }
  });

  server.post('/api/settings/operational/nfse/certificate/upload', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (request, reply) => {
    try {
      const reqAny = request as any;
      if (typeof reqAny.file !== 'function') {
        return reply.status(500).send({ error: 'Upload de arquivo nao habilitado no servidor' });
      }

      const kindRaw = String((request.query as any)?.kind || '').trim().toLowerCase();
      const kind = kindRaw === 'pfx' || kindRaw === 'cert' || kindRaw === 'key' ? kindRaw : '';
      if (!kind) {
        return reply.status(400).send({ error: 'Parametro kind invalido. Use: pfx, cert ou key.' });
      }

      const upload = await reqAny.file({
        limits: {
          fileSize: 10 * 1024 * 1024,
        },
      });
      if (!upload) {
        return reply.status(400).send({ error: 'Arquivo nao enviado.' });
      }

      const originalName = String(upload.filename || '').trim();
      const ext = path.extname(originalName).toLowerCase();
      const allowedByKind: Record<string, string[]> = {
        pfx: ['.pfx', '.p12'],
        cert: ['.pem', '.crt', '.cer'],
        key: ['.pem', '.key'],
      };
      const allowed = allowedByKind[kind] || [];
      if (!allowed.includes(ext)) {
        return reply.status(400).send({
          error: `Extensao invalida para ${kind}. Permitidas: ${allowed.join(', ')}`,
        });
      }

      const safeBase = path.basename(originalName, ext).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100) || 'certificado';
      const targetDir = path.join(process.cwd(), 'uploads', 'nfse-certificates');
      await fs.promises.mkdir(targetDir, { recursive: true });
      const filename = `${Date.now()}_${kind}_${safeBase}${ext}`;
      const targetPath = path.join(targetDir, filename);

      await pipeline(upload.file, fs.createWriteStream(targetPath));

      return reply.send({
        success: true,
        kind,
        filename,
        path: targetPath,
      });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao fazer upload do certificado NFS-e', message: (error as Error).message });
    }
  });

  server.post('/api/settings/operational/pix/certificate/inspect', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (_request, reply) => {
    try {
      const settings = await SettingsService.getOperationalSettings() as Record<string, unknown>;
      const pfxPath = String(settings.bradescoPixPfxPath || '').trim();
      const pfxPassphrase = String(settings.bradescoPixPfxPassphrase || '').trim();
      const certPath = String(settings.bradescoPixCertPath || '').trim();
      const keyPath = String(settings.bradescoPixKeyPath || '').trim();

      if (pfxPath) {
        if (!fs.existsSync(pfxPath)) {
          return reply.status(400).send({
            success: false,
            mode: 'pfx',
            error: 'Arquivo PFX não encontrado',
            message: `Caminho inexistente: ${pfxPath}`,
          });
        }
        const pfxBuffer = await fs.promises.readFile(pfxPath);
        try {
          tls.createSecureContext({
            pfx: pfxBuffer,
            passphrase: pfxPassphrase || undefined,
          });
        } catch (error) {
          return reply.status(400).send({
            success: false,
            mode: 'pfx',
            error: 'PFX inválido/incompatível',
            message: (error as Error).message,
          });
        }
        return reply.send({
          success: true,
          mode: 'pfx',
          message: 'PFX carregado com sucesso pelo runtime TLS.',
          path: pfxPath,
        });
      }

      if (!certPath || !keyPath) {
        return reply.status(400).send({
          success: false,
          mode: 'cert-key',
          error: 'Configuração incompleta',
          message: 'Informe PFX Path ou o par Cert Path + Key Path.',
        });
      }
      if (!fs.existsSync(certPath) || !fs.existsSync(keyPath)) {
        return reply.status(400).send({
          success: false,
          mode: 'cert-key',
          error: 'Arquivo de certificado/chave não encontrado',
          message: `Verifique os caminhos: cert=${certPath} key=${keyPath}`,
        });
      }
      const certBuffer = await fs.promises.readFile(certPath);
      const keyBuffer = await fs.promises.readFile(keyPath);
      try {
        tls.createSecureContext({
          cert: certBuffer,
          key: keyBuffer,
        });
      } catch (error) {
        return reply.status(400).send({
          success: false,
          mode: 'cert-key',
          error: 'Par CRT/KEY inválido/incompatível',
          message: (error as Error).message,
        });
      }
      return reply.send({
        success: true,
        mode: 'cert-key',
        message: 'Certificado e chave carregados com sucesso pelo runtime TLS.',
        certPath,
        keyPath,
      });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({
        success: false,
        error: 'Erro ao inspecionar certificado PIX',
        message: (error as Error).message,
      });
    }
  });

  server.get('/api/settings/operational/tef/smarttef/logs', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (_request, reply) => {
    try {
      return reply.send({
        success: true,
        items: getSmartTefLocalLogs(),
      });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({
        success: false,
        error: 'Falha ao carregar o histórico Smart TEF',
        message: (error as Error).message,
      });
    }
  });

  server.delete('/api/settings/operational/tef/smarttef/logs', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (_request, reply) => {
    try {
      clearSmartTefLocalLogs();
      return reply.send({
        success: true,
        message: 'Histórico local do Smart TEF limpo com sucesso.',
      });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({
        success: false,
        error: 'Falha ao limpar o histórico Smart TEF',
        message: (error as Error).message,
      });
    }
  });

  server.get('/api/settings/company/print', {
    preHandler: [authenticateToken],
  }, async (_request, reply) => {
    try {
      const settings = await SettingsService.getCompanySettings();
      if (!settings) {
        return reply.send({});
      }
      return reply.send({
        tradeName: settings.tradeName || null,
        legalName: settings.legalName || null,
        document: settings.document || null,
        logoUrl: settings.logoUrl || null,
        street: settings.street || null,
        number: settings.number || null,
        neighborhood: settings.neighborhood || null,
        city: settings.city || null,
        state: settings.state || null,
        phone: settings.phone || null,
        email: settings.email || null,
      });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao buscar configuracoes para impressao' });
    }
  });

  server.get('/api/settings/public-site-theme', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (_request, reply) => {
    try {
      const theme = await PublicSiteThemeService.getTheme();
      return reply.send(theme);
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao buscar tema do site publico' });
    }
  });

  server.get('/api/settings/public-site-theme/public', async (_request, reply) => {
    try {
      const theme = await PublicSiteThemeService.getTheme();
      return reply.send(theme);
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao buscar tema público para a tela do comprador' });
    }
  });

  server.post('/api/settings/public-site-theme', {
    preHandler: [authenticateToken, requireAdmin],
    bodyLimit: 40 * 1024 * 1024,
  }, async (request, reply) => {
    try {
      const theme = await PublicSiteThemeService.saveTheme(request.body as any);
      await audit(request, 'SETTINGS_PUBLIC_SITE_THEME_SAVE', 'SUCCESS');
      return reply.send(theme);
    } catch (error) {
      await audit(request, 'SETTINGS_PUBLIC_SITE_THEME_SAVE', 'FAILURE', { error: (error as Error).message });
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao salvar tema do site publico' });
    }
  });

  server.post('/api/settings/public-site-theme/upload-video', {
    preHandler: [authenticateToken, requireAdmin],
    bodyLimit: 220 * 1024 * 1024,
  }, async (request, reply) => {
    try {
      const reqAny = request as any;
      if (typeof reqAny.file !== 'function') {
        return reply.status(500).send({ error: 'Upload de arquivo nao habilitado no servidor' });
      }

      const upload = await reqAny.file({
        limits: { fileSize: 200 * 1024 * 1024, files: 1 },
      });

      if (!upload) {
        return reply.status(400).send({ error: 'Arquivo de video nao enviado' });
      }

      const allowedMimeToExt: Record<string, string> = {
        'video/mp4': '.mp4',
        'video/webm': '.webm',
        'video/ogg': '.ogg',
        'video/quicktime': '.mov',
      };

      const rawMime = String(upload.mimetype || '').toLowerCase();
      const rawFilename = String(upload.filename || '').trim();
      const extFromName = path.extname(rawFilename).toLowerCase();
      const ext = allowedMimeToExt[rawMime] || extFromName;
      const allowedExt = new Set(['.mp4', '.webm', '.ogg', '.mov']);

      if (!allowedExt.has(ext)) {
        return reply.status(400).send({ error: 'Formato de video invalido. Use MP4, WEBM, OGG ou MOV.' });
      }

      const baseName = path.basename(rawFilename, path.extname(rawFilename));
      const safeBase = baseName
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9-_]+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '')
        .toLowerCase() || 'hero-video';

      const fileName = `${Date.now()}-${safeBase}${ext}`;
      const videosDir = path.join(process.cwd(), 'site-publico', 'public', 'videos');
      await fs.promises.mkdir(videosDir, { recursive: true });

      const targetPath = path.join(videosDir, fileName);
      await pipeline(upload.file, fs.createWriteStream(targetPath));
      const stat = await fs.promises.stat(targetPath);

      const payload = {
        url: `/videos/${fileName}`,
        fileName,
        sizeBytes: stat.size,
        mimeType: rawMime || null,
      };

      await audit(request, 'SETTINGS_PUBLIC_SITE_THEME_UPLOAD_VIDEO', 'SUCCESS', payload);
      return reply.send(payload);
    } catch (error) {
      await audit(request, 'SETTINGS_PUBLIC_SITE_THEME_UPLOAD_VIDEO', 'FAILURE', { error: (error as Error).message });
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao fazer upload do video do site publico' });
    }
  });

  server.get('/api/settings/public-site-theme/history', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (_request, reply) => {
    try {
      const versions = await PublicSiteThemeService.listVersions(40);
      return reply.send({ versions });
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao buscar historico de temas' });
    }
  });

  server.post('/api/settings/public-site-theme/restore', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (request, reply) => {
    try {
      const body = request.body as { versionId?: string };
      const versionId = String(body?.versionId || '').trim();
      if (!versionId) {
        return reply.status(400).send({ error: 'versionId obrigatorio' });
      }
      const theme = await PublicSiteThemeService.restoreVersion(versionId);
      await audit(request, 'SETTINGS_PUBLIC_SITE_THEME_RESTORE', 'SUCCESS', { versionId });
      return reply.send(theme);
    } catch (error) {
      await audit(request, 'SETTINGS_PUBLIC_SITE_THEME_RESTORE', 'FAILURE', { error: (error as Error).message });
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao restaurar versao do tema' });
    }
  });

  server.get('/api/settings/public-site-theme/analytics', {
    preHandler: [authenticateToken, requireAdmin],
  }, async (request, reply) => {
    try {
      const q = request.query as { days?: string };
      const days = Number(q?.days || 30);
      const summary = await PublicSiteThemeAnalyticsService.summary(days);
      return reply.send(summary);
    } catch (error) {
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao buscar analytics do tema' });
    }
  });
}
