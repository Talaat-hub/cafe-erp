import { z } from 'zod';
import {
  ChangeOwnPasswordRequest,
  CreateUserRequest,
  RoleInput,
  RoleNameSchema,
  RoleView,
  UpdateUserRequest,
  UserView,
  type Permission,
} from './auth.ts';
import { CompanyProfile } from './settings.ts';

/*
 * Business operations (Phase 2+). One table drives the whole path: the renderer calls
 * `api(op, input)`, the main process checks the op name and input against this table and forwards
 * it with the user's token to `POST /api/v1/ops/<op>`, and the Store Node validates the input
 * again, checks the permission, runs the handler and validates its output. The renderer never
 * names a URL, and an op missing from this table cannot be called.
 */
export interface OpSpec {
  input: z.ZodType;
  output: z.ZodType;
  /** Required permission; null = any signed-in user. */
  permission: Permission | null;
}

const Empty = z.strictObject({});

export const OPS = {
  'settings.get': { input: Empty, output: CompanyProfile, permission: null },
  'settings.update': {
    input: CompanyProfile,
    output: CompanyProfile,
    permission: 'admin.settings',
  },
  // Phase 2.1: users, roles, own password. The Store Node applies the finer rules (hidden Admin,
  // Manager never creates or grants Manager-level rights).
  'users.list': { input: Empty, output: z.array(UserView), permission: 'users.manage' },
  'users.create': { input: CreateUserRequest, output: UserView, permission: 'users.manage' },
  'users.update': {
    input: z.strictObject({ userId: z.string().min(1).max(64), changes: UpdateUserRequest }),
    output: UserView,
    permission: 'users.manage',
  },
  'roles.list': { input: Empty, output: z.array(RoleView), permission: 'users.manage' },
  'roles.create': { input: RoleInput, output: RoleView, permission: 'roles.manage' },
  'roles.update': { input: RoleInput, output: RoleView, permission: 'roles.manage' },
  'roles.archive': {
    input: z.strictObject({ name: RoleNameSchema }),
    output: RoleView,
    permission: 'roles.manage',
  },
  'me.changePassword': { input: ChangeOwnPasswordRequest, output: Empty, permission: null },
} as const satisfies Record<string, OpSpec>;

export type OpName = keyof typeof OPS;
export type OpInput<O extends OpName> = z.input<(typeof OPS)[O]['input']>;
export type OpOutput<O extends OpName> = z.output<(typeof OPS)[O]['output']>;

export const OP_NAMES = Object.keys(OPS) as OpName[];
export const OPS_PATH_PREFIX = '/api/v1/ops/';

/** RPC envelope: the op is checked against OPS; the input is validated per op. */
export const ApiCall = z.strictObject({
  op: z.enum(OP_NAMES as [OpName, ...OpName[]]),
  input: z.unknown(),
});
export type ApiCall = z.infer<typeof ApiCall>;
