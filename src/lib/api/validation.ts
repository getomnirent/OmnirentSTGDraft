import { z } from 'zod';

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');

export const manualReservationSchema = z
  .object({
    listingId: z.string().uuid(),
    source: z.enum(['manual', 'broker', 'repeat_guest']),
    checkin: dateStr,
    checkout: dateStr,
    guestName: z.string().min(1),
    guestEmail: z.string().email().optional().nullable(),
    guestPhone: z.string().optional().nullable(),
    currency: z.string().length(3),
    amountMinor: z.number().int().nonnegative().optional().nullable(),
    notes: z.string().optional().nullable(),
    // B2B capture-only (§9.2)
    b2bTaxId: z.string().optional().nullable(),
    b2bAddress: z.string().optional().nullable(),
    b2bCompanyName: z.string().optional().nullable(),
  })
  .refine((v) => v.checkout > v.checkin, { message: 'checkout must be after checkin' });

export const calendarOpSchema = z
  .object({
    listingId: z.string().uuid(),
    dateFrom: dateStr,
    dateTo: dateStr,
    op: z.enum(['set_price', 'block', 'clear']),
    rateMinor: z.number().int().positive().optional(),
    reason: z.string().optional(),
  })
  .refine((v) => v.dateTo >= v.dateFrom, { message: 'dateTo must be >= dateFrom' })
  .refine((v) => v.op !== 'set_price' || typeof v.rateMinor === 'number', {
    message: 'rateMinor required for set_price',
  });

export const connectSchema = z.object({
  channels: z.array(z.enum(['booking_com', 'airbnb'])).min(1),
});

export const leadSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  phone: z.string().optional(),
  companyName: z.string().optional(),
  approxUnitCount: z.number().int().positive().optional(),
});

export const editGuestSchema = z.object({
  guestName: z.string().optional().nullable(),
  guestEmail: z.string().email().optional().nullable(),
  guestPhone: z.string().optional().nullable(),
  b2bTaxId: z.string().optional().nullable(),
  b2bAddress: z.string().optional().nullable(),
  b2bCompanyName: z.string().optional().nullable(),
});
