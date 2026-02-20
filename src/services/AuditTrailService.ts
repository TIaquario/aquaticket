import { prisma } from '../lib/prisma';

type AuditStatus = 'SUCCESS' | 'FAILURE';

interface AuditLogInput {
  userId?: string | null;
  userEmail?: string | null;
  userRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  status?: AuditStatus;
  details?: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
}

interface AuditListFilters {
  action?: string;
  entityType?: string;
  status?: AuditStatus;
  userId?: string;
  startDate?: string;
  endDate?: string;
  limit?: number;
  offset?: number;
}

const toJson = (value: unknown): string => {
  try {
    return JSON.stringify(value ?? {});
  } catch {
    return '{}';
  }
};

export class AuditTrailService {
  static async ensureTable(): Promise<void> {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS system_audit_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT NULL,
        user_email TEXT NULL,
        user_role TEXT NULL,
        action VARCHAR(120) NOT NULL,
        entity_type VARCHAR(120) NOT NULL,
        entity_id TEXT NULL,
        status VARCHAR(16) NOT NULL DEFAULT 'SUCCESS',
        details JSONB NOT NULL DEFAULT '{}'::jsonb,
        ip_address TEXT NULL,
        user_agent TEXT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS idx_system_audit_logs_created_at
      ON system_audit_logs (created_at DESC);
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS idx_system_audit_logs_action
      ON system_audit_logs (action, created_at DESC);
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS idx_system_audit_logs_user
      ON system_audit_logs (user_id, created_at DESC);
    `);
  }

  static async log(input: AuditLogInput): Promise<void> {
    const id = `audit_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    await prisma.$executeRawUnsafe(
      `
      INSERT INTO system_audit_logs (
        id, user_id, user_email, user_role, action, entity_type, entity_id, status, details, ip_address, user_agent
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10, $11)
      `,
      id,
      input.userId || null,
      input.userEmail || null,
      input.userRole || null,
      input.action,
      input.entityType,
      input.entityId || null,
      input.status || 'SUCCESS',
      toJson(input.details),
      input.ipAddress || null,
      input.userAgent || null
    );
  }

  static async list(filters: AuditListFilters = {}): Promise<any[]> {
    const where: string[] = [];
    const params: any[] = [];
    let idx = 1;

    if (filters.action) {
      where.push(`action = $${idx++}`);
      params.push(filters.action);
    }
    if (filters.entityType) {
      where.push(`entity_type = $${idx++}`);
      params.push(filters.entityType);
    }
    if (filters.status) {
      where.push(`status = $${idx++}`);
      params.push(filters.status);
    }
    if (filters.userId) {
      where.push(`user_id = $${idx++}`);
      params.push(filters.userId);
    }
    if (filters.startDate) {
      where.push(`created_at >= $${idx++}::timestamptz`);
      params.push(filters.startDate);
    }
    if (filters.endDate) {
      where.push(`created_at <= $${idx++}::timestamptz`);
      params.push(filters.endDate);
    }

    const limit = Math.min(Math.max(filters.limit || 100, 1), 500);
    const offset = Math.max(filters.offset || 0, 0);

    params.push(limit);
    const limitPos = idx++;
    params.push(offset);
    const offsetPos = idx++;

    const sql = `
      SELECT
        id, user_id, user_email, user_role, action, entity_type, entity_id,
        status, details, ip_address, user_agent, created_at
      FROM system_audit_logs
      ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY created_at DESC
      LIMIT $${limitPos}
      OFFSET $${offsetPos}
    `;

    return prisma.$queryRawUnsafe(sql, ...params);
  }
}

