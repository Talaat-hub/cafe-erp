import { useEffect, useState, type SyntheticEvent } from 'react';
import type { AuthState, CafeBridge, RpcResult, SetupOwnerState } from '@cafe-erp/contracts';
import { ERROR_CODES, type RpcError } from '@cafe-erp/contracts/errors';

/** Runs a bridge call; never throws (a broken bridge becomes a typed error). */
async function run<T>(call: () => Promise<RpcResult<T>>): Promise<RpcResult<T>> {
  try {
    return await call();
  } catch {
    return {
      ok: false,
      error: { code: ERROR_CODES.RPC_TRANSPORT_FAILED, message: 'RPC call failed.' },
    };
  }
}

function ErrorLine({ error }: { error: RpcError | null }) {
  if (error === null) return null;
  return (
    <p role="alert" data-testid="auth-error">
      {error.message} <code>{error.code}</code>
    </p>
  );
}

function Field(p: {
  id: string;
  label: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
  inputMode?: 'numeric';
}) {
  return (
    <p>
      <label htmlFor={p.id}>{p.label}</label>{' '}
      <input
        id={p.id}
        data-testid={p.id}
        type={p.type ?? 'text'}
        value={p.value}
        autoComplete={p.autoComplete ?? 'off'}
        {...(p.inputMode === undefined ? {} : { inputMode: p.inputMode })}
        onChange={(e) => {
          p.onChange(e.target.value);
        }}
        required
      />
    </p>
  );
}

function SetupOwner({ bridge, done }: { bridge: CafeBridge; done: (s: AuthState) => void }) {
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState<RpcError | null>(null);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<SetupOwnerState | null>(null);

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError({ code: ERROR_CODES.VALIDATION_ERROR, message: 'The two passwords differ.' });
      return;
    }
    setBusy(true);
    const r = await run(() =>
      bridge.setupOwner({ username, displayName, password, recoveryPassphrase: passphrase }),
    );
    setBusy(false);
    setPassphrase(''); // never keep the passphrase in the form after an attempt
    if (r.ok) setCreated(r.data);
    else setError(r.error);
  };

  if (created !== null) return <RecoveryCodeScreen issued={created} done={done} />;

  return (
    <form data-testid="setup-form" onSubmit={(e) => void submit(e)}>
      <h2>Create the owner account</h2>
      <p>This is the first start. The owner can add the rest of the staff.</p>
      <Field id="setup-username" label="Username" value={username} onChange={setUsername} />
      <Field id="setup-display-name" label="Name" value={displayName} onChange={setDisplayName} />
      <Field
        id="setup-password"
        label="Password"
        type="password"
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
      />
      <Field
        id="setup-confirm"
        label="Repeat password"
        type="password"
        value={confirm}
        onChange={setConfirm}
        autoComplete="new-password"
      />
      <Field
        id="setup-passphrase"
        label="Recovery passphrase (chosen during installation)"
        type="password"
        value={passphrase}
        onChange={setPassphrase}
      />
      <ErrorLine error={error} />
      <button type="submit" data-testid="setup-submit" disabled={busy}>
        Create owner
      </button>
    </form>
  );
}

/** A newly issued owner recovery code, shown once (at setup and after every use). */
function RecoveryCodeScreen({
  issued,
  done,
}: {
  issued: SetupOwnerState;
  done: (s: AuthState) => void;
}) {
  const { recoveryCode, ...state } = issued;
  return (
    <section data-testid="recovery-code-screen">
      <h2>Write down your owner recovery code</h2>
      <p>
        If the owner password is ever lost, this code resets it or hands ownership to another user.
        It works <strong>once</strong>: each use gives a new code. It is shown{' '}
        <strong>only now</strong>.
      </p>
      <p>
        <code data-testid="recovery-code">{recoveryCode}</code>
      </p>
      <p data-testid="kit-move-prompt">
        <strong>Now move the recovery kit off this computer.</strong> The code is also saved,
        encrypted with your recovery passphrase, in{' '}
        <code>%ProgramData%\CafeERP\config\RECOVERY-KIT-store-this-off-the-machine.json</code>. Copy
        that file to a USB drive kept away from this computer, then delete it here. Keep the
        passphrase apart from the kit.
      </p>
      <button
        type="button"
        data-testid="recovery-code-ack"
        onClick={() => {
          done(state);
        }}
      >
        I have written it down and moved the kit
      </button>
    </section>
  );
}

/** Break-glass (CR-004): the owner recovery code sets a new owner password. */
function OwnerRecovery({ bridge, back }: { bridge: CafeBridge; back: (s: AuthState) => void }) {
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [error, setError] = useState<RpcError | null>(null);
  const [busy, setBusy] = useState(false);
  const [issued, setIssued] = useState<SetupOwnerState | null>(null);

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError({ code: ERROR_CODES.VALIDATION_ERROR, message: 'The two passwords differ.' });
      return;
    }
    setBusy(true);
    const r = await run(() =>
      bridge.recoverOwner({
        action: 'reset-password',
        recoveryCode: code,
        newPassword: password,
        recoveryPassphrase: passphrase,
      }),
    );
    setBusy(false);
    setCode('');
    setPassword('');
    setConfirm('');
    setPassphrase('');
    if (r.ok) setIssued(r.data);
    else setError(r.error);
  };

  if (issued !== null) return <RecoveryCodeScreen issued={issued} done={back} />;

  return (
    <form data-testid="recovery-form" onSubmit={(e) => void submit(e)}>
      <h2>Reset the owner password</h2>
      <p>Use the owner recovery code shown when the owner account was created.</p>
      <Field id="recovery-code-input" label="Recovery code" value={code} onChange={setCode} />
      <Field
        id="recovery-password"
        label="New owner password"
        type="password"
        value={password}
        onChange={setPassword}
        autoComplete="new-password"
      />
      <Field
        id="recovery-confirm"
        label="Repeat password"
        type="password"
        value={confirm}
        onChange={setConfirm}
        autoComplete="new-password"
      />
      <Field
        id="recovery-passphrase"
        label="Recovery passphrase (seals the new code into a new kit)"
        type="password"
        value={passphrase}
        onChange={setPassphrase}
      />
      <ErrorLine error={error} />
      <button type="submit" data-testid="recovery-submit" disabled={busy}>
        Reset owner password
      </button>
    </form>
  );
}

function SignIn({ bridge, done }: { bridge: CafeBridge; done: (s: AuthState) => void }) {
  const [recovering, setRecovering] = useState(false);
  const [mode, setMode] = useState<'password' | 'pin'>('password');
  const [username, setUsername] = useState('');
  const [secret, setSecret] = useState('');
  const [error, setError] = useState<RpcError | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault();
    setBusy(true);
    const r = await run(() =>
      mode === 'pin'
        ? bridge.loginPin({ username, pin: secret })
        : bridge.login({ username, password: secret }),
    );
    setBusy(false);
    setSecret(''); // never keep a secret in the form after an attempt
    if (r.ok) done(r.data);
    else setError(r.error);
  };

  if (recovering) {
    return (
      <OwnerRecovery
        bridge={bridge}
        back={(s) => {
          setRecovering(false);
          setError(null);
          done(s);
        }}
      />
    );
  }

  return (
    <form data-testid="login-form" onSubmit={(e) => void submit(e)}>
      <h2>Sign in</h2>
      <p role="group" aria-label="Sign-in method">
        <button
          type="button"
          data-testid="mode-password"
          aria-pressed={mode === 'password'}
          onClick={() => {
            setMode('password');
            setSecret('');
          }}
        >
          Password
        </button>{' '}
        <button
          type="button"
          data-testid="mode-pin"
          aria-pressed={mode === 'pin'}
          onClick={() => {
            setMode('pin');
            setSecret('');
          }}
        >
          PIN
        </button>
      </p>
      <Field
        id="login-username"
        label="Username"
        value={username}
        onChange={setUsername}
        autoComplete="username"
      />
      {mode === 'password' ? (
        <Field
          id="login-password"
          label="Password"
          type="password"
          value={secret}
          onChange={setSecret}
          autoComplete="current-password"
        />
      ) : (
        <Field
          id="login-pin"
          label="PIN"
          type="password"
          value={secret}
          onChange={setSecret}
          inputMode="numeric"
        />
      )}
      <ErrorLine error={error} />
      <button type="submit" data-testid="login-submit" disabled={busy}>
        Sign in
      </button>{' '}
      <button
        type="button"
        data-testid="owner-recovery"
        onClick={() => {
          setRecovering(true);
        }}
      >
        Owner lost the password?
      </button>
    </form>
  );
}

/**
 * Who is using the till (USR-003). Shown only while the store is healthy; the maintenance screen
 * takes precedence. Tokens never reach this code: main keeps them.
 */
export function Auth({ bridge }: { bridge: CafeBridge }) {
  const [state, setState] = useState<AuthState | null>(null);
  const [error, setError] = useState<RpcError | null>(null);

  useEffect(() => {
    void run(() => bridge.getAuthState()).then((r) => {
      if (r.ok) setState(r.data);
      else setError(r.error);
    });
  }, [bridge]);

  if (error !== null) return <ErrorLine error={error} />;
  if (state === null) return <p role="status">Checking who is signed in…</p>;
  if (state.state === 'setup-required') return <SetupOwner bridge={bridge} done={setState} />;
  if (state.state === 'signed-out' || state.user === null)
    return <SignIn bridge={bridge} done={setState} />;

  const user = state.user;
  return (
    <section data-testid="signed-in">
      <p>
        Signed in: <strong data-testid="user-name">{user.displayName}</strong> (
        <span data-testid="user-roles">{user.roles.join(', ')}</span>,{' '}
        <span data-testid="user-method">{user.method === 'pin' ? 'PIN' : 'password'}</span>)
      </p>
      <button
        type="button"
        data-testid="logout"
        onClick={() =>
          void run(() => bridge.logout()).then((r) => {
            if (r.ok) setState(r.data);
            else setError(r.error);
          })
        }
      >
        Sign out
      </button>
    </section>
  );
}
