import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import {
  ADMIN_ONLY_PERMISSIONS,
  MANAGER_LEVEL_PERMISSIONS,
  type CafeBridge,
  type Permission,
  type RoleView,
  type SessionUser,
} from '@cafe-erp/contracts';
import type { RpcError } from '@cafe-erp/contracts/errors';
import { ErrorLine, Field, run } from '../ui.tsx';

/**
 * Custom roles (Phase 2.1). Only rights the signed-in user holds are offered; a Manager is never
 * offered Manager-level or Admin-only rights. The Store Node enforces the same rules.
 */
export function RolesPage({ bridge, user }: { bridge: CafeBridge; user: SessionUser }) {
  const [roles, setRoles] = useState<RoleView[]>([]);
  const [error, setError] = useState<RpcError | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [label, setLabel] = useState('');
  const [picked, setPicked] = useState<Permission[]>([]);
  const admin = user.roles.includes('owner');
  const offered = user.permissions.filter(
    (p) => admin || !(MANAGER_LEVEL_PERMISSIONS.includes(p) || ADMIN_ONLY_PERMISSIONS.includes(p)),
  );

  const load = useCallback(async () => {
    const r = await run(() => bridge.api('roles.list', {}));
    if (r.ok) setRoles(r.data);
    else setError(r.error);
  }, [bridge]);
  useEffect(() => {
    void load();
  }, [load]);

  const reset = () => {
    setEditing(null);
    setName('');
    setLabel('');
    setPicked([]);
  };
  const save = async (e: SyntheticEvent) => {
    e.preventDefault();
    const input = { name, label, permissions: picked };
    const r = await run(() =>
      editing === null ? bridge.api('roles.create', input) : bridge.api('roles.update', input),
    );
    setError(r.ok ? null : r.error);
    if (r.ok) {
      reset();
      await load();
    }
  };

  return (
    <section data-testid="page-roles">
      <h2>Roles</h2>
      <table>
        <thead>
          <tr>
            <th>Role</th>
            <th>Rights</th>
            <th className="num">Users</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {roles.map((r) => (
            <tr key={r.name} data-testid={`role-row-${r.name}`}>
              <td>
                {r.label} {r.system ? '(built-in)' : ''} {r.archived ? '(archived)' : ''}
              </td>
              <td>{r.permissions.join(', ')}</td>
              <td className="num">{r.users}</td>
              <td>
                {!r.system && !r.archived && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(r.name);
                        setName(r.name);
                        setLabel(r.label);
                        setPicked(r.permissions);
                      }}
                    >
                      Edit
                    </button>{' '}
                    <button
                      type="button"
                      onClick={() =>
                        void run(() => bridge.api('roles.archive', { name: r.name })).then(
                          async (x) => {
                            setError(x.ok ? null : x.error);
                            await load();
                          },
                        )
                      }
                    >
                      Archive
                    </button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form onSubmit={(e) => void save(e)} data-testid="role-form">
        <h3>{editing === null ? 'New role' : `Edit ${editing}`}</h3>
        {editing === null && (
          <Field id="role-name" label="Role id (e.g. waiter)" value={name} onChange={setName} />
        )}
        <Field id="role-label" label="Name shown" value={label} onChange={setLabel} />
        <fieldset>
          <legend>Rights</legend>
          {offered.map((p) => (
            <label key={p} className="check">
              <input
                type="checkbox"
                data-testid={`perm-${p}`}
                checked={picked.includes(p)}
                onChange={(e) => {
                  setPicked(e.target.checked ? [...picked, p] : picked.filter((x) => x !== p));
                }}
              />{' '}
              {p}
            </label>
          ))}
        </fieldset>
        <ErrorLine error={error} testId="roles-error" />
        <button type="submit" data-testid="role-save">
          Save role
        </button>{' '}
        {editing !== null && (
          <button type="button" onClick={reset}>
            Cancel
          </button>
        )}
      </form>
    </section>
  );
}
