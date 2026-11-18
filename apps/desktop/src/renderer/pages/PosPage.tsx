import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_TAX_RATE_BP,
  ERROR_CODES,
  formatMinor,
  parseMinor,
  priceSale,
  renderTemplate,
  type CafeBridge,
  type CompanyProfile,
  type CustomerPick,
  type Product,
  type Sale,
  type SessionUser,
} from '@cafe-erp/contracts';
import type { RpcError } from '@cafe-erp/contracts/errors';
import { ErrorLine, run } from '../ui.tsx';

interface CartLine {
  product: Product;
  qty: string;
}

/** Template data for a sale (Principal item F). */
export function invoiceData(sale: Sale, company: CompanyProfile) {
  return {
    company: {
      name: company.companyName,
      phone: company.phone,
      address: company.address,
      taxNumber: company.taxNumber,
      footer: company.invoiceFooter,
    },
    invoice: {
      number: sale.number,
      date: new Date(sale.at).toLocaleString(),
      cashier: sale.byName,
    },
    lines: sale.lines.map((l) => ({
      name: l.name,
      sku: l.sku,
      qty: formatMinor(l.quantityMilli, 3).replace(/\.?0+$/, ''),
      unitPrice: formatMinor(l.unitPriceMinor),
      total: formatMinor(l.grossMinor),
    })),
    totals: {
      subtotal: formatMinor(sale.subtotalMinor),
      discount: formatMinor(sale.discountMinor),
      tax: formatMinor(sale.taxMinor),
      total: formatMinor(sale.totalMinor),
    },
    payment: {
      method: sale.payment.method,
      tendered: formatMinor(sale.payment.tenderedMinor),
      change: formatMinor(sale.payment.changeMinor),
    },
  };
}

/** Prints the receipt through the Windows printer driver (thermal printers included). */
export function Receipt({ sale, company }: { sale: Sale; company: CompanyProfile }) {
  const html = renderTemplate(company.invoiceTemplate, invoiceData(sale, company));
  return (
    <div className="print-area" data-testid="receipt">
      {/* Values are escaped by renderTemplate; the template is Admin-authored; CSP blocks scripts. */}
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

export function PosPage({ bridge, user }: { bridge: CafeBridge; user: SessionUser }) {
  const [products, setProducts] = useState<Product[]>([]);
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState('');
  const [method, setMethod] = useState<'cash' | 'card'>('cash');
  const [tendered, setTendered] = useState('');
  const [last, setLast] = useState<Sale | null>(null);
  const [sales, setSales] = useState<Sale[]>([]);
  const [error, setError] = useState<RpcError | null>(null);
  const [customer, setCustomer] = useState<CustomerPick | null>(null);
  const [found, setFound] = useState<CustomerPick[]>([]);
  const [who, setWho] = useState('');
  const canDiscount = user.permissions.includes('discount.withinLimit');
  const canRefund = user.permissions.includes('sale.refund');

  const load = useCallback(async () => {
    const [p, c, s] = await Promise.all([
      run(() => bridge.api('products.list', {})),
      run(() => bridge.api('settings.get', {})),
      run(() => bridge.api('sales.list', {})),
    ]);
    if (p.ok) setProducts(p.data.filter((x) => x.active));
    if (c.ok) setCompany(c.data);
    if (s.ok) setSales(s.data);
  }, [bridge]);
  useEffect(() => {
    void load();
  }, [load]);

  const matches = products
    .filter((p) => {
      const q = search.trim().toLowerCase();
      return (
        q === '' || p.name.toLowerCase().includes(q) || p.sku.toLowerCase() === q || p.barcode === q
      );
    })
    .slice(0, 24);

  const add = (p: Product) => {
    setLast(null);
    const i = cart.findIndex((l) => l.product.id === p.id);
    if (i < 0) setCart([...cart, { product: p, qty: '1' }]);
    else setCart(cart.map((l, j) => (j === i ? { ...l, qty: String(Number(l.qty) + 1) } : l)));
  };

  const preview = useMemo(() => {
    const lines = cart.map((l) => ({
      unitPriceMinor: l.product.priceMinor,
      quantityMilli: parseMinor(l.qty, 3) ?? 0,
    }));
    return priceSale(lines, parseMinor(discount) ?? 0, DEFAULT_TAX_RATE_BP);
  }, [cart, discount]);

  const pay = async () => {
    const lines = cart.map((l) => ({
      productId: l.product.id,
      quantityMilli: parseMinor(l.qty, 3) ?? 0,
    }));
    const discountMinor = discount === '' ? 0 : parseMinor(discount);
    const tenderedMinor =
      method === 'cash'
        ? parseMinor(tendered === '' ? formatMinor(preview.totalMinor) : tendered)
        : 0;
    if (
      lines.some((l) => l.quantityMilli <= 0) ||
      discountMinor === null ||
      tenderedMinor === null
    ) {
      setError({ code: ERROR_CODES.VALIDATION_ERROR, message: 'Check quantities and amounts.' });
      return;
    }
    const r = await run(() =>
      bridge.api('pos.sell', {
        lines,
        discountMinor,
        customerId: customer?.id ?? null,
        payment: { method, tenderedMinor },
      }),
    );
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setError(null);
    setLast(r.data);
    setCart([]);
    setDiscount('');
    setTendered('');
    setCustomer(null);
    await load();
  };

  const findCustomer = async (q: string) => {
    setWho(q);
    if (q.trim().length < 2) {
      setFound([]);
      return;
    }
    const r = await run(() => bridge.api('customers.search', { q }));
    if (r.ok) setFound(r.data);
  };
  const pick = (c: CustomerPick) => {
    setCustomer(c);
    setFound([]);
    setWho('');
    // The customer's discount, as an amount the cashier can still change (Store Node checks limits).
    if (c.discountBp > 0 && canDiscount) {
      setDiscount(formatMinor(Math.floor((preview.subtotalMinor * c.discountBp) / 10_000)));
    }
  };

  const giveBack = async (sale: Sale) => {
    const reason = window.prompt(`Reason for returning ${sale.number}?`);
    if (reason === null || reason.trim() === '') return;
    const lines = sale.lines
      .filter((l) => l.quantityMilli > l.returnedMilli)
      .map((l) => ({ productId: l.productId, quantityMilli: l.quantityMilli - l.returnedMilli }));
    const r = await run(() => bridge.api('sales.return', { saleId: sale.id, lines, reason }));
    setError(r.ok ? null : r.error);
    await load();
  };

  return (
    <section data-testid="page-pos" className="pos">
      <div className="pos-products">
        <h2>Sell</h2>
        <input
          aria-label="Search products"
          data-testid="pos-search"
          placeholder="Name, SKU or barcode"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && matches[0] !== undefined) {
              add(matches[0]);
              setSearch('');
            }
          }}
        />
        <div className="pos-grid">
          {matches.map((p) => (
            <button
              key={p.id}
              type="button"
              data-testid={`pos-add-${p.sku}`}
              onClick={() => {
                add(p);
              }}
            >
              {p.name}
              <br />
              <small>{formatMinor(p.priceMinor)}</small>
            </button>
          ))}
        </div>
      </div>
      <div className="pos-cart card">
        <h3>Cart</h3>
        <p className="field">
          {customer === null ? (
            <>
              <input
                aria-label="Customer name or phone"
                data-testid="pos-customer"
                placeholder="Customer (optional)"
                value={who}
                onChange={(e) => void findCustomer(e.target.value)}
              />
              {found.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    pick(c);
                  }}
                >
                  {c.name} {c.phone}
                </button>
              ))}
            </>
          ) : (
            <>
              Customer: <strong>{customer.name}</strong> ({customer.loyaltyPoints} points){' '}
              <button
                type="button"
                onClick={() => {
                  setCustomer(null);
                }}
              >
                ×
              </button>
            </>
          )}
        </p>
        <table>
          <tbody>
            {cart.map((l, i) => (
              <tr key={l.product.id}>
                <td>{l.product.name}</td>
                <td>
                  <input
                    aria-label={`Quantity of ${l.product.name}`}
                    className="qty"
                    inputMode="decimal"
                    value={l.qty}
                    onChange={(e) => {
                      setCart(cart.map((x, j) => (j === i ? { ...x, qty: e.target.value } : x)));
                    }}
                  />
                </td>
                <td className="num">{formatMinor(preview.lines[i]?.grossMinor ?? 0)}</td>
                <td>
                  <button
                    type="button"
                    aria-label="Remove"
                    onClick={() => {
                      setCart(cart.filter((_, j) => j !== i));
                    }}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {canDiscount && (
          <p className="field">
            <label htmlFor="pos-discount">Discount</label>{' '}
            <input
              id="pos-discount"
              data-testid="pos-discount"
              inputMode="decimal"
              value={discount}
              onChange={(e) => {
                setDiscount(e.target.value);
              }}
            />
          </p>
        )}
        <p className="total" data-testid="pos-total">
          Total {formatMinor(preview.totalMinor)}{' '}
          <small>(VAT incl. {formatMinor(preview.taxMinor)})</small>
        </p>
        <p role="radiogroup" aria-label="Payment">
          <label>
            <input
              type="radio"
              checked={method === 'cash'}
              onChange={() => {
                setMethod('cash');
              }}
            />{' '}
            Cash
          </label>{' '}
          <label>
            <input
              type="radio"
              data-testid="pos-card"
              checked={method === 'card'}
              onChange={() => {
                setMethod('card');
              }}
            />{' '}
            Card
          </label>
        </p>
        {method === 'cash' && (
          <p className="field">
            <label htmlFor="pos-tendered">Cash received</label>{' '}
            <input
              id="pos-tendered"
              data-testid="pos-tendered"
              inputMode="decimal"
              placeholder={formatMinor(preview.totalMinor)}
              value={tendered}
              onChange={(e) => {
                setTendered(e.target.value);
              }}
            />
          </p>
        )}
        <ErrorLine error={error} testId="pos-error" />
        <button
          type="button"
          className="primary"
          data-testid="pos-pay"
          disabled={cart.length === 0}
          onClick={() => void pay()}
        >
          Pay
        </button>
        {last !== null && company !== null && (
          <div data-testid="pos-done">
            <p>
              Sale <strong data-testid="pos-number">{last.number}</strong> · change{' '}
              <strong data-testid="pos-change">{formatMinor(last.payment.changeMinor)}</strong>
            </p>
            <button
              type="button"
              data-testid="pos-print"
              onClick={() => {
                window.print();
              }}
            >
              Print receipt
            </button>
            <Receipt sale={last} company={company} />
          </div>
        )}
      </div>
      <div className="pos-history">
        <h3>Today&apos;s sales</h3>
        <table>
          <tbody>
            {sales.map((s) => (
              <tr key={s.id}>
                <td>{s.number}</td>
                <td>{s.byName}</td>
                <td className="num">{formatMinor(s.totalMinor)}</td>
                <td>{s.refundedMinor > 0 ? `returned ${formatMinor(s.refundedMinor)}` : ''}</td>
                <td>
                  {canRefund && s.refundedMinor < s.totalMinor && (
                    <button type="button" onClick={() => void giveBack(s)}>
                      Return
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
