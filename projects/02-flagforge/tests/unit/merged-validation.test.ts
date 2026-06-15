/**
 * Regression tests for PATCH merged-state validation (Codex review #3).
 * A partial PATCH (only `variants` or only `rules`) must be validated against
 * the MERGED effective flag state, which a schema-level refine cannot see.
 */
import { describe, it, expect } from 'vitest';
import { validateMergedFlagState } from '../../src/routes/flags.js';

const existing = {
  variants: [
    { key: 'control', weight: 50 },
    { key: 'treatment', weight: 50 },
  ],
  rules: [{ variant: 'treatment' }],
};

describe('validateMergedFlagState (PATCH consistency)', () => {
  it('accepts a no-op / consistent partial patch', () => {
    expect(validateMergedFlagState({}, existing).ok).toBe(true);
    expect(validateMergedFlagState({ rules: [{ variant: 'control' }] }, existing).ok).toBe(true);
  });

  it('rejects a variants-only PATCH whose weights no longer sum to 100', () => {
    const res = validateMergedFlagState(
      { variants: [{ key: 'control', weight: 30 }, { key: 'treatment', weight: 30 }] },
      existing
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/sum to 100/);
  });

  it('rejects a rules-only PATCH that references an unknown variant', () => {
    const res = validateMergedFlagState({ rules: [{ variant: 'ghost' }] }, existing);
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/variant/i);
  });

  it('rejects a variants-only PATCH that orphans an EXISTING rule', () => {
    // New variants drop 'treatment', but the existing rule still references it.
    const res = validateMergedFlagState(
      { variants: [{ key: 'control', weight: 100 }] },
      existing
    );
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.error).toMatch(/variant/i);
  });

  it('accepts a variants-only PATCH that keeps existing rules valid', () => {
    const res = validateMergedFlagState(
      { variants: [{ key: 'control', weight: 40 }, { key: 'treatment', weight: 60 }] },
      existing
    );
    expect(res.ok).toBe(true);
  });
});
