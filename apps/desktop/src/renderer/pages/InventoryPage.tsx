import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import {
  ERROR_CODES,
  MANUAL_KINDS,
  formatMinor,
  parseMinor,
  type CafeBridge,
  type Product,
  type SessionUser,
  type StockMovement,
} from '@cafe-erp/contracts';
import type { RpcError } from '@cafe-erp/contracts/errors';
import { ErrorLine, Field, run } from '../ui.tsx';

const KIND_LABEL: Record<string, string> = {
  receive: 'Receive',
  'adjust-in': 'Adjust up',
  'adjust-out': 'Adjust down',
  waste: 'Waste',
  sale: 'Sale',
  return: 'Return',
};

/** Stock levels, movements and low stock (Slice 2.3). Moves need stock.adjust. */
export function InventoryPage({ bridge, user }: { bridge: CafeBridge; user: SessionUser }) {
  const canMove = user.permissions.includes('stock.adjust');
  const [products, setProducts] = useState<Product[]>([]);
  const [history, setHistory] = useState<StockMovement[]>([]);
  const [error, setError] = useState<RpcError | null>(null);
  const [f, setF] = useState({
    productId: '',
    kind: 'receive' as (typeof MANUAL_KINDS)[number],
    qty: '',
    cost: '',
    reason: '',
  });

  const load = useCallback(async () => {
    const [p, h] = await Promise.all([
      run(() => bridge.api('products.list', {})),
      run(() => bridge.api('stock.history', { productId: null, limit: 100 })),
    ]);
    if (p.ok) setProducts(p.data.filter((x) => x.active));
    if (h.ok) setHistory(h.data);
    setError(p.ok ? (h.ok ? null : h.error) : p.error);
  }, [bridge]);
  useEffect(() => {
    void load();
  }, [load]);

  const nameOf = (id: string) => products.find((p) => p.id === id)?.name ?? id;

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault();
    const quantityMilli = parseMinor(f.qty, 3);
    const unitCostMinor = f.kind === 'receive' && f.cost !== '' ? parseMinor(f.cost) : null;
    if (
      quantityMilli === null ||
      quantityMilli === 0 ||
      (f.cost !== '' && unitCostMinor === null && f.kind === 'receive')
    ) {
      setError({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Quantity: up to 3 decimals; cost: up to 2.',
      });
      return;
    }
    const r = await run(() =>
      bridge.api('stock.move', {
        productId: f.productId,
        kind: f.kind,
        quantityMilli,
        unitCostMinor,
        reason: f.reason,
      }),
    );
    setError(r.ok ? null : r.error);
    if (r.ok) {
      setF({ ...f, qty: '', cost: '', reason: '' });
      await load();
    }
  };

  return (
    <section data-testid="page-inventory">
      <h2>Inventory</h2>
      <table>
        <thead>
          <tr>
            <th>Product</th>
            <th className="num">In stock</th>
            <th className="num">Low level</th>
            <th className="num">Avg cost</th>
          </tr>
        </thead>
        <tbody>
          {products.map((p) => {
            const low = p.minStockMilli > 0 && p.stockMilli <= p.minStockMilli;
            return (
              <tr key={p.id} data-testid={`stock-row-${p.sku}`} className={low ? 'error' : ''}>
                <td>
                  {p.name} {low ? '(low)' : ''}
                </td>
                <td className="num">{formatMinor(p.stockMilli, 3)}</td>
                <td className="num">{formatMinor(p.minStockMilli, 3)}</td>
                <td className="num">{formatMinor(p.costMinor)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {canMove && (
        <form onSubmit={(e) => void submit(e)} data-testid="stock-form">
          <h3>Record a movement</h3>
          <p className="field">
            <label htmlFor="stock-product">Product</label>{' '}
            <select
              id="stock-product"
              data-testid="stock-product"
              required
              value={f.productId}
              onChange={(e) => {
                setF({ ...f, productId: e.target.value });
              }}
            >
              <option value="">Choose…</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </p>
          <p className="field">
            <label htmlFor="stock-kind">Movement</label>{' '}
            <select
              id="stock-kind"
              data-testid="stock-kind"
              value={f.kind}
              onChange={(e) => {
                setF({ ...f, kind: e.target.value as (typeof MANUAL_KINDS)[number] });
              }}
            >
              {MANUAL_KINDS.map((k) => (
                <option key={k} value={k}>
                  {KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </p>
          <Field
            id="stock-qty"
            label="Quantity"
            value={f.qty}
            inputMode="decimal"
            onChange={(v) => {
              setF({ ...f, qty: v });
            }}
          />
          {f.kind === 'receive' && (
            <Field
              id="stock-cost"
              label="Unit cost"
              value={f.cost}
              inputMode="decimal"
              required={false}
              onChange={(v) => {
                setF({ ...f, cost: v });
              }}
            />
          )}
          <Field
            id="stock-reason"
            label="Reason / note"
            value={f.reason}
            required={false}
            onChange={(v) => {
              setF({ ...f, reason: v });
            }}
          />
          <ErrorLine error={error} testId="stock-error" />
          <button type="submit" data-testid="stock-submit">
            Save movement
          </button>
        </form>
      )}
      <h3>Recent movements</h3>
      <table>
        <thead>
          <tr>
            <th>When</th>
            <th>Product</th>
            <th>Movement</th>
            <th className="num">Change</th>
            <th className="num">After</th>
            <th>Note</th>
          </tr>
        </thead>
        <tbody>
          {history.map((m) => (
            <tr key={m.id}>
              <td>{new Date(m.at).toLocaleString()}</td>
              <td>{nameOf(m.productId)}</td>
              <td>{KIND_LABEL[m.kind] ?? m.kind}</td>
              <td className="num">{formatMinor(m.deltaMilli, 3)}</td>
              <td className="num">{formatMinor(m.balanceAfterMilli, 3)}</td>
              <td>{m.reason || m.reference}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
