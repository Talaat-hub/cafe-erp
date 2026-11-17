import type { ReactNode } from 'react';
import type { RpcResult } from '@cafe-erp/contracts';
import { ERROR_CODES, type RpcError } from '@cafe-erp/contracts/errors';

/** Runs a bridge call; never throws (a broken bridge becomes a typed error). */
export async function run<T>(call: () => Promise<RpcResult<T>>): Promise<RpcResult<T>> {
  try {
    return await call();
  } catch {
    return {
      ok: false,
      error: { code: ERROR_CODES.RPC_TRANSPORT_FAILED, message: 'RPC call failed.' },
    };
  }
}

export function ErrorLine({ error, testId }: { error: RpcError | null; testId?: string }) {
  if (error === null) return null;
  return (
    <p role="alert" className="error" data-testid={testId ?? 'auth-error'}>
      {error.message} <code>{error.code}</code>
    </p>
  );
}

export function Field(p: {
  id: string;
  label: string;
  type?: string;
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
  inputMode?: 'numeric' | 'decimal';
  required?: boolean;
}) {
  return (
    <p className="field">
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
        required={p.required ?? true}
      />
    </p>
  );
}

export function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card">
      <h3>{title}</h3>
      {children}
    </section>
  );
}
