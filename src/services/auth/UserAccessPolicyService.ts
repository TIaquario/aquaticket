import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export interface PermissionMatrix {
  pdv: {
    sell: boolean;
    reprint: boolean;
    cancelOrder: boolean;
    cancelPayment: boolean;
  };
  cash: {
    open: boolean;
    close: boolean;
    movement: boolean;
  };
  requirements: {
    managerPasswordForCancelOrder: boolean;
    managerPasswordForCancelPayment: boolean;
  };
}

type UserRole = 'ADMIN' | 'CASHIER' | 'GATE';

type PermissionMatrixInput = Partial<{
  pdv: Partial<PermissionMatrix['pdv']>;
  cash: Partial<PermissionMatrix['cash']>;
  requirements: Partial<PermissionMatrix['requirements']>;
}>;

export class UserAccessPolicyService {
  private static ensured = false;

  private static async ensureTable() {
    if (this.ensured) return;

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS user_access_policies (
        user_id TEXT PRIMARY KEY,
        permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    await prisma.$executeRawUnsafe(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint WHERE conname = 'user_access_policies_user_id_fkey'
        ) THEN
          ALTER TABLE user_access_policies
            ADD CONSTRAINT user_access_policies_user_id_fkey
            FOREIGN KEY (user_id) REFERENCES "User"(id)
            ON DELETE CASCADE ON UPDATE CASCADE;
        END IF;
      END $$;
    `);

    this.ensured = true;
  }

  static defaultByRole(role: string): PermissionMatrix {
    const isPdvRole = role === 'ADMIN' || role === 'CASHIER';
    return {
      pdv: {
        sell: isPdvRole,
        reprint: isPdvRole,
        cancelOrder: isPdvRole,
        cancelPayment: isPdvRole,
      },
      cash: {
        open: isPdvRole,
        close: isPdvRole,
        movement: isPdvRole,
      },
      requirements: {
        managerPasswordForCancelOrder: isPdvRole,
        managerPasswordForCancelPayment: isPdvRole,
      },
    };
  }

  private static sanitizeInput(input: PermissionMatrixInput): PermissionMatrixInput {
    const toBool = (value: unknown) => value === true;

    return {
      pdv: input.pdv
        ? {
            ...(input.pdv.sell !== undefined ? { sell: toBool(input.pdv.sell) } : {}),
            ...(input.pdv.reprint !== undefined ? { reprint: toBool(input.pdv.reprint) } : {}),
            ...(input.pdv.cancelOrder !== undefined ? { cancelOrder: toBool(input.pdv.cancelOrder) } : {}),
            ...(input.pdv.cancelPayment !== undefined ? { cancelPayment: toBool(input.pdv.cancelPayment) } : {}),
          }
        : undefined,
      cash: input.cash
        ? {
            ...(input.cash.open !== undefined ? { open: toBool(input.cash.open) } : {}),
            ...(input.cash.close !== undefined ? { close: toBool(input.cash.close) } : {}),
            ...(input.cash.movement !== undefined ? { movement: toBool(input.cash.movement) } : {}),
          }
        : undefined,
      requirements: input.requirements
        ? {
            ...(input.requirements.managerPasswordForCancelOrder !== undefined
              ? { managerPasswordForCancelOrder: toBool(input.requirements.managerPasswordForCancelOrder) }
              : {}),
            ...(input.requirements.managerPasswordForCancelPayment !== undefined
              ? { managerPasswordForCancelPayment: toBool(input.requirements.managerPasswordForCancelPayment) }
              : {}),
          }
        : undefined,
    };
  }

  private static mergeMatrix(base: PermissionMatrix, input: PermissionMatrixInput): PermissionMatrix {
    const sanitized = this.sanitizeInput(input);
    return {
      pdv: {
        ...base.pdv,
        ...(sanitized.pdv || {}),
      },
      cash: {
        ...base.cash,
        ...(sanitized.cash || {}),
      },
      requirements: {
        ...base.requirements,
        ...(sanitized.requirements || {}),
      },
    };
  }

  static async getRawPolicy(userId: string): Promise<PermissionMatrixInput> {
    await this.ensureTable();
    const rows = await prisma.$queryRawUnsafe<Array<{ permissions: unknown }>>(
      `SELECT permissions FROM user_access_policies WHERE user_id = $1 LIMIT 1`,
      userId
    );
    if (!rows[0]) return {};
    const value = rows[0].permissions;
    if (!value || typeof value !== 'object') return {};
    return value as PermissionMatrixInput;
  }

  static async getEffectivePermissions(userId: string, role: UserRole): Promise<PermissionMatrix> {
    const base = this.defaultByRole(role);
    const rawPolicy = await this.getRawPolicy(userId);
    return this.mergeMatrix(base, rawPolicy);
  }

  static async setUserPolicy(userId: string, policy: PermissionMatrixInput): Promise<void> {
    await this.ensureTable();
    const sanitized = this.sanitizeInput(policy);

    await prisma.$executeRawUnsafe(
      `
      INSERT INTO user_access_policies (user_id, permissions, created_at, updated_at)
      VALUES ($1, $2::jsonb, NOW(), NOW())
      ON CONFLICT (user_id) DO UPDATE SET
        permissions = EXCLUDED.permissions,
        updated_at = NOW()
      `,
      userId,
      JSON.stringify(sanitized)
    );
  }
}

