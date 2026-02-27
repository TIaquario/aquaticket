import { FastifyInstance } from 'fastify';
import { authenticateToken, requireAdmin } from '../middleware/auth';
import { SettingsService } from '../services/SettingsService';
import { AuditTrailService } from '../services/AuditTrailService';
import { PublicSiteThemeService } from '../services/PublicSiteThemeService';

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
      await audit(request, 'SETTINGS_OPERATIONAL_SAVE', 'SUCCESS');
      return reply.send(settings);
    } catch (error) {
      await audit(request, 'SETTINGS_OPERATIONAL_SAVE', 'FAILURE', { error: (error as Error).message });
      server.log.error(error);
      return reply.status(500).send({ error: 'Erro ao salvar configuracoes operacionais' });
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

  server.post('/api/settings/public-site-theme', {
    preHandler: [authenticateToken, requireAdmin],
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
}
