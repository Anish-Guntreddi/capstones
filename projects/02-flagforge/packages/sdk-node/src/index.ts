/**
 * @flagforge/sdk-node
 *
 * Node.js SDK for FlagForge feature flag evaluation.
 * Supports local evaluation from a fetched ruleset with offline fallback.
 */

import { computeBucket, isInRollout } from './bucketing.js';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface VariantDefinition {
  key: string;
  value: unknown;
  weight: number;
}

export interface RuleDefinition {
  attribute: string;
  operator: 'eq' | 'in' | 'gt' | 'contains';
  value: unknown;
  variant?: string;
}

export interface FlagDefinition {
  id: string;
  key: string;
  name: string;
  description?: string | null;
  flag_type: 'boolean' | 'multivariate';
  enabled: boolean;
  percentage: number;
  variants: VariantDefinition[];
  rules: RuleDefinition[];
  archived: boolean;
}

export interface EvaluationContext {
  /** Unique identifier for the context (user ID, session ID, etc.) */
  contextKey: string;
  /** Arbitrary attributes for rule matching */
  attributes?: Record<string, unknown>;
}

export interface EvaluationResult {
  flagKey: string;
  enabled: boolean;
  variant: string;
  value: unknown;
}

export interface ExposureEvent {
  flagKey: string;
  contextKey: string;
  variant: string;
  value: unknown;
  timestamp: number;
}

export type ExposureHook = (event: ExposureEvent) => void;

// ─── Condition evaluation ─────────────────────────────────────────────────────

function evaluateCondition(
  rule: RuleDefinition,
  attributes: Record<string, unknown>
): boolean {
  const attrValue = attributes[rule.attribute];

  switch (rule.operator) {
    case 'eq':
      return attrValue === rule.value;
    case 'in':
      return Array.isArray(rule.value) && rule.value.includes(attrValue);
    case 'gt':
      return (
        typeof attrValue === 'number' &&
        typeof rule.value === 'number' &&
        attrValue > rule.value
      );
    case 'contains':
      return (
        typeof attrValue === 'string' &&
        typeof rule.value === 'string' &&
        attrValue.includes(rule.value)
      );
    default:
      return false;
  }
}

// ─── Flag evaluation ──────────────────────────────────────────────────────────

function evaluateFlagInternal(
  flag: FlagDefinition,
  ctx: EvaluationContext
): EvaluationResult {
  const contextKey = ctx.contextKey;
  const attributes = ctx.attributes ?? {};

  const base: EvaluationResult = {
    flagKey: flag.key,
    enabled: false,
    variant: 'off',
    value: false,
  };

  if (!flag.enabled || flag.archived) {
    return base;
  }

  // Check attribute rules first
  const rules = Array.isArray(flag.rules) ? flag.rules : [];
  for (const rule of rules) {
    if (evaluateCondition(rule, attributes)) {
      if (flag.flag_type === 'boolean') {
        return { flagKey: flag.key, enabled: true, variant: 'on', value: true };
      }
      if (rule.variant) {
        const variants = Array.isArray(flag.variants) ? flag.variants : [];
        const v = variants.find((vd) => vd.key === rule.variant);
        if (v) {
          return { flagKey: flag.key, enabled: true, variant: v.key, value: v.value };
        }
      }
    }
  }

  // Percentage rollout
  const inRollout = isInRollout(flag.key, contextKey, flag.percentage);
  if (!inRollout) {
    return base;
  }

  if (flag.flag_type === 'boolean') {
    return { flagKey: flag.key, enabled: true, variant: 'on', value: true };
  }

  // Multivariate: assign variant by bucket within rollout
  const variants = Array.isArray(flag.variants) ? flag.variants : [];
  if (variants.length === 0) {
    return base;
  }

  const bucket = computeBucket(flag.key, contextKey);
  const rolloutBuckets = flag.percentage * 100;
  const positionInRollout = bucket % rolloutBuckets;

  let cumulative = 0;
  for (const v of variants) {
    cumulative += (v.weight * rolloutBuckets) / 100;
    if (positionInRollout < cumulative) {
      return { flagKey: flag.key, enabled: true, variant: v.key, value: v.value };
    }
  }

  const last = variants[variants.length - 1];
  return { flagKey: flag.key, enabled: true, variant: last.key, value: last.value };
}

// ─── SDK Client ────────────────────────────────────────────────────────────────

export interface FlagForgeClientOptions {
  /** Base URL of the FlagForge server (e.g. http://localhost:3000) */
  serverUrl?: string;
  /** How often to refresh the ruleset in ms (default: 30000) */
  refreshIntervalMs?: number;
  /** Called on each flag evaluation if provided */
  onExposure?: ExposureHook;
}

export class FlagForgeClient {
  private serverUrl: string | undefined;
  private refreshIntervalMs: number;
  private onExposure: ExposureHook | undefined;
  private ruleset: Map<string, FlagDefinition> = new Map();
  private refreshTimer: NodeJS.Timeout | undefined;
  private initialized = false;

  constructor(options: FlagForgeClientOptions = {}) {
    this.serverUrl = options.serverUrl;
    this.refreshIntervalMs = options.refreshIntervalMs ?? 30_000;
    this.onExposure = options.onExposure;
  }

  /**
   * Initialize the client by fetching the full ruleset from the server.
   * If serverUrl is not set, starts in offline mode (no flags loaded).
   */
  async init(): Promise<void> {
    if (this.serverUrl) {
      await this.refreshRuleset();
      this.refreshTimer = setInterval(() => {
        this.refreshRuleset().catch(console.error);
      }, this.refreshIntervalMs);
      // Don't prevent process from exiting
      if (this.refreshTimer.unref) {
        this.refreshTimer.unref();
      }
    }
    this.initialized = true;
  }

  /**
   * Load flags directly (for testing or offline use).
   */
  loadFlags(flags: FlagDefinition[]): void {
    this.ruleset.clear();
    for (const flag of flags) {
      this.ruleset.set(flag.key, flag);
    }
    this.initialized = true;
  }

  /** Stop background refresh. */
  destroy(): void {
    if (this.refreshTimer) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = undefined;
    }
  }

  private async refreshRuleset(): Promise<void> {
    if (!this.serverUrl) return;

    const res = await fetch(`${this.serverUrl}/flags`);
    if (!res.ok) {
      throw new Error(`Failed to fetch flags: ${res.status} ${res.statusText}`);
    }
    const body = (await res.json()) as { flags: FlagDefinition[] };
    const newMap = new Map<string, FlagDefinition>();
    for (const flag of body.flags) {
      newMap.set(flag.key, flag);
    }
    this.ruleset = newMap;
  }

  private evaluate(key: string, ctx: EvaluationContext): EvaluationResult | null {
    if (!this.initialized) {
      throw new Error('FlagForgeClient not initialized. Call init() first.');
    }
    const flag = this.ruleset.get(key);
    if (!flag) return null;
    const result = evaluateFlagInternal(flag, ctx);

    if (this.onExposure) {
      this.onExposure({
        flagKey: key,
        contextKey: ctx.contextKey,
        variant: result.variant,
        value: result.value,
        timestamp: Date.now(),
      });
    }

    return result;
  }

  /**
   * Evaluate a boolean flag. Returns defaultValue if flag is not found.
   */
  getBooleanFlag(key: string, ctx: EvaluationContext, defaultValue: boolean): boolean {
    const result = this.evaluate(key, ctx);
    if (!result) return defaultValue;
    return result.enabled ? (result.value as boolean) : defaultValue;
  }

  /**
   * Evaluate a multivariate flag. Returns defaultValue if flag is not found.
   */
  getVariant(key: string, ctx: EvaluationContext, defaultValue: string): string {
    const result = this.evaluate(key, ctx);
    if (!result || !result.enabled) return defaultValue;
    return result.variant;
  }

  /**
   * Get the full evaluation result including value.
   * Returns null if flag not found.
   */
  getFlag(key: string, ctx: EvaluationContext): EvaluationResult | null {
    return this.evaluate(key, ctx);
  }
}

// Re-export bucketing for testing / advanced use
export { computeBucket, isInRollout };
