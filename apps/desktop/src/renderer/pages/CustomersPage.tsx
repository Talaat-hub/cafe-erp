import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import {
  INTERACTION_KINDS,
  formatMinor,
  segmentOf,
  type CafeBridge,
  type Customer,
  type CustomerDetail,
  type FollowUp,
} from '@cafe-erp/contracts';
import type { RpcError } from '@cafe-erp/contracts/errors';
import { ErrorLine, Field, run } from '../ui.tsx';

const EMPTY = { name: '', phone: '', email: '', address: '', notes: '', tags: '', discount: '' };

/** CRM (Slice 2.5): customers, segments, interactions, follow-ups, purchase history. */
export function CustomersPage({ bridge }: { bridge: CafeBridge }) {
  const [list, setList] = useState<Customer[]>([]);
  const [due, setDue] = useState<FollowUp[]>([]);
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState<CustomerDetail | null>(null);
  const [f, setF] = useState(EMPTY);
  const [error, setError] = useState<RpcError | null>(null);

  const load = useCallback(async () => {
    const [c, d] = await Promise.all([
      run(() => bridge.api('customers.list', {})),
      run(() => bridge.api('customers.dueTasks', {})),
    ]);
    if (c.ok) setList(c.data);
    else setError(c.error);
    if (d.ok) setDue(d.data);
  }, [bridge]);
  useEffect(() => {
    void load();
  }, [load]);

  const show = async (id: string) => {
    const r = await run(() => bridge.api('customers.detail', { id }));
    if (r.ok) setOpen(r.data);
    else setError(r.error);
  };

  const create = async (e: SyntheticEvent) => {
    e.preventDefault();
    const pct = f.discount === '' ? 0 : Math.round(Number(f.discount) * 100);
    if (!Number.isInteger(pct) || pct < 0 || pct > 10_000) {
      setError({ code: 'VALIDATION_ERROR', message: 'Discount: a percentage from 0 to 100.' });
      return;
    }
    const r = await run(() =>
      bridge.api('customers.create', {
        name: f.name,
        phone: f.phone,
        email: f.email,
        address: f.address,
        notes: f.notes,
        tags: f.tags
          .split(',')
          .map((t) => t.trim())
          .filter((t) => t !== ''),
        discountBp: pct,
      }),
    );
    setError(r.ok ? null : r.error);
    if (r.ok) {
      setF(EMPTY);
      await load();
    }
  };

  const now = new Date();
  const shown = list.filter((c) => {
    const q = filter.trim().toLowerCase();
    return (
      q === '' ||
      c.name.toLowerCase().includes(q) ||
      c.phone.includes(q) ||
      c.tags.some((t) => t.toLowerCase() === q) ||
      segmentOf(c, now) === q
    );
  });

  return (
    <section data-testid="page-customers">
      <h2>Customers</h2>
      {due.length > 0 && (
        <div className="card" data-testid="due-tasks">
          <h3>Follow-ups due</h3>
          <ul>
            {due.map((t) => (
              <li key={t.id}>
                {t.dueDay} · {t.customerName}: {t.title}{' '}
                <button
                  type="button"
                  onClick={() =>
                    void run(() => bridge.api('customers.taskDone', { id: t.id })).then(load)
                  }
                >
                  Done
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <input
        aria-label="Filter customers"
        placeholder="Name, phone, tag or segment (new, regular, vip, inactive)"
        value={filter}
        onChange={(e) => {
          setFilter(e.target.value);
        }}
      />
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Phone</th>
            <th>Segment</th>
            <th className="num">Visits</th>
            <th className="num">Spent</th>
            <th className="num">Points</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((c) => (
            <tr
              key={c.id}
              data-testid="customer-row"
              onClick={() => void show(c.id)}
              className="clickable"
            >
              <td>
                {c.name} {c.active ? '' : '(inactive)'} {c.tags.map((t) => `#${t}`).join(' ')}
              </td>
              <td>{c.phone}</td>
              <td>{segmentOf(c, now)}</td>
              <td className="num">{c.visits}</td>
              <td className="num">{formatMinor(c.totalSpentMinor)}</td>
              <td className="num">{c.loyaltyPoints}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {open !== null && (
        <Detail bridge={bridge} d={open} reload={() => void show(open.customer.id).then(load)} />
      )}
      <form onSubmit={(e) => void create(e)} data-testid="customer-form">
        <h3>Add a customer</h3>
        <Field
          id="cust-name"
          label="Name"
          value={f.name}
          onChange={(v) => {
            setF({ ...f, name: v });
          }}
        />
        <Field
          id="cust-phone"
          label="Phone"
          value={f.phone}
          required={false}
          onChange={(v) => {
            setF({ ...f, phone: v });
          }}
        />
        <Field
          id="cust-email"
          label="Email"
          value={f.email}
          required={false}
          onChange={(v) => {
            setF({ ...f, email: v });
          }}
        />
        <Field
          id="cust-address"
          label="Address"
          value={f.address}
          required={false}
          onChange={(v) => {
            setF({ ...f, address: v });
          }}
        />
        <Field
          id="cust-tags"
          label="Tags (comma separated)"
          value={f.tags}
          required={false}
          onChange={(v) => {
            setF({ ...f, tags: v });
          }}
        />
        <Field
          id="cust-discount"
          label="Discount %"
          value={f.discount}
          inputMode="decimal"
          required={false}
          onChange={(v) => {
            setF({ ...f, discount: v });
          }}
        />
        <Field
          id="cust-notes"
          label="Notes"
          value={f.notes}
          required={false}
          onChange={(v) => {
            setF({ ...f, notes: v });
          }}
        />
        <ErrorLine error={error} testId="customers-error" />
        <button type="submit" data-testid="cust-add">
          Add customer
        </button>
      </form>
    </section>
  );
}

function Detail({
  bridge,
  d,
  reload,
}: {
  bridge: CafeBridge;
  d: CustomerDetail;
  reload: () => void;
}) {
  const [kind, setKind] = useState<(typeof INTERACTION_KINDS)[number]>('call');
  const [text, setText] = useState('');
  const [task, setTask] = useState('');
  const [due, setDue] = useState(new Date().toISOString().slice(0, 10));
  const c = d.customer;
  return (
    <div className="card" data-testid="customer-detail">
      <h3>
        {c.name} · {c.phone} · {c.email}
      </h3>
      <p>
        {c.address} {c.notes !== '' && `· ${c.notes}`} · discount {c.discountBp / 100}% ·{' '}
        {c.loyaltyPoints} points{' '}
        <button
          type="button"
          onClick={() =>
            void run(() =>
              bridge.api('customers.update', { id: c.id, changes: { ...c, active: !c.active } }),
            ).then(reload)
          }
        >
          {c.active ? 'Deactivate' : 'Activate'}
        </button>
      </p>
      <h4>Log an interaction</h4>
      <p>
        <select
          aria-label="Interaction kind"
          value={kind}
          onChange={(e) => {
            setKind(e.target.value as typeof kind);
          }}
        >
          {INTERACTION_KINDS.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>{' '}
        <input
          aria-label="Interaction text"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
          }}
        />{' '}
        <button
          type="button"
          disabled={text.trim() === ''}
          onClick={() =>
            void run(() =>
              bridge.api('customers.interaction', { customerId: c.id, kind, text }),
            ).then(() => {
              setText('');
              reload();
            })
          }
        >
          Save
        </button>
      </p>
      <ul>
        {d.interactions.map((i) => (
          <li key={i.id}>
            {new Date(i.at).toLocaleString()} · {i.kind}: {i.text}
          </li>
        ))}
      </ul>
      <h4>Follow-ups</h4>
      <p>
        <input
          aria-label="Follow-up title"
          value={task}
          onChange={(e) => {
            setTask(e.target.value);
          }}
        />{' '}
        <input
          aria-label="Due day"
          type="date"
          value={due}
          onChange={(e) => {
            setDue(e.target.value);
          }}
        />{' '}
        <button
          type="button"
          disabled={task.trim() === ''}
          onClick={() =>
            void run(() =>
              bridge.api('customers.task', { customerId: c.id, title: task, dueDay: due }),
            ).then(() => {
              setTask('');
              reload();
            })
          }
        >
          Add
        </button>
      </p>
      <ul>
        {d.tasks.map((t) => (
          <li key={t.id}>
            {t.dueDay} · {t.title} {t.done ? '✓' : ''}
          </li>
        ))}
      </ul>
      <h4>Purchases</h4>
      <ul>
        {d.purchases.map((p) => (
          <li key={p.id}>
            {p.number} · {new Date(p.at).toLocaleDateString()} · {formatMinor(p.totalMinor)}
          </li>
        ))}
      </ul>
    </div>
  );
}
