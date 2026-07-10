// FX capture at booking time (§9.3). Store original currency + amount + the FX rate to
// EGP captured at booking time. We STORE, we do not display converted amounts anywhere yet.
// Primary source: Central Bank of Egypt daily rate. Fallback: exchangerate.host.

export type FxSource = 'cbe' | 'exchangerate.host' | 'identity';

export interface FxCapture {
  rate: number; // 1 unit of `currency` expressed in EGP
  source: FxSource;
  capturedAt: string; // ISO instant
}

// Pure: convert a minor-unit amount in `currency` to EGP minor units at `rate`.
// Kept separate from I/O so it is unit-testable (MVP.md §14).
export function convertToEgpMinor(amountMinor: number, rate: number): number {
  return Math.round(amountMinor * rate);
}

// Central Bank of Egypt does not expose an official free JSON rate API. Until a confirmed
// source is wired, this throws so capture falls back to exchangerate.host (§9.3). The
// captured `source` records which path was used, so a later CBE wiring is transparent.
async function fetchCbeRate(_currency: string): Promise<number> {
  throw new Error('CBE rate source not wired — using fallback');
}

async function fetchExchangerateHostRate(currency: string): Promise<number> {
  // 1 unit of `currency` in EGP.
  const url = `https://api.exchangerate.host/convert?from=${encodeURIComponent(
    currency,
  )}&to=EGP`;
  const res = await fetch(url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`exchangerate.host ${res.status}`);
  const json = (await res.json()) as { result?: number; success?: boolean };
  if (typeof json.result !== 'number') throw new Error('exchangerate.host: no result');
  return json.result;
}

// Capture the rate now. EGP → identity (rate 1). Otherwise CBE primary, fallback host.
export async function captureFxRate(currency: string): Promise<FxCapture> {
  const capturedAt = new Date().toISOString();
  const cur = currency.toUpperCase();
  if (cur === 'EGP') return { rate: 1, source: 'identity', capturedAt };

  try {
    return { rate: await fetchCbeRate(cur), source: 'cbe', capturedAt };
  } catch {
    return { rate: await fetchExchangerateHostRate(cur), source: 'exchangerate.host', capturedAt };
  }
}
