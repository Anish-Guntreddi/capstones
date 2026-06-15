import pg from "pg";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL environment variable is required.");
}

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

export async function query<T extends pg.QueryResultRow = pg.QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<pg.QueryResult<T>> {
  // IMPORTANT: Only parameterized queries. text must be a static SQL string.
  // Never call this with user input embedded directly in `text`.
  return pool.query<T>(text, params as pg.QueryConfigValues<unknown[]>);
}

export async function end(): Promise<void> {
  await pool.end();
}

export default pool;
