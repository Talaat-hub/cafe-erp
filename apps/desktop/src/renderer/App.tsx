import { useEffect, useState } from 'react';
import { loadAppInfo, type AppInfoState } from './app-info.ts';
import { Auth } from './Auth.tsx';
import {
  HEALTH_POLL_MS,
  backupWarning,
  loadStoreHealth,
  type StoreHealthState,
} from './store-health.ts';

function Maintenance({ state }: { state: Extract<StoreHealthState, { kind: 'maintenance' }> }) {
  // Blocking: while in maintenance nothing else is rendered, so no data can be entered (FND-002).
  return (
    <section role="alert" aria-live="assertive" data-testid="maintenance">
      <h2>Maintenance</h2>
      <p>{state.message}</p>
      <p>
        Support code: <code data-testid="support-code">{state.code}</code>
      </p>
      <p>Retrying automatically…</p>
    </section>
  );
}

export function App() {
  const [info, setInfo] = useState<AppInfoState | null>(null);
  const [health, setHealth] = useState<StoreHealthState | null>(null);

  useEffect(() => {
    void loadAppInfo(window.cafe).then(setInfo);
    let active = true;
    const poll = () => {
      void loadStoreHealth(window.cafe).then((s) => {
        if (active) setHealth(s);
      });
    };
    poll();
    const timer = setInterval(poll, HEALTH_POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <main>
      <h1>Cafe ERP</h1>
      {info?.kind === 'ready' && (
        <p>
          Version <span data-testid="version">{info.info.version}</span>
        </p>
      )}
      {info?.kind === 'error' && (
        <p role="alert" data-testid="error">
          {info.error.code}: {info.error.message}
        </p>
      )}
      {health === null && <p role="status">Checking the store service…</p>}
      {health?.kind === 'maintenance' && <Maintenance state={health} />}
      {health?.kind === 'ok' && backupWarning(health.health) !== null && (
        <p role="alert" data-testid="backup-warning">
          {backupWarning(health.health)}
        </p>
      )}
      {health?.kind === 'ok' && (
        <dl data-testid="health-ok">
          <dt>Store service</dt>
          <dd data-testid="health">OK</dd>
          <dt>Schema</dt>
          <dd data-testid="schema-version">{health.health.schemaVersion}</dd>
        </dl>
      )}
      {health?.kind === 'ok' && health.health.audit === 'broken' && (
        <p role="alert" data-testid="audit-warning">
          The audit trail failed its integrity check. Contact support before closing the day.
        </p>
      )}
      {health?.kind === 'ok' && window.cafe !== undefined && <Auth bridge={window.cafe} />}
    </main>
  );
}
