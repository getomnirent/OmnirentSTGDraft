import { formatInTimeZone, toZonedTime } from 'date-fns-tz';
import { BUSINESS_TIMEZONE } from '@/lib/env';

// UTC everywhere + a separate hotel-local business date (MVP.md §3.4).
// Timezone is fixed Africa/Cairo. Never derive "today" from the server's local clock.

// The current business date in Africa/Cairo as a midnight-anchored Date (local wall time).
export function businessToday(): Date {
  const iso = formatInTimeZone(new Date(), BUSINESS_TIMEZONE, 'yyyy-MM-dd');
  return new Date(`${iso}T00:00:00`);
}

// The business date (YYYY-MM-DD) for a given instant.
export function businessDate(instant: Date = new Date()): string {
  return formatInTimeZone(instant, BUSINESS_TIMEZONE, 'yyyy-MM-dd');
}

export function toBusinessZoned(instant: Date): Date {
  return toZonedTime(instant, BUSINESS_TIMEZONE);
}
