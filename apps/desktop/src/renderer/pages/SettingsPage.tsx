import { useEffect, useState, type SyntheticEvent } from 'react';
import type { CafeBridge, CompanyProfile } from '@cafe-erp/contracts';
import type { RpcError } from '@cafe-erp/contracts/errors';
import { ErrorLine, Field, run } from '../ui.tsx';

/** Company profile: printed on invoices (Phase 2.0). Admin only (`admin.settings`). */
export function SettingsPage({ bridge }: { bridge: CafeBridge }) {
  const [p, setP] = useState<CompanyProfile | null>(null);
  const [error, setError] = useState<RpcError | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    void run(() => bridge.api('settings.get', {})).then((r) => {
      if (r.ok) setP(r.data);
      else setError(r.error);
    });
  }, [bridge]);

  if (p === null)
    return error === null ? <p role="status">Loading…</p> : <ErrorLine error={error} />;
  const set = (k: keyof CompanyProfile) => (v: string) => {
    setSaved(false);
    setP({ ...p, [k]: v });
  };

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault();
    const r = await run(() => bridge.api('settings.update', p));
    if (r.ok) {
      setP(r.data);
      setError(null);
      setSaved(true);
    } else setError(r.error);
  };

  return (
    <form data-testid="page-settings" onSubmit={(e) => void submit(e)}>
      <h2>Company</h2>
      <Field
        id="company-name"
        label="Company name"
        value={p.companyName}
        onChange={set('companyName')}
      />
      <Field
        id="company-phone"
        label="Phone"
        value={p.phone}
        onChange={set('phone')}
        required={false}
      />
      <Field
        id="company-address"
        label="Address"
        value={p.address}
        onChange={set('address')}
        required={false}
      />
      <Field
        id="company-tax"
        label="Tax number"
        value={p.taxNumber}
        onChange={set('taxNumber')}
        required={false}
      />
      <Field id="company-currency" label="Currency" value={p.currency} onChange={set('currency')} />
      <p className="field">
        <label htmlFor="company-locale">Language</label>{' '}
        <select
          id="company-locale"
          data-testid="company-locale"
          value={p.locale}
          onChange={(e) => {
            set('locale')(e.target.value);
          }}
        >
          <option value="ar-EG">العربية</option>
          <option value="en">English</option>
        </select>
      </p>
      <Field
        id="company-footer"
        label="Invoice footer"
        value={p.invoiceFooter}
        onChange={set('invoiceFooter')}
        required={false}
      />
      <ErrorLine error={error} />
      {saved && (
        <p role="status" data-testid="settings-saved">
          Saved.
        </p>
      )}
      <button type="submit" data-testid="settings-save">
        Save
      </button>
    </form>
  );
}
