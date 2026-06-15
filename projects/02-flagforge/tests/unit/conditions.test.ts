import { describe, it, expect } from 'vitest';
import { evaluateFlag } from '../../src/routes/evaluate.js';
import type { FlagRow } from '../../src/db/queries.js';

function makeBooleanFlag(overrides: Partial<FlagRow> = {}): FlagRow {
  return {
    id: 'test-id',
    key: 'test-flag',
    name: 'Test Flag',
    description: null,
    flag_type: 'boolean',
    enabled: true,
    percentage: 100,
    variants: [],
    rules: [],
    archived: false,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  };
}

function makeMultivariateFlag(overrides: Partial<FlagRow> = {}): FlagRow {
  return {
    id: 'mv-id',
    key: 'mv-flag',
    name: 'MV Flag',
    description: null,
    flag_type: 'multivariate',
    enabled: true,
    percentage: 100,
    variants: [
      { key: 'control', value: 'original', weight: 50 },
      { key: 'treatment', value: 'variant-a', weight: 50 },
    ],
    rules: [],
    archived: false,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  };
}

const ctx = {
  contextKey: 'user-test',
  attributes: {
    plan: 'enterprise',
    age: 30,
    country: 'US',
    email: 'alice@example.com',
  },
  recordExposure: false,
};

describe('evaluateFlag — disabled / archived', () => {
  it('returns off when flag is disabled', () => {
    const flag = makeBooleanFlag({ enabled: false });
    const result = evaluateFlag(flag, ctx);
    expect(result.enabled).toBe(false);
    expect(result.variant).toBe('off');
  });

  it('returns off when flag is archived', () => {
    const flag = makeBooleanFlag({ archived: true });
    const result = evaluateFlag(flag, ctx);
    expect(result.enabled).toBe(false);
  });

  it('returns off when percentage is 0', () => {
    const flag = makeBooleanFlag({ percentage: 0 });
    const result = evaluateFlag(flag, ctx);
    expect(result.enabled).toBe(false);
  });
});

describe('evaluateFlag — boolean flag at 100%', () => {
  it('returns enabled=true, variant=on for matching context', () => {
    const flag = makeBooleanFlag();
    const result = evaluateFlag(flag, ctx);
    expect(result.enabled).toBe(true);
    expect(result.variant).toBe('on');
    expect(result.value).toBe(true);
  });
});

describe('evaluateFlag — attribute conditions', () => {
  describe('eq operator', () => {
    it('matches when attribute equals value', () => {
      const flag = makeBooleanFlag({
        percentage: 0, // no rollout
        rules: [{ attribute: 'plan', operator: 'eq', value: 'enterprise' }],
      });
      const result = evaluateFlag(flag, ctx);
      expect(result.enabled).toBe(true);
    });

    it('does not match when attribute differs', () => {
      const flag = makeBooleanFlag({
        percentage: 0,
        rules: [{ attribute: 'plan', operator: 'eq', value: 'starter' }],
      });
      const result = evaluateFlag(flag, ctx);
      expect(result.enabled).toBe(false);
    });

    it('does not match when attribute is missing', () => {
      const flag = makeBooleanFlag({
        percentage: 0,
        rules: [{ attribute: 'missing_attr', operator: 'eq', value: 'something' }],
      });
      const result = evaluateFlag(flag, ctx);
      expect(result.enabled).toBe(false);
    });
  });

  describe('in operator', () => {
    it('matches when attribute is in the array', () => {
      const flag = makeBooleanFlag({
        percentage: 0,
        rules: [{ attribute: 'country', operator: 'in', value: ['US', 'CA', 'UK'] }],
      });
      const result = evaluateFlag(flag, ctx);
      expect(result.enabled).toBe(true);
    });

    it('does not match when attribute is not in the array', () => {
      const flag = makeBooleanFlag({
        percentage: 0,
        rules: [{ attribute: 'country', operator: 'in', value: ['DE', 'FR'] }],
      });
      const result = evaluateFlag(flag, ctx);
      expect(result.enabled).toBe(false);
    });
  });

  describe('gt operator', () => {
    it('matches when numeric attribute is greater than value', () => {
      const flag = makeBooleanFlag({
        percentage: 0,
        rules: [{ attribute: 'age', operator: 'gt', value: 18 }],
      });
      const result = evaluateFlag(flag, ctx);
      expect(result.enabled).toBe(true);
    });

    it('does not match when numeric attribute is equal (not strictly greater)', () => {
      const flag = makeBooleanFlag({
        percentage: 0,
        rules: [{ attribute: 'age', operator: 'gt', value: 30 }],
      });
      const result = evaluateFlag(flag, ctx);
      expect(result.enabled).toBe(false);
    });

    it('does not match when attribute is not a number', () => {
      const flag = makeBooleanFlag({
        percentage: 0,
        rules: [{ attribute: 'plan', operator: 'gt', value: 18 }],
      });
      const result = evaluateFlag(flag, ctx);
      expect(result.enabled).toBe(false);
    });
  });

  describe('contains operator', () => {
    it('matches when string attribute contains the substring', () => {
      const flag = makeBooleanFlag({
        percentage: 0,
        rules: [{ attribute: 'email', operator: 'contains', value: 'example.com' }],
      });
      const result = evaluateFlag(flag, ctx);
      expect(result.enabled).toBe(true);
    });

    it('does not match when string does not contain substring', () => {
      const flag = makeBooleanFlag({
        percentage: 0,
        rules: [{ attribute: 'email', operator: 'contains', value: 'other.com' }],
      });
      const result = evaluateFlag(flag, ctx);
      expect(result.enabled).toBe(false);
    });

    it('does not match when attribute is not a string', () => {
      const flag = makeBooleanFlag({
        percentage: 0,
        rules: [{ attribute: 'age', operator: 'contains', value: '3' }],
      });
      const result = evaluateFlag(flag, ctx);
      expect(result.enabled).toBe(false);
    });
  });
});

describe('evaluateFlag — multivariate flag', () => {
  it('returns a variant for enabled multivariate flag', () => {
    const flag = makeMultivariateFlag();
    const result = evaluateFlag(flag, ctx);
    expect(result.enabled).toBe(true);
    expect(['control', 'treatment']).toContain(result.variant);
  });

  it('returns correct variant when rule matches', () => {
    const flag = makeMultivariateFlag({
      percentage: 0,
      rules: [
        { attribute: 'plan', operator: 'eq', value: 'enterprise', variant: 'treatment' },
      ],
    });
    const result = evaluateFlag(flag, ctx);
    expect(result.enabled).toBe(true);
    expect(result.variant).toBe('treatment');
    expect(result.value).toBe('variant-a');
  });

  it('returns off for multivariate when no rules match and not in rollout', () => {
    const flag = makeMultivariateFlag({
      percentage: 0,
      rules: [
        { attribute: 'plan', operator: 'eq', value: 'starter', variant: 'treatment' },
      ],
    });
    const result = evaluateFlag(flag, ctx);
    expect(result.enabled).toBe(false);
    expect(result.variant).toBe('off');
  });
});
