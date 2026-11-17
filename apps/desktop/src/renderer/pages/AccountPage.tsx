import { useState, type SyntheticEvent } from 'react';
import type { CafeBridge } from '@cafe-erp/contracts';
import { ERROR_CODES, type RpcError } from '@cafe-erp/contracts/errors';
import { ErrorLine, Field, run } from '../ui.tsx';

/** Every user may change their own password; all their sessions end, so they sign in again. */
export function AccountPage({ bridge, signedOut }: { bridge: CafeBridge; signedOut: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<RpcError | null>(null);

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (next !== confirm) {
      setError({ code: ERROR_CODES.VALIDATION_ERROR, message: 'The two passwords differ.' });
      return;
    }
    const r = await run(() =>
      bridge.api('me.changePassword', { currentPassword: current, newPassword: next }),
    );
    setCurrent('');
    setNext('');
    setConfirm('');
    if (r.ok) signedOut();
    else setError(r.error);
  };

  return (
    <form data-testid="page-account" onSubmit={(e) => void submit(e)}>
      <h2>My password</h2>
      <Field
        id="current-password"
        label="Current password"
        type="password"
        value={current}
        onChange={setCurrent}
      />
      <Field
        id="next-password"
        label="New password"
        type="password"
        value={next}
        onChange={setNext}
        autoComplete="new-password"
      />
      <Field
        id="confirm-password"
        label="Repeat new password"
        type="password"
        value={confirm}
        onChange={setConfirm}
        autoComplete="new-password"
      />
      <ErrorLine error={error} testId="account-error" />
      <button type="submit" data-testid="change-password">
        Change password
      </button>
    </form>
  );
}
