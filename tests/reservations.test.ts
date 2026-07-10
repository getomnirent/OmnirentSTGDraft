import { describe, expect, it } from 'vitest';
import { hasConflict, isValidRange, overlaps } from '@/lib/domain/reservations';

// §14: reservation date-overlap / locking. Intervals are [checkin, checkout) — checkout
// exclusive, so same-day turnover does NOT overlap.
describe('reservation overlap', () => {
  it('detects overlapping ranges', () => {
    expect(overlaps({ checkin: '2026-07-10', checkout: '2026-07-15' }, { checkin: '2026-07-12', checkout: '2026-07-18' })).toBe(true);
  });

  it('treats same-day turnover as non-overlapping (checkout exclusive)', () => {
    // A departs 07-15, B arrives 07-15 → no overlap.
    expect(overlaps({ checkin: '2026-07-10', checkout: '2026-07-15' }, { checkin: '2026-07-15', checkout: '2026-07-20' })).toBe(false);
  });

  it('detects full containment', () => {
    expect(overlaps({ checkin: '2026-07-10', checkout: '2026-07-20' }, { checkin: '2026-07-12', checkout: '2026-07-14' })).toBe(true);
  });

  it('non-adjacent ranges do not overlap', () => {
    expect(overlaps({ checkin: '2026-07-10', checkout: '2026-07-12' }, { checkin: '2026-07-20', checkout: '2026-07-22' })).toBe(false);
  });

  it('hasConflict finds any overlap in a set', () => {
    const existing = [
      { checkin: '2026-08-01', checkout: '2026-08-05' },
      { checkin: '2026-08-10', checkout: '2026-08-15' },
    ];
    expect(hasConflict({ checkin: '2026-08-04', checkout: '2026-08-06' }, existing)).toBe(true);
    expect(hasConflict({ checkin: '2026-08-05', checkout: '2026-08-10' }, existing)).toBe(false);
  });

  it('rejects zero/negative-length ranges', () => {
    expect(isValidRange({ checkin: '2026-07-10', checkout: '2026-07-10' })).toBe(false);
    expect(isValidRange({ checkin: '2026-07-10', checkout: '2026-07-11' })).toBe(true);
  });
});
