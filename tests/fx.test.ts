import { describe, expect, it } from 'vitest';
import { convertToEgpMinor } from '@/lib/domain/fx';

// §14: FX capture. We store the rate + original amount at booking time and never display
// converted amounts yet — but the conversion must be correct when it is finally used.
describe('FX conversion (minor units)', () => {
  it('converts GBP minor units to EGP minor units at a captured rate', () => {
    // 200.00 GBP at rate 62.5 EGP/GBP → 12500.00 EGP
    expect(convertToEgpMinor(20000, 62.5)).toBe(1250000);
  });

  it('is identity at rate 1 (EGP → EGP)', () => {
    expect(convertToEgpMinor(15000, 1)).toBe(15000);
  });

  it('rounds to the nearest minor unit', () => {
    expect(convertToEgpMinor(999, 1.005)).toBe(1004); // 999 * 1.005 = 1004.0 → 1004
    expect(convertToEgpMinor(1, 62.549)).toBe(63); // 62.549 → 63
  });
});
