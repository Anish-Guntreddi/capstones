#!/usr/bin/env tsx
/**
 * Seed demo flags and an API key.
 * Usage: npm run seed
 *
 * Outputs the raw API key to stdout (only time it's shown).
 */

import crypto from 'crypto';
import pg from 'pg';
import { hash } from '@node-rs/argon2';
import { createHash } from 'crypto';

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) {
  console.error('Error: DATABASE_URL environment variable is not set.');
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: DATABASE_URL });

async function seed(): Promise<void> {
  const client = await pool.connect();
  try {
    // Insert demo boolean flag
    await client.query(
      `INSERT INTO flags (key, name, description, flag_type, enabled, percentage, variants, rules)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (key) DO NOTHING`,
      [
        'demo-boolean',
        'Demo Boolean Flag',
        'A simple on/off flag for demonstration',
        'boolean',
        true,
        50,
        JSON.stringify([]),
        JSON.stringify([]),
      ]
    );

    // Insert demo multivariate flag
    await client.query(
      `INSERT INTO flags (key, name, description, flag_type, enabled, percentage, variants, rules)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (key) DO NOTHING`,
      [
        'demo-multivariate',
        'Demo Multivariate Flag',
        'A flag with multiple variants for A/B testing',
        'multivariate',
        true,
        100,
        JSON.stringify([
          { key: 'control', value: 'original', weight: 50 },
          { key: 'treatment', value: 'variant-a', weight: 50 },
        ]),
        JSON.stringify([
          { attribute: 'plan', operator: 'eq', value: 'enterprise', variant: 'treatment' },
        ]),
      ]
    );

    // Insert demo API key
    const rawKey = crypto.randomBytes(32).toString('hex');
    const keyHash = await hash(rawKey);
    const lookupHash = createHash('sha256').update(rawKey).digest('hex');

    await client.query(
      `INSERT INTO api_keys (name, key_hash, lookup_hash) VALUES ($1, $2, $3)`,
      ['demo-key', keyHash, lookupHash]
    );

    console.log('Seed complete.');
    console.log('');
    console.log('Demo API Key (save this — it will not be shown again):');
    console.log(`  ${rawKey}`);
    console.log('');
    console.log('Demo flags created: demo-boolean, demo-multivariate');
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
