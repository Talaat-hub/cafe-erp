import { z } from 'zod';

/*
 * Permissions and the executable role matrix (03-ARCHITECTURE §9, USR-002). Permissions are data:
 * use cases check them; the UI only mirrors them. Deny by default (11-SECURITY §7).
 */
export const PERMISSIONS = [
  'sale.sell',
  'sale.void.beforeSend',
  'sale.void.afterSend',
  'sale.refund',
  'discount.withinLimit',
  'discount.aboveLimit',
  'menu.change',
  'stock.adjust',
  'purchasing.manage',
  'finance.journal',
  'users.manage',
  'reports.all',
  'reports.ownShift',
  'reports.stock',
  'reports.finance',
  'reports.readOnly',
  'audit.read',
  'admin.license',
  'admin.backup',
  'admin.settings',
  // Phase 2 (Principal 2026-11-17).
  'roles.manage',
  'data.transfer',
  'database.manage',
  'catalog.view',
  'stock.view',
  'customers.manage',
  'attendance.manage',
  'dashboard.view',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/** Admin only: never in a Manager-created role, never granted by a Manager. */
export const ADMIN_ONLY_PERMISSIONS: readonly Permission[] = [
  'admin.license',
  'admin.backup',
  'admin.settings',
  'data.transfer',
  'database.manage',
];
/** What makes a role "Manager level": a Manager can never create or grant it. */
export const MANAGER_LEVEL_PERMISSIONS: readonly Permission[] = ['users.manage', 'roles.manage'];

export const ROLE_NAMES = [
  'owner',
  'manager',
  'cashier',
  'barista',
  'storekeeper',
  'accountant',
  'auditor',
  'seller',
  'delivery',
] as const;
/** The built-in roles; Admin and Manager may add custom roles (Phase 2.1). */
export type SystemRoleName = (typeof ROLE_NAMES)[number];
/** Any role name: built-in or custom. */
export type RoleName = string;
export const ROLE_NAME_PATTERN = /^[a-z][a-z0-9_-]{1,31}$/;

/** Row-for-row transcription of the 03-ARCHITECTURE §9 matrix ("✓" cells). */
export const ROLE_PERMISSIONS: Record<SystemRoleName, readonly Permission[]> = {
  owner: [
    'sale.sell',
    'sale.void.beforeSend',
    'sale.void.afterSend',
    'sale.refund',
    'discount.withinLimit',
    'discount.aboveLimit',
    'menu.change',
    'stock.adjust',
    'purchasing.manage',
    'finance.journal',
    'users.manage',
    'reports.all',
    'audit.read',
    'admin.license',
    'admin.backup',
    'admin.settings',
    'roles.manage',
    'data.transfer',
    'database.manage',
    'catalog.view',
    'stock.view',
    'customers.manage',
    'attendance.manage',
    'dashboard.view',
  ],
  manager: [
    'sale.sell',
    'sale.void.beforeSend',
    'sale.void.afterSend',
    'sale.refund',
    'discount.withinLimit',
    'discount.aboveLimit',
    'menu.change',
    'stock.adjust',
    'purchasing.manage',
    'users.manage',
    'reports.all',
    'audit.read',
    'roles.manage',
    'catalog.view',
    'stock.view',
    'customers.manage',
    'attendance.manage',
    'dashboard.view',
  ],
  cashier: ['sale.sell', 'sale.void.beforeSend', 'discount.withinLimit', 'reports.ownShift'],
  barista: [],
  storekeeper: ['stock.adjust', 'purchasing.manage', 'reports.stock', 'catalog.view', 'stock.view'],
  accountant: ['finance.journal', 'reports.finance'],
  auditor: ['reports.readOnly', 'audit.read'],
  // POS and inventory view only; they may change their own password (Principal 2026-11-17).
  seller: ['sale.sell', 'discount.withinLimit', 'catalog.view', 'stock.view'],
  delivery: ['sale.sell', 'catalog.view', 'stock.view'],
};

/** "approval" cells: allowed only with a second, authorized actor (supervisor approval, Phase 5). */
export const ROLE_PERMISSIONS_WITH_APPROVAL: Partial<
  Record<SystemRoleName, readonly Permission[]>
> = {
  cashier: ['sale.void.afterSend', 'sale.refund'],
};

/** Administrative actions need a password session, not a PIN session (11-SECURITY §6). */
export const PASSWORD_ONLY_PERMISSIONS: readonly Permission[] = [
  'users.manage',
  'admin.license',
  'admin.backup',
  'admin.settings',
  'finance.journal',
  'roles.manage',
  'data.transfer',
  'database.manage',
];

/** A broader permission includes narrower ones (all reports include each report scope). */
export const PERMISSION_IMPLIES: Partial<Record<Permission, readonly Permission[]>> = {
  'reports.all': ['reports.ownShift', 'reports.stock', 'reports.finance', 'reports.readOnly'],
};

/** Permissions as held, plus everything they imply. Used for authorization and granting. */
export function effectivePermissions(held: Iterable<Permission>): Set<Permission> {
  const out = new Set<Permission>();
  for (const p of held) {
    out.add(p);
    for (const q of PERMISSION_IMPLIES[p] ?? []) out.add(q);
  }
  return out;
}

export function permissionsOf(roles: readonly SystemRoleName[]): Permission[] {
  const set = effectivePermissions(roles.flatMap((r) => ROLE_PERMISSIONS[r]));
  return PERMISSIONS.filter((p) => set.has(p));
}

// ---- boundary schemas (strict: unknown fields rejected, GLB-006)

/** Stored lower-case; letters, digits, dot, underscore, dash. */
export const Username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,32}$/, 'Username: 3–32 letters, digits, dot, underscore or dash.');
export const Password = z.string().min(8, 'Password: at least 8 characters.').max(128);
export const Pin = z.string().regex(/^\d{4,8}$/, 'PIN: 4–8 digits.');
export const DisplayName = z.string().trim().min(1).max(64);
export const RoleNameSchema = z
  .string()
  .regex(ROLE_NAME_PATTERN, 'Role: 2–32 lower-case letters, digits, - or _.');

/** The recovery passphrase chosen at install; it opens the recovery kit (CR-004). */
export const RecoveryPassphrase = z
  .string()
  .min(12, 'Recovery passphrase: at least 12 characters.')
  .max(1024);
/** Break-glass owner recovery code: 6 groups of 4 from a 32-letter alphabet (120 bits). */
export const RecoveryCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^([A-HJ-NP-Z2-9]{4}-){5}[A-HJ-NP-Z2-9]{4}$/, 'Recovery code: 6 groups of 4 characters.');

export const SetupOwnerRequest = z.strictObject({
  username: Username,
  displayName: DisplayName,
  password: Password,
  pin: Pin.optional(),
  recoveryPassphrase: RecoveryPassphrase,
});
/** Ownership transfer by the owner: re-enter the current password (CR-004). */
export const OwnerTransferRequest = z.strictObject({
  toUserId: z.string().min(1).max(64),
  password: Password,
});
/** Break-glass use of the owner recovery code; not a sign-in, opens no session (CR-004). */
export const OwnerRecoveryRequest = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('reset-password'),
    recoveryCode: RecoveryCode,
    newPassword: Password,
    recoveryPassphrase: RecoveryPassphrase,
  }),
  z.strictObject({
    action: z.literal('transfer'),
    recoveryCode: RecoveryCode,
    toUserId: z.string().min(1).max(64),
    recoveryPassphrase: RecoveryPassphrase,
  }),
]);
/** The code is single-use (TD 2026-11-17): every use issues a new one, sealed into a new kit. */
export const OwnerRecoveryResult = z.strictObject({ recoveryCode: RecoveryCode });
export type OwnerRecoveryResult = z.infer<typeof OwnerRecoveryResult>;
export type OwnerRecoveryRequest = z.infer<typeof OwnerRecoveryRequest>;
export const LoginRequest = z.strictObject({ username: Username, password: Password });
export const PinLoginRequest = z.strictObject({ username: Username, pin: Pin });
export const RefreshRequest = z.strictObject({ refreshToken: z.string().min(20).max(200) });
export const CreateUserRequest = z.strictObject({
  username: Username,
  displayName: DisplayName,
  password: Password,
  pin: Pin.optional(),
  roles: z.array(RoleNameSchema).min(1).max(10),
});
export const UpdateUserRequest = z
  .strictObject({
    displayName: DisplayName.optional(),
    roles: z.array(RoleNameSchema).min(1).max(10).optional(),
    active: z.boolean().optional(),
    password: Password.optional(),
    pin: Pin.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, 'Nothing to update.');

/** What the desktop may show. Never contains tokens or hashes. */
export const SessionUser = z.strictObject({
  userId: z.string().min(1),
  username: z.string().min(1),
  displayName: z.string().min(1),
  roles: z.array(RoleNameSchema),
  permissions: z.array(z.enum(PERMISSIONS)),
  method: z.enum(['password', 'pin']),
});
export type SessionUser = z.infer<typeof SessionUser>;

/** Store Node login/refresh response: tokens go to the desktop main process only. */
export const SessionTokens = z.strictObject({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  accessExpiresAt: z.iso.datetime(),
  user: SessionUser,
});
export type SessionTokens = z.infer<typeof SessionTokens>;

/** Owner setup also returns the owner recovery code, shown once and never again (CR-004). */
export const SetupOwnerResult = SessionTokens.extend({ recoveryCode: RecoveryCode });
export type SetupOwnerResult = z.infer<typeof SetupOwnerResult>;

export const UserView = z.strictObject({
  userId: z.string().min(1),
  username: z.string().min(1),
  displayName: z.string().min(1),
  roles: z.array(RoleNameSchema),
  active: z.boolean(),
  hasPin: z.boolean(),
  locked: z.boolean(),
});
export type UserView = z.infer<typeof UserView>;

export const SetupStatus = z.strictObject({ setupRequired: z.boolean() });

export const AuditVerification = z.strictObject({
  ok: z.boolean(),
  count: z.int().min(0),
  /** Sequence number of the first entry that fails verification. */
  firstBadSeq: z.int().min(0).nullable(),
});
export type AuditVerification = z.infer<typeof AuditVerification>;

// ---- Phase 2.1: roles and own password

export const RoleView = z.strictObject({
  name: RoleNameSchema,
  label: z.string(),
  permissions: z.array(z.enum(PERMISSIONS)),
  system: z.boolean(),
  archived: z.boolean(),
  users: z.number().int().min(0),
});
export type RoleView = z.infer<typeof RoleView>;
export const RoleInput = z.strictObject({
  name: RoleNameSchema,
  label: z.string().trim().min(1).max(60),
  permissions: z.array(z.enum(PERMISSIONS)).max(PERMISSIONS.length),
});
export type RoleInput = z.infer<typeof RoleInput>;
export const ChangeOwnPasswordRequest = z.strictObject({
  currentPassword: Password,
  newPassword: Password,
});
