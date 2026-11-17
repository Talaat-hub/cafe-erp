import { useCallback, useEffect, useState, type SyntheticEvent } from 'react';
import {
  ERROR_CODES,
  formatMinor,
  parseMinor,
  type CafeBridge,
  type Category,
  type OpInput,
  type Product,
  type SessionUser,
  type Unit,
} from '@cafe-erp/contracts';
import type { RpcError } from '@cafe-erp/contracts/errors';
import { ErrorLine, Field, run } from '../ui.tsx';

type Tab = 'products' | 'categories' | 'units';
const TAB_LABEL: Record<Tab, string> = {
  products: 'Products',
  categories: 'Categories',
  units: 'Units',
};

/** Catalog (Slice 2.2). Everyone with catalog.view reads; menu.change (Admin, Manager) edits. */
export function CatalogPage({ bridge, user }: { bridge: CafeBridge; user: SessionUser }) {
  const canEdit = user.permissions.includes('menu.change');
  const [tab, setTab] = useState<Tab>('products');
  const [categories, setCategories] = useState<Category[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [error, setError] = useState<RpcError | null>(null);

  const load = useCallback(async () => {
    const [c, u, p] = await Promise.all([
      run(() => bridge.api('categories.list', {})),
      run(() => bridge.api('units.list', {})),
      run(() => bridge.api('products.list', {})),
    ]);
    if (c.ok) setCategories(c.data);
    if (u.ok) setUnits(u.data);
    if (p.ok) setProducts(p.data);
    setError(c.ok ? (u.ok ? (p.ok ? null : p.error) : u.error) : c.error);
  }, [bridge]);
  useEffect(() => {
    void load();
  }, [load]);

  const after = async (r: { ok: true } | { ok: false; error: RpcError }) => {
    setError(r.ok ? null : r.error);
    if (r.ok) await load();
    return r.ok;
  };

  return (
    <section data-testid="page-catalog">
      <h2>Catalog</h2>
      <p role="tablist">
        {(['products', 'categories', 'units'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            data-testid={`tab-${t}`}
            aria-selected={tab === t}
            onClick={() => {
              setTab(t);
            }}
          >
            {TAB_LABEL[t]}
          </button>
        ))}
      </p>
      <ErrorLine error={error} testId="catalog-error" />
      {tab === 'categories' && (
        <SimpleList
          kind="categories"
          rows={categories.map((c) => ({ id: c.id, label: c.name, active: c.active }))}
          canEdit={canEdit}
          onCreate={async (name) =>
            after(await run(() => bridge.api('categories.create', { name })))
          }
          onToggle={async (id, active) =>
            after(await run(() => bridge.api('categories.update', { id, changes: { active } })))
          }
          onDelete={async (id) => after(await run(() => bridge.api('categories.delete', { id })))}
        />
      )}
      {tab === 'units' && (
        <SimpleList
          kind="units"
          rows={units.map((u) => ({
            id: u.id,
            label: `${u.name} (${u.abbreviation})`,
            active: u.active,
          }))}
          canEdit={canEdit}
          withAbbreviation
          onCreate={async (name, abbreviation) =>
            after(
              await run(() =>
                bridge.api('units.create', { name, abbreviation: abbreviation ?? name }),
              ),
            )
          }
          onToggle={async (id, active) =>
            after(await run(() => bridge.api('units.update', { id, changes: { active } })))
          }
          onDelete={async (id) => after(await run(() => bridge.api('units.delete', { id })))}
        />
      )}
      {tab === 'products' && (
        <Products
          products={products}
          categories={categories}
          units={units}
          canEdit={canEdit}
          setError={setError}
          create={async (input) => after(await run(() => bridge.api('products.create', input)))}
          toggle={async (id, active) =>
            after(await run(() => bridge.api('products.update', { id, changes: { active } })))
          }
          remove={async (id) => after(await run(() => bridge.api('products.delete', { id })))}
        />
      )}
    </section>
  );
}

function SimpleList(p: {
  kind: string;
  rows: { id: string; label: string; active: boolean }[];
  canEdit: boolean;
  withAbbreviation?: boolean;
  onCreate: (name: string, abbreviation?: string) => Promise<boolean>;
  onToggle: (id: string, active: boolean) => Promise<boolean>;
  onDelete: (id: string) => Promise<boolean>;
}) {
  const [name, setName] = useState('');
  const [abbr, setAbbr] = useState('');
  const submit = async (e: SyntheticEvent) => {
    e.preventDefault();
    if (await p.onCreate(name, p.withAbbreviation === true ? abbr : undefined)) {
      setName('');
      setAbbr('');
    }
  };
  return (
    <>
      <table>
        <tbody>
          {p.rows.map((r) => (
            <tr key={r.id} data-testid={`${p.kind}-row`}>
              <td>{r.label}</td>
              <td>{r.active ? 'active' : 'inactive'}</td>
              <td>
                {p.canEdit && (
                  <>
                    <button type="button" onClick={() => void p.onToggle(r.id, !r.active)}>
                      {r.active ? 'Deactivate' : 'Activate'}
                    </button>{' '}
                    <button
                      type="button"
                      data-testid={`${p.kind}-delete`}
                      onClick={() => {
                        if (window.confirm(`Delete ${r.label}?`)) void p.onDelete(r.id);
                      }}
                    >
                      Delete
                    </button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {p.canEdit && (
        <form onSubmit={(e) => void submit(e)}>
          <Field id={`${p.kind}-name`} label="Name" value={name} onChange={setName} />
          {p.withAbbreviation === true && (
            <Field id={`${p.kind}-abbr`} label="Short name" value={abbr} onChange={setAbbr} />
          )}
          <button type="submit" data-testid={`${p.kind}-add`}>
            Add
          </button>
        </form>
      )}
    </>
  );
}

const EMPTY = {
  name: '',
  sku: '',
  barcode: '',
  categoryId: '',
  unitId: '',
  price: '',
  cost: '',
  min: '',
};

function Products(p: {
  products: Product[];
  categories: Category[];
  units: Unit[];
  canEdit: boolean;
  setError: (e: RpcError | null) => void;
  create: (input: OpInput<'products.create'>) => Promise<boolean>;
  toggle: (id: string, active: boolean) => Promise<boolean>;
  remove: (id: string) => Promise<boolean>;
}) {
  const [f, setF] = useState(EMPTY);
  const set = (k: keyof typeof EMPTY) => (v: string) => {
    setF({ ...f, [k]: v });
  };
  const nameOf = (list: { id: string; name: string }[], id: string | null) =>
    list.find((x) => x.id === id)?.name ?? '—';

  const submit = async (e: SyntheticEvent) => {
    e.preventDefault();
    const price = parseMinor(f.price);
    const cost = f.cost === '' ? 0 : parseMinor(f.cost);
    const min = f.min === '' ? 0 : parseMinor(f.min, 3);
    if (price === null || cost === null || min === null) {
      p.setError({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Amounts: digits, up to 2 decimals.',
      });
      return;
    }
    const ok = await p.create({
      name: f.name,
      sku: f.sku,
      barcode: f.barcode,
      categoryId: f.categoryId === '' ? null : f.categoryId,
      unitId: f.unitId === '' ? null : f.unitId,
      priceMinor: price,
      costMinor: cost,
      minStockMilli: min,
    });
    if (ok) setF(EMPTY);
  };

  return (
    <>
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>SKU</th>
            <th>Category</th>
            <th className="num">Price</th>
            <th className="num">Stock</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {p.products.map((x) => (
            <tr key={x.id} data-testid={`product-row-${x.sku}`}>
              <td>
                {x.name} {x.active ? '' : '(inactive)'}
              </td>
              <td>{x.sku}</td>
              <td>{nameOf(p.categories, x.categoryId)}</td>
              <td className="num">{formatMinor(x.priceMinor)}</td>
              <td className={x.stockMilli < x.minStockMilli ? 'num error' : 'num'}>
                {formatMinor(x.stockMilli, 3)} {nameOf(p.units, x.unitId)}
              </td>
              <td>
                {p.canEdit && (
                  <>
                    <button type="button" onClick={() => void p.toggle(x.id, !x.active)}>
                      {x.active ? 'Deactivate' : 'Activate'}
                    </button>{' '}
                    <button
                      type="button"
                      data-testid={`product-delete-${x.sku}`}
                      onClick={() => {
                        if (window.confirm(`Delete ${x.name}?`)) void p.remove(x.id);
                      }}
                    >
                      Delete
                    </button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {p.canEdit && (
        <form onSubmit={(e) => void submit(e)} data-testid="product-form">
          <h3>Add a product</h3>
          <Field id="product-name" label="Name" value={f.name} onChange={set('name')} />
          <Field id="product-sku" label="SKU" value={f.sku} onChange={set('sku')} />
          <Field
            id="product-barcode"
            label="Barcode"
            value={f.barcode}
            onChange={set('barcode')}
            required={false}
          />
          <p className="field">
            <label htmlFor="product-category">Category</label>{' '}
            <select
              id="product-category"
              data-testid="product-category"
              value={f.categoryId}
              onChange={(e) => {
                set('categoryId')(e.target.value);
              }}
            >
              <option value="">—</option>
              {p.categories
                .filter((c) => c.active)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </p>
          <p className="field">
            <label htmlFor="product-unit">Unit</label>{' '}
            <select
              id="product-unit"
              data-testid="product-unit"
              value={f.unitId}
              onChange={(e) => {
                set('unitId')(e.target.value);
              }}
            >
              <option value="">—</option>
              {p.units
                .filter((u) => u.active)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
            </select>
          </p>
          <Field
            id="product-price"
            label="Price"
            value={f.price}
            onChange={set('price')}
            inputMode="decimal"
          />
          <Field
            id="product-cost"
            label="Cost"
            value={f.cost}
            onChange={set('cost')}
            inputMode="decimal"
            required={false}
          />
          <Field
            id="product-min"
            label="Low-stock level"
            value={f.min}
            onChange={set('min')}
            inputMode="decimal"
            required={false}
          />
          <button type="submit" data-testid="product-add">
            Add product
          </button>
        </form>
      )}
    </>
  );
}
