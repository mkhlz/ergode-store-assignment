// One small interface over two Postgres drivers: a real server (DATABASE_URL)
// or PGlite, an embedded Postgres that needs no installation.
import { readFile, mkdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';

export interface Queryable {
  query<T = any>(sql: string, params?: unknown[]): Promise<T[]>;
}

export interface Db extends Queryable {
  /** Runs `work` in a transaction: all of it is saved, or none of it. */
  tx<T>(work: (q: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export async function openDb(url?: string, dataDir?: string): Promise<Db> {
  const db = url ? openPostgres(url) : await openPglite(dataDir);
  const schema = await readFile(new URL('./schema.sql', import.meta.url), 'utf8');
  for (const statement of schema.replace(/--.*$/gm, '').split(';')) {
    if (statement.trim()) await db.query(statement);
  }
  return db;
}

function openPostgres(url: string): Db {
  const pool = new pg.Pool({ connectionString: url });
  pool.on('error', (error) => console.error('Database connection error:', error.message));
  return {
    query: async (sql, params) => (await pool.query(sql, params)).rows,
    async tx(work) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await work({ query: async (sql, params) => (await client.query(sql, params)).rows });
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

async function openPglite(dataDir?: string): Promise<Db> {
  if (dataDir) await mkdir(dataDir, { recursive: true });
  const lite = new PGlite(dataDir);
  await lite.waitReady;
  return {
    query: async (sql, params) => (await lite.query(sql, params as any[])).rows as any[],
    tx: (work) =>
      lite.transaction((t) =>
        work({ query: async (sql, params) => (await t.query(sql, params as any[])).rows as any[] }),
      ) as Promise<any>,
    close: () => lite.close(),
  };
}
