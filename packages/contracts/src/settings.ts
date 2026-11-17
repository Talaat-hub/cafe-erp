import { z } from 'zod';
import { DEFAULT_INVOICE_TEMPLATE } from './invoice.ts';

/** Company profile printed on invoices and shown in the app (Phase 2.0). */
export const CompanyProfile = z.strictObject({
  companyName: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(30).default(''),
  address: z.string().trim().max(200).default(''),
  taxNumber: z.string().trim().max(40).default(''),
  /** ISO 4217; money is always integer minor units (ADR-005). */
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .default('EGP'),
  locale: z.enum(['ar-EG', 'en']).default('ar-EG'),
  invoiceFooter: z.string().trim().max(300).default(''),
  /** Printed invoice / receipt layout with variables (invoice.ts). */
  invoiceTemplate: z.string().max(20_000).default(DEFAULT_INVOICE_TEMPLATE),
});
export type CompanyProfile = z.infer<typeof CompanyProfile>;

export const DEFAULT_COMPANY_PROFILE: CompanyProfile = {
  companyName: 'Cafe ERP',
  phone: '',
  address: '',
  taxNumber: '',
  currency: 'EGP',
  locale: 'ar-EG',
  invoiceFooter: '',
  invoiceTemplate: DEFAULT_INVOICE_TEMPLATE,
};
