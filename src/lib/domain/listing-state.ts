// Listing connection state machine (§6.3) — single enum, one source of truth.
// draft → ready → connecting → connected → sync_error → disconnected
// Transitions occur ONLY via the connection flow (Module 3) or webhook/sync events,
// and every transition is logged to the audit log by the caller.

export type ListingState =
  | 'draft'
  | 'ready'
  | 'connecting'
  | 'connected'
  | 'sync_error'
  | 'disconnected';

// Allowed transitions. Anything not listed is illegal and must be rejected.
const TRANSITIONS: Record<ListingState, ListingState[]> = {
  draft: ['ready'],
  ready: ['draft', 'connecting'], // can fall back to draft if a required field is cleared
  connecting: ['connected', 'sync_error'],
  connected: ['sync_error', 'disconnected'],
  sync_error: ['connected', 'connecting', 'disconnected'], // retry / recover / give up
  disconnected: ['connecting'], // reconnect a previously connected listing
};

export function canTransition(from: ListingState, to: ListingState): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

export function assertTransition(from: ListingState, to: ListingState): void {
  if (from === to) return;
  if (!canTransition(from, to)) {
    throw new Error(`Illegal listing state transition: ${from} → ${to}`);
  }
}

// Fields required for `ready` (§6.3 + channex-integration.md §2: contact email/phone,
// zip promoted to required-for-ready; default rate required as a connection prerequisite).
export interface ReadinessInput {
  internal_title?: string | null;
  street?: string | null;
  city?: string | null;
  country?: string | null;
  zip_code?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  currency?: string | null;
  default_rate_minor?: number | null;
}

export function missingForReady(l: ReadinessInput): string[] {
  const missing: string[] = [];
  const req: Array<[keyof ReadinessInput, string]> = [
    ['internal_title', 'internal_title'],
    ['street', 'street'],
    ['city', 'city'],
    ['country', 'country'],
    ['zip_code', 'zip_code'],
    ['contact_email', 'contact_email'],
    ['contact_phone', 'contact_phone'],
    ['currency', 'currency'],
  ];
  for (const [key, label] of req) {
    const v = l[key];
    if (v === null || v === undefined || v === '') missing.push(label);
  }
  if (l.latitude === null || l.latitude === undefined) missing.push('latitude');
  if (l.longitude === null || l.longitude === undefined) missing.push('longitude');
  // Default rate must be a positive integer minor amount (Channex requires rate > 0).
  if (!l.default_rate_minor || l.default_rate_minor <= 0) missing.push('default_rate_minor');
  return missing;
}

export function isReady(l: ReadinessInput): boolean {
  return missingForReady(l).length === 0;
}
