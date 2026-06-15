/**
 * SDK/Server bucket parity tests.
 * Verifies that the SDK bucketing algorithm produces identical results to the server.
 */
import { describe, it, expect } from 'vitest';
import { computeBucket as serverComputeBucket, isInRollout as serverIsInRollout } from '../../src/shared/bucketing.js';
import { computeBucket as sdkComputeBucket, isInRollout as sdkIsInRollout } from '../../packages/sdk-node/src/bucketing.js';

describe('SDK / Server bucketing parity', () => {
  it('computeBucket returns identical values for 1000 test cases', () => {
    for (let i = 0; i < 1000; i++) {
      const flagKey = `flag-${Math.floor(i / 10)}`;
      const contextKey = `user-${i}`;

      const serverBucket = serverComputeBucket(flagKey, contextKey);
      const sdkBucket = sdkComputeBucket(flagKey, contextKey);

      expect(sdkBucket).toBe(serverBucket);
    }
  });

  it('isInRollout returns identical values across multiple percentages', () => {
    const percentages = [0, 10, 25, 50, 75, 90, 100];

    for (const pct of percentages) {
      for (let i = 0; i < 200; i++) {
        const flagKey = `parity-flag-${pct}`;
        const contextKey = `parity-user-${i}`;

        const serverResult = serverIsInRollout(flagKey, contextKey, pct);
        const sdkResult = sdkIsInRollout(flagKey, contextKey, pct);

        expect(sdkResult).toBe(serverResult);
      }
    }
  });

  it('bucket distributions are identical for 10,000 synthetic contexts', () => {
    let serverIn = 0;
    let sdkIn = 0;
    const n = 10_000;
    const pct = 50;
    const flagKey = 'parity-dist-test';

    for (let i = 0; i < n; i++) {
      const contextKey = `user-${i}`;
      if (serverIsInRollout(flagKey, contextKey, pct)) serverIn++;
      if (sdkIsInRollout(flagKey, contextKey, pct)) sdkIn++;
    }

    expect(sdkIn).toBe(serverIn);
  });

  it('known vectors match between SDK and server', () => {
    const vectors = [
      { flagKey: 'feature-x', contextKey: 'alice' },
      { flagKey: 'feature-x', contextKey: 'bob' },
      { flagKey: 'feature-y', contextKey: 'alice' },
      { flagKey: 'rollout-50', contextKey: 'charlie' },
      { flagKey: 'new-ui', contextKey: 'user-12345' },
    ];

    for (const v of vectors) {
      expect(sdkComputeBucket(v.flagKey, v.contextKey)).toBe(
        serverComputeBucket(v.flagKey, v.contextKey)
      );
    }
  });
});
