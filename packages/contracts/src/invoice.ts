/*
 * Invoice / receipt template (Slice 2.4, Principal item F). A small Mustache-like syntax:
 *   {{path.to.value}}            value, HTML-escaped
 *   {{#lines}} … {{/lines}}      repeat for each item of a list (inside: the item's fields)
 *   {{^field}} … {{/field}}      only when the field is empty or zero
 * Values are always escaped and the template is HTML authored by the Admin; the app's CSP blocks
 * any script. The ESC/POS printer port (Phase 6) renders the same data as text.
 */

export const TEMPLATE_VARIABLES = [
  'company.name',
  'company.phone',
  'company.address',
  'company.taxNumber',
  'company.footer',
  'invoice.number',
  'invoice.date',
  'invoice.cashier',
  'invoice.customer',
  'lines: name, sku, qty, unitPrice, total',
  'totals.subtotal',
  'totals.discount',
  'totals.tax',
  'totals.total',
  'payment.method',
  'payment.tendered',
  'payment.change',
] as const;

export const DEFAULT_INVOICE_TEMPLATE = `<div class="inv">
<h2 class="inv-title">{{company.name}}</h2>
<p class="inv-center">{{company.address}}<br>{{company.phone}}</p>
{{#company.taxNumber}}<p class="inv-center">Tax no. {{company.taxNumber}}</p>{{/company.taxNumber}}
<p>No. {{invoice.number}}<br>{{invoice.date}}<br>Cashier: {{invoice.cashier}}</p>
<table class="inv-lines">
<tr><th>Item</th><th>Qty</th><th>Price</th><th>Total</th></tr>
{{#lines}}<tr><td>{{name}}</td><td>{{qty}}</td><td>{{unitPrice}}</td><td>{{total}}</td></tr>{{/lines}}
</table>
<p>Subtotal: {{totals.subtotal}}<br>Discount: {{totals.discount}}<br><strong>Total: {{totals.total}}</strong><br>VAT included: {{totals.tax}}</p>
<p>Paid ({{payment.method}}): {{payment.tendered}}<br>Change: {{payment.change}}</p>
<p class="inv-center">{{company.footer}}</p>
</div>`;

type Data = Record<string, unknown>;

const ESC: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c] ?? c);

function lookup(data: Data, path: string): unknown {
  let v: unknown = data;
  for (const k of path.split('.')) {
    if (v === null || typeof v !== 'object') return undefined;
    v = (v as Data)[k];
  }
  return v;
}

const empty = (v: unknown) =>
  v === undefined ||
  v === null ||
  v === '' ||
  v === 0 ||
  v === false ||
  (Array.isArray(v) && v.length === 0);

/** Renders the template; unknown variables render empty. */
export function renderTemplate(template: string, data: Data): string {
  const section = /\{\{([#^])([\w.]+)\}\}([\s\S]*?)\{\{\/\2\}\}/g;
  const withSections = template.replace(
    section,
    (_m, kind: string, path: string, inner: string) => {
      const v = lookup(data, path);
      if (kind === '^') return empty(v) ? renderTemplate(inner, data) : '';
      if (Array.isArray(v))
        return v.map((item) => renderTemplate(inner, { ...data, ...(item as Data) })).join('');
      return empty(v) ? '' : renderTemplate(inner, data);
    },
  );
  return withSections.replace(/\{\{([\w.]+)\}\}/g, (_m, path: string) => {
    const v = lookup(data, path);
    return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
      ? escapeHtml(String(v))
      : '';
  });
}
