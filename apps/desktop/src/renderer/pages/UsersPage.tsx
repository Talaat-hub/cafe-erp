import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import type { CafeBridge, RoleView, UserView } from '@cafe-erp/contracts';
import type { RpcError } from '@cafe-erp/contracts/errors';
import { roleLabel } from '../Shell.tsx';
import { ErrorLine, Field, run } from '../ui.tsx';

/** Staff accounts (Phase 2.1). A Manager never sees the Admin; the Store Node enforces the rules. */
export function UsersPage({ bridge }: { bridge: CafeBridge }) {
  const [users, setUsers] = useState<UserView[]>([]);
  const [roles, setRoles] = useState<RoleView[]>([]);
  const [error, setError] = useState<RpcError | null>(null);
  const [form, setForm] = useState({ username: '', displayName: '', password: '', role: '' });

  const load = useCallback(async () => {
    const [u, r] = await Promise.all([
      run(() => bridge.api('users.list', {})),
      run(() => bridge.api('roles.list', {})),
    ]);
    if (u.ok) setUsers(u.data);
    else setError(u.error);
    if (r.ok) setRoles(r.data.filter((x) => !x.archived && x.name !== 'owner'));
  }, [bridge]);

  useEffect(() => {
    void load();
  }, [load]);

  const done = async (r: { ok: boolean; error?: RpcError }) => {
    setError(r.ok ? null : (r.error ?? null));
    if (r.ok) await load();
  };

  const create = async (e: SyntheticEvent) => {
    e.preventDefault();
    const r = await run(() =>
      bridge.api('users.create', {
        username: form.username,
        displayName: form.displayName,
        password: form.password,
        roles: [form.role],
      }),
    );
    if (r.ok) setForm({ username: '', displayName: '', password: '', role: '' });
    await done(r);
  };

  const update = (userId: string, changes: Record<string, unknown>) =>
    void run(() => bridge.api('users.update', { userId, changes })).then(done);

  return (
    <section data-testid="page-users">
      <h2>Users</h2>
      <table>
        <thead>
          <tr>
            <th>Username</th>
            <th>Name</th>
            <th>Role</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.userId} data-testid={`user-row-${u.username}`}>
              <td>{u.username}</td>
              <td>{u.displayName}</td>
              <td>
                {u.roles.includes('owner') ? (
                  roleLabel('owner')
                ) : (
                  <select
                    aria-label={`Role of ${u.username}`}
                    value={u.roles[0] ?? ''}
                    onChange={(e) => {
                      update(u.userId, { roles: [e.target.value] });
                    }}
                  >
                    {roles.map((r) => (
                      <option key={r.name} value={r.name}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                )}
              </td>
              <td>{u.active ? (u.locked ? 'locked' : 'active') : 'inactive'}</td>
              <td>
                {!u.roles.includes('owner') && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        update(u.userId, { active: !u.active });
                      }}
                    >
                      {u.active ? 'Deactivate' : 'Activate'}
                    </button>{' '}
                    <button
                      type="button"
                      onClick={() => {
                        const password = window.prompt(`New password for ${u.username}`);
                        if (password !== null && password !== '') update(u.userId, { password });
                      }}
                    >
                      Reset password
                    </button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form onSubmit={(e) => void create(e)} data-testid="user-create">
        <h3>Add a user</h3>
        <Field
          id="new-username"
          label="Username"
          value={form.username}
          onChange={(v) => {
            setForm({ ...form, username: v });
          }}
        />
        <Field
          id="new-display-name"
          label="Name"
          value={form.displayName}
          onChange={(v) => {
            setForm({ ...form, displayName: v });
          }}
        />
        <Field
          id="new-password"
          label="Password"
          type="password"
          value={form.password}
          autoComplete="new-password"
          onChange={(v) => {
            setForm({ ...form, password: v });
          }}
        />
        <p className="field">
          <label htmlFor="new-role">Role</label>{' '}
          <select
            id="new-role"
            data-testid="new-role"
            required
            value={form.role}
            onChange={(e) => {
              setForm({ ...form, role: e.target.value });
            }}
          >
            <option value="">Choose…</option>
            {roles.map((r) => (
              <option key={r.name} value={r.name}>
                {r.label}
              </option>
            ))}
          </select>
        </p>
        <ErrorLine error={error} testId="users-error" />
        <button type="submit" data-testid="user-create-submit">
          Add user
        </button>
      </form>
    </section>
  );
}
