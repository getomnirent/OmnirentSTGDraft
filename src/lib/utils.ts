import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Format minor units (integer) as a currency string. Display helper only — FX-converted
// amounts are never displayed anywhere yet (§9.3).
export function formatMinor(minor: number | null | undefined, currency: string): string {
  if (minor == null) return '—';
  return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(minor / 100);
}
