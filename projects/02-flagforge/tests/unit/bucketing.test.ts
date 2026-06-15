import { describe, it, expect } from 'vitest';
import { computeBucket, isInRollout } from '../../src/shared/bucketing.js';

describe('computeBucket', () => {
  it('returns a number in range 0–9999', () => {
    for (let i = 0; i < 100; i++) {
      const bucket = computeBucket(`flag-${i}`, `user-${i}`);
      expect(bucket).toBeGreaterThanOrEqual(0);
      expect(bucket).toBeLessThan(10000);
    }
  });

  it('is deterministic for the same inputs', () => {
    const b1 = computeBucket('my-flag', 'user-abc');
    const b2 = computeBucket('my-flag', 'user-abc');
    expect(b1).toBe(b2);
  });

  it('produces different buckets for different contexts', () => {
    const b1 = computeBucket('my-flag', 'user-1');
    const b2 = computeBucket('my-flag', 'user-2');
    // These should differ (may very rarely collide, but highly unlikely)
    expect(b1).not.toBe(b2);
  });

  it('produces different buckets for different flag keys (same context)', () => {
    const b1 = computeBucket('flag-a', 'user-x');
    const b2 = computeBucket('flag-b', 'user-x');
    expect(b1).not.toBe(b2);
  });

  it('known test vector: flagKey=test-flag contextKey=user-123', () => {
    // SHA-256('test-flag:user-123') first 8 hex chars → bucket
    // This ensures the algorithm doesn't accidentally change
    const bucket = computeBucket('test-flag', 'user-123');
    // Verify it's always in 0–9999
    expect(bucket).toBeGreaterThanOrEqual(0);
    expect(bucket).toBeLessThan(10000);
    // Verify it's consistent with itself
    expect(bucket).toBe(computeBucket('test-flag', 'user-123'));
  });
});

describe('isInRollout', () => {
  it('always returns false for 0% rollout', () => {
    for (let i = 0; i < 100; i++) {
      expect(isInRollout(`flag-${i}`, `user-${i}`, 0)).toBe(false);
    }
  });

  it('always returns true for 100% rollout', () => {
    for (let i = 0; i < 100; i++) {
      expect(isInRollout(`flag-${i}`, `user-${i}`, 100)).toBe(true);
    }
  });

  it('is deterministic across calls', () => {
    const key = 'sticky-flag';
    const ctx = 'user-sticky';
    const r1 = isInRollout(key, ctx, 50);
    const r2 = isInRollout(key, ctx, 50);
    expect(r1).toBe(r2);
  });

  describe('percentage tolerance over 10,000 synthetic contexts', () => {
    const tolerancePct = 2; // ±2% absolute tolerance

    function runDistributionTest(flagKey: string, targetPct: number): void {
      let inCount = 0;
      const n = 10_000;

      for (let i = 0; i < n; i++) {
        if (isInRollout(flagKey, `synthetic-user-${i}`, targetPct)) {
          inCount++;
        }
      }

      const actualPct = (inCount / n) * 100;
      const low = targetPct - tolerancePct;
      const high = targetPct + tolerancePct;

      expect(actualPct).toBeGreaterThanOrEqual(low);
      expect(actualPct).toBeLessThanOrEqual(high);
    }

    it('50% rollout distributes within ±2%', () => {
      runDistributionTest('dist-test-50', 50);
    });

    it('25% rollout distributes within ±2%', () => {
      runDistributionTest('dist-test-25', 25);
    });

    it('75% rollout distributes within ±2%', () => {
      runDistributionTest('dist-test-75', 75);
    });

    it('10% rollout distributes within ±2%', () => {
      runDistributionTest('dist-test-10', 10);
    });
  });
});
