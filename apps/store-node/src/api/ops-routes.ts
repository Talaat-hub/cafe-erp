import type { FastifyInstance } from 'fastify';
import type { z } from 'zod';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { OPS, OPS_PATH_PREFIX, type OpName } from '@cafe-erp/contracts/ops';
import type { AuthService, Scope } from '../application/auth-service.ts';
import { AppError } from '../application/errors.ts';

type Spec<O extends OpName> = (typeof OPS)[O];
export type OpHandlers = {
  [O in OpName]: (
    scope: Scope,
    input: z.output<Spec<O>['input']>,
  ) => Promise<z.input<Spec<O>['output']>>;
};

/**
 * `POST /api/v1/ops/<op>` for every op in OPS (contracts/ops.ts): signed-in user, the op's
 * permission checked here (deny by default, GLB-007), input validated, output validated so a
 * handler can never return more than the contract allows.
 */
export function registerOpRoutes(
  app: FastifyInstance,
  auth: AuthService,
  /** Partial only in test harnesses; production passes every op (opHandlers). */
  handlers: Partial<OpHandlers>,
  userToken: (req: { headers: Record<string, unknown> }) => string | undefined,
): void {
  app.post(`${OPS_PATH_PREFIX}:op`, async (req) => {
    const name = (req.params as { op: string }).op;
    if (!Object.hasOwn(OPS, name) || handlers[name as OpName] === undefined) {
      throw new AppError(ERROR_CODES.ROUTE_NOT_FOUND, 'Unknown operation.');
    }
    const op = name as OpName;
    const spec: { input: z.ZodType; output: z.ZodType; permission: string | null } = OPS[op];
    const scope = await auth.authenticate(userToken(req));
    if (OPS[op].permission !== null) auth.authorize(scope, OPS[op].permission);
    const input = spec.input.safeParse(req.body ?? {});
    if (!input.success) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        'Invalid request.',
        input.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      );
    }
    const run = handlers[op] as unknown as (s: Scope, i: unknown) => Promise<unknown>;
    return spec.output.parse(await run(scope, input.data));
  });
}
