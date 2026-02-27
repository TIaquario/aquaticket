export type UserRole = 'ADMIN' | 'CASHIER' | 'GATE';

export type PdvPermission =
  | 'pdv.sell'
  | 'pdv.reprint'
  | 'pdv.cancel.order'
  | 'pdv.cancel.payment'
  | 'cash.open'
  | 'cash.close'
  | 'cash.movement';

const MATRIX: Record<UserRole, Record<PdvPermission, boolean>> = {
  ADMIN: {
    'pdv.sell': true,
    'pdv.reprint': true,
    'pdv.cancel.order': true,
    'pdv.cancel.payment': true,
    'cash.open': true,
    'cash.close': true,
    'cash.movement': true,
  },
  CASHIER: {
    'pdv.sell': true,
    'pdv.reprint': true,
    'pdv.cancel.order': true,
    'pdv.cancel.payment': true,
    'cash.open': true,
    'cash.close': true,
    'cash.movement': true,
  },
  GATE: {
    'pdv.sell': false,
    'pdv.reprint': false,
    'pdv.cancel.order': false,
    'pdv.cancel.payment': false,
    'cash.open': false,
    'cash.close': false,
    'cash.movement': false,
  },
};

const LABELS: Record<PdvPermission, string> = {
  'pdv.sell': 'realizar venda',
  'pdv.reprint': 'reimprimir ingresso',
  'pdv.cancel.order': 'cancelar venda',
  'pdv.cancel.payment': 'cancelar pagamento',
  'cash.open': 'abrir caixa',
  'cash.close': 'fechar caixa',
  'cash.movement': 'registrar movimentacao de caixa',
};

let runtimeOverrides: Partial<Record<PdvPermission, boolean>> | null = null;

export function setPdvPermissionOverrides(overrides: Partial<Record<PdvPermission, boolean>> | null) {
  runtimeOverrides = overrides;
}

export function hasPdvPermission(role: UserRole | null | undefined, permission: PdvPermission): boolean {
  if (runtimeOverrides && runtimeOverrides[permission] !== undefined) {
    return runtimeOverrides[permission] === true;
  }
  if (!role) return false;
  return MATRIX[role][permission] === true;
}

export function pdvPermissionDeniedMessage(permission: PdvPermission): string {
  return `Perfil sem permissao para ${LABELS[permission]}.`;
}

export function requiresManagerPassword(permission: PdvPermission): boolean {
  return permission === 'pdv.cancel.order' || permission === 'pdv.cancel.payment';
}
