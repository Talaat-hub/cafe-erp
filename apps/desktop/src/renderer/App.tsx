import { useEffect, useState } from 'react';
import { loadAppInfo, type AppInfoState } from './app-info.ts';

type State = { kind: 'loading' } | AppInfoState;

export function App() {
  const [state, setState] = useState<State>({ kind: 'loading' });

  useEffect(() => {
    void loadAppInfo(window.cafe).then(setState);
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
