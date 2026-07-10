import { describe, expect, it } from 'vitest';
import { assertTransition, canTransition, isReady, missingForReady } from '@/lib/domain/listing-state';

// §14: listing state machine transitions + readiness.
describe('listing state machine', () => {
  it('allows the documented transitions', () => {
    expect(canTransition('draft', 'ready')).toBe(true);
    expect(canTransition('ready', 'connecting')).toBe(true);
    expect(canTransition('connecting', 'connected')).toBe(true);
    expect(canTransition('connecting', 'sync_error')).toBe(true);
    expect(canTransition('connected', 'disconnected')).toBe(true);
    expect(canTransition('sync_error', 'connected')).toBe(true);
    expect(canTransition('disconnected', 'connecting')).toBe(true);
  });

  it('rejects illegal transitions', () => {
    expect(canTransition('draft', 'connected')).toBe(false);
    expect(canTransition('connected', 'draft')).toBe(false);
    expect(canTransition('draft', 'connecting')).toBe(false);
    expect(() => assertTransition('draft', 'connected')).toThrow();
  });

  it('same-state assertion is a no-op', () => {
    expect(() => assertTransition('connected', 'connected')).not.toThrow();
  });
});

describe('readiness (required-for-ready incl. channex-integration.md §2)', () => {
  const complete = {
    internal_title: 'Nile View 2BR',
    street: '12 Corniche',
    city: 'Cairo',
    country: 'EG',
    zip_code: '11511',
    latitude: 30.0,
    longitude: 31.2,
    contact_email: 'pm@example.com',
    contact_phone: '+20 100 000 0000',
    currency: 'GBP',
    default_rate_minor: 20000,
  };

  it('accepts a complete listing', () => {
    expect(isReady(complete)).toBe(true);
    expect(missingForReady(complete)).toEqual([]);
  });

  it('requires contact email, phone, and zip (promoted per §2)', () => {
    expect(missingForReady({ ...complete, contact_email: null })).toContain('contact_email');
    expect(missingForReady({ ...complete, contact_phone: '' })).toContain('contact_phone');
    expect(missingForReady({ ...complete, zip_code: null })).toContain('zip_code');
  });

  it('requires a positive default rate (Channex rate > 0)', () => {
    expect(missingForReady({ ...complete, default_rate_minor: 0 })).toContain('default_rate_minor');
    expect(missingForReady({ ...complete, default_rate_minor: null })).toContain('default_rate_minor');
  });
});
