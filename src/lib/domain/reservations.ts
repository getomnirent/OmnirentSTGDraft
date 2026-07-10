import { parseISO } from 'date-fns';

// Reservation date-overlap logic (§3.2 / §8.4). Inventory is 1: two active reservations
// must never overlap on the same listing. Intervals are [checkin, checkout) — checkout
// is exclusive, so a same-day turnover (A checkout == B checkin) does NOT overlap.
//
// The database exclusion constraint is the authority; this mirror is for pre-flight
// validation and unit testing.

export interface DateInterval {
  checkin: string | Date; // inclusive
  checkout: string | Date; // exclusive
}

function toDate(v: string | Date): Date {
  return typeof v === 'string' ? parseISO(v) : v;
}

export function overlaps(a: DateInterval, b: DateInterval): boolean {
  const aIn = toDate(a.checkin);
  const aOut = toDate(a.checkout);
  const bIn = toDate(b.checkin);
  const bOut = toDate(b.checkout);
  // [aIn, aOut) intersects [bIn, bOut)  ⇔  aIn < bOut && bIn < aOut
  return aIn < bOut && bIn < aOut;
}

// Does `candidate` overlap any existing active interval?
export function hasConflict(candidate: DateInterval, existing: DateInterval[]): boolean {
  return existing.some((e) => overlaps(candidate, e));
}

export function isValidRange(i: DateInterval): boolean {
  return toDate(i.checkout) > toDate(i.checkin);
}
