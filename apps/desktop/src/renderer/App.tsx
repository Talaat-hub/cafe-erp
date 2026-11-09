import { useEffect, useState } from 'react';
import type { AppInfo, RpcError } from '@cafe-erp/contracts';

type State =
  { kind: 'loading' } | { kind: 'ready'; info: AppInfo } | { kind: 'error'; error: RpcError };

export function App() {
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    window.cafe.getAppInfo().then(
      (r) => {
        setState(r.ok ? { kind: 'ready', info: r.data } : { kind: 'error', error: r.error });
      },
      () => {
        setState({
          kind: 'error',
          error: { code: 'RPC_TRANSPORT_FAILED', message: 'RPC call failed.' },
        });
      },
    );
  }, []);

  return (
    <main>
      <h1>Cafe ERP</h1>
      {state.kind === 'loading' && <p role="status">Loading…</p>}
      {state.kind === 'error' && (
        <p role="alert" data-testid="error">
          {state.error.code}: {state.error.message}
        </p>
      )}
      {state.kind === 'ready' && (
        <dl>
          <dt>Version</dt>
          <dd data-testid="version">{state.info.version}</dd>
          <dt>Store Node health</dt>
          <dd data-testid="health">{state.info.health} (placeholder until Slice 1.2)</dd>
        </dl>
      )}
    </main>
  );
}
