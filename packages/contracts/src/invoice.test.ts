import { describe, expect, it } from 'vitest';
import { DEFAULT_INVOICE_TEMPLATE, renderTemplate } from './invoice.ts';

describe('invoice template (Principal item F)', () => {
  it('fills variables, repeats lines and escapes every value', () => {
    const out = renderTemplate(
      '<h1>{{company.name}}</h1>{{#lines}}<i>{{name}}×{{qty}}</i>{{/lines}}',
      {
        company: { name: 'مقهى <النيل> & Co' },
        lines: [
          { name: 'Latte', qty: '2' },
          { name: '<script>x</script>', qty: '1' },
        ],
      },
    );
    expect(out).toBe(
      '<h1>مقهى &lt;النيل&gt; &amp; Co</h1><i>Latte×2</i><i>&lt;script&gt;x&lt;/script&gt;×1</i>',
    );
  });

  it('conditional and inverted sections; unknown variables render empty', () => {
    const t = '{{#tax}}Tax {{tax}}{{/tax}}{{^tax}}No tax{{/tax}}|{{nope.x}}|';
    expect(renderTemplate(t, { tax: '1.00' })).toBe('Tax 1.00||');
    expect(renderTemplate(t, { tax: '' })).toBe('No tax||');
  });

  it('the default template shows the company name as its header', () => {
    const out = renderTemplate(DEFAULT_INVOICE_TEMPLATE, {
      company: { name: 'Cafe Nile' },
      invoice: { number: 'RCP-desktop-1-20261117-0001' },
      lines: [],
      totals: { total: '12.50' },
    });
    expect(out).toContain('<h2 class="inv-title">Cafe Nile</h2>');
    expect(out).toContain('RCP-desktop-1-20261117-0001');
    expect(out).toContain('Total: 12.50');
  });
});
