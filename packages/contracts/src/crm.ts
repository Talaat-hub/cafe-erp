import { z } from 'zod';

/*
 * CRM (Slice 2.5, Principal item C: optional, as complete as reasonable). Customers, tags,
 * interactions, follow-up tasks, purchase history, customer discount and loyalty points.
 * Personal fields are encrypted at rest by the Store Node (item A).
 */
const Id = z.string().min(1).max(64);
const Text = (max: number) => z.string().trim().max(max);

export const CustomerInput = z.strictObject({
  name: Text(120).min(1),
  phone: Text(30).default(''),
  email: Text(120).default(''),
  address: Text(200).default(''),
  notes: Text(1000).default(''),
  tags: z.array(Text(30).min(1)).max(10).default([]),
  /** 1000 = 10% off, offered at the POS when the customer is chosen. */
  discountBp: z.number().int().min(0).max(10_000).default(0),
});
export type CustomerInput = z.infer<typeof CustomerInput>;

export const Customer = CustomerInput.extend({
  id: Id,
  active: z.boolean(),
  createdAt: z.string(),
  visits: z.number().int(),
  totalSpentMinor: z.number().int(),
  loyaltyPoints: z.number().int(),
  lastPurchaseAt: z.string().nullable(),
});
export type Customer = z.infer<typeof Customer>;

/** What the POS sees when picking a customer: no address, email or notes. */
export const CustomerPick = z.strictObject({
  id: Id,
  name: z.string(),
  phone: z.string(),
  discountBp: z.number().int(),
  loyaltyPoints: z.number().int(),
});
export type CustomerPick = z.infer<typeof CustomerPick>;

export const INTERACTION_KINDS = [
  'call',
  'visit',
  'whatsapp',
  'email',
  'note',
  'complaint',
] as const;
export const InteractionInput = z.strictObject({
  customerId: Id,
  kind: z.enum(INTERACTION_KINDS),
  text: Text(1000).min(1),
});
export const Interaction = InteractionInput.extend({ id: Id, at: z.string(), by: z.string() });
export type Interaction = z.infer<typeof Interaction>;

export const TaskInput = z.strictObject({
  customerId: Id,
  title: Text(200).min(1),
  dueDay: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export const FollowUp = TaskInput.extend({
  id: Id,
  done: z.boolean(),
  customerName: z.string(),
  createdBy: z.string(),
});
export type FollowUp = z.infer<typeof FollowUp>;

export const CustomerDetail = z.strictObject({
  customer: Customer,
  interactions: z.array(Interaction),
  tasks: z.array(FollowUp),
  purchases: z.array(
    z.strictObject({ id: Id, number: z.string(), at: z.string(), totalMinor: z.number().int() }),
  ),
});
export type CustomerDetail = z.infer<typeof CustomerDetail>;

/** Segments computed from the stored stats (no extra data kept). */
export const SEGMENTS = ['new', 'regular', 'vip', 'inactive'] as const;
export type Segment = (typeof SEGMENTS)[number];
export function segmentOf(
  c: Pick<Customer, 'visits' | 'totalSpentMinor' | 'lastPurchaseAt' | 'createdAt'>,
  now: Date,
): Segment {
  const days = (iso: string) => (now.getTime() - Date.parse(iso)) / 86_400_000;
  if (c.lastPurchaseAt !== null && days(c.lastPurchaseAt) > 60) return 'inactive';
  if (c.totalSpentMinor >= 500_000 || c.visits >= 20) return 'vip';
  if (days(c.createdAt) <= 30 || c.visits < 3) return 'new';
  return 'regular';
}

/** Loyalty: 1 point per whole 10.00 spent (floor, 05-DOMAIN-RULES: earn rounds down). */
export const loyaltyEarned = (totalMinor: number) => Math.floor(totalMinor / 1000);
