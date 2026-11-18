/*
 * Sensitive actions that must produce an audit event (GLB-009, AUD-002). The coverage test
 * triggers every `implemented` action and asserts its event; a `planned` action names the slice
 * that must implement it. Adding an action without a trigger fails CI.
 */
export const AUDITED_ACTIONS = {
  'auth.login.succeeded': { status: 'implemented', slice: '1.4' },
  'auth.login.failed': { status: 'implemented', slice: '1.4' },
  'auth.login.locked': { status: 'implemented', slice: '1.4' },
  'auth.lockout': { status: 'implemented', slice: '1.4' },
  'auth.logout': { status: 'implemented', slice: '1.4' },
  'auth.refresh.reuse': { status: 'implemented', slice: '1.4' },
  'user.create': { status: 'implemented', slice: '1.4' },
  'user.update': { status: 'implemented', slice: '1.4' },
  'user.deactivate': { status: 'implemented', slice: '1.4' },
  // CR-004: single owner, ownership transfer, break-glass owner recovery code.
  'owner.transfer': { status: 'implemented', slice: '1.4' },
  'owner.recovery.reset': { status: 'implemented', slice: '1.4' },
  'owner.recovery.transfer': { status: 'implemented', slice: '1.4' },
  'owner.recovery.failed': { status: 'implemented', slice: '1.4' },
  // Phase 2 (Principal 2026-11-17).
  'settings.update': { status: 'implemented', slice: '2.0' },
  'role.create': { status: 'implemented', slice: '2.1' },
  'role.update': { status: 'implemented', slice: '2.1' },
  'role.archive': { status: 'implemented', slice: '2.1' },
  'user.password.self': { status: 'implemented', slice: '2.1' },
  'catalog.change': { status: 'implemented', slice: '2.2' },
  'customer.change': { status: 'implemented', slice: '2.5' },
  // GLB-009 actions owned by later slices (06-DELIVERY-PLAN §3).
  'sale.void': { status: 'planned', slice: '2.x' },
  'sale.refund': { status: 'implemented', slice: '2.4' },
  'discount.override': { status: 'implemented', slice: '2.4' },
  'menu.price.change': { status: 'planned', slice: '3.x' },
  'stock.adjust': { status: 'implemented', slice: '2.3' },
  'period.close': { status: 'planned', slice: '5.x' },
  'license.change': { status: 'planned', slice: '9.x' },
} as const satisfies Record<string, { status: 'implemented' | 'planned'; slice: string }>;

export type AuditedAction = keyof typeof AUDITED_ACTIONS;
