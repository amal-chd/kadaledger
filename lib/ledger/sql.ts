import { readFileSync, readdirSync } from 'fs';
import path from 'path';

/**
 * Minimal SQL surface the ledger needs. Implemented by node-postgres in
 * production (`createPgDatabase`) and by PGlite in tests, so the same code
 * and the same migrations run against a real Postgres engine in both.
 */
export interface SqlExecutor {
    query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<{ rows: T[] }>;
    /** Runs a multi-statement SQL script with no parameters (migrations only). */
    exec(sql: string): Promise<void>;
}

export interface SqlDatabase extends SqlExecutor {
    /** Runs `fn` in one transaction; commits on resolve, rolls back on throw. */
    transaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T>;
}

// --------------------------------------------------------------- pg adapter
type PgPoolLike = {
    query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }>;
    connect: () => Promise<{
        query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }>;
        release: (err?: Error) => void;
    }>;
};

export function wrapPgPool(pool: PgPoolLike): SqlDatabase {
    return {
        query: (text, params) => pool.query(text, params) as any,
        async exec(sql) {
            await pool.query(sql);
        },
        async transaction(fn) {
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                const result = await fn({
                    query: (t, p) => client.query(t, p) as any,
                    exec: async (sql) => { await client.query(sql); },
                });
                await client.query('COMMIT');
                client.release();
                return result;
            } catch (err) {
                try {
                    await client.query('ROLLBACK');
                    client.release();
                } catch (rollbackErr) {
                    client.release(rollbackErr as Error); // discard a broken connection
                }
                throw err;
            }
        },
    };
}

let sharedDb: SqlDatabase | null = null;

/**
 * Production database from LEDGER_DATABASE_URL. Returns null when the ledger
 * is not configured, so callers can skip ledger work explicitly rather than
 * failing at import time.
 */
export function getLedgerDatabase(): SqlDatabase | null {
    const url = process.env.LEDGER_DATABASE_URL;
    if (!url) return null;
    if (!sharedDb) {
        const { Pool } = require('pg');
        const pool = new Pool({
            connectionString: url,
            max: Number(process.env.LEDGER_DB_POOL_MAX || 5),
            ssl: process.env.LEDGER_DB_SSL === 'disable' ? false : { rejectUnauthorized: true },
        });
        sharedDb = wrapPgPool(pool);
    }
    return sharedDb;
}

// --------------------------------------------------------------- migrations
export const MIGRATIONS_DIR = path.join(process.cwd(), 'db', 'migrations');

/**
 * Applies db/migrations/NNNN_*.sql in order, each in its own transaction,
 * recording applied files. Re-running is a no-op. A file whose content changed
 * after being applied is reported as an error rather than re-run.
 */
export async function migrate(db: SqlDatabase, dir: string = MIGRATIONS_DIR): Promise<string[]> {
    await db.exec(`CREATE TABLE IF NOT EXISTS public.ledger_schema_migrations (
        name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);

    const { createHash } = await import('crypto');
    const files = readdirSync(/* turbopackIgnore: true */ dir).filter(f => /^\d{4}_.+\.sql$/.test(f)).sort();
    const applied = new Map(
        (await db.query<{ name: string; checksum: string }>('SELECT name, checksum FROM public.ledger_schema_migrations'))
            .rows.map(r => [r.name, r.checksum])
    );

    const ran: string[] = [];
    for (const file of files) {
        const sql = readFileSync(/* turbopackIgnore: true */ `${dir}/${file}`, 'utf8');
        const checksum = createHash('sha256').update(sql).digest('hex');
        const prior = applied.get(file);
        if (prior) {
            if (prior !== checksum) throw new Error(`Migration ${file} was modified after being applied`);
            continue;
        }
        // Whole file + bookkeeping row in one transaction.
        await db.transaction(async (tx) => {
            await tx.exec(sql);
            await tx.query('INSERT INTO public.ledger_schema_migrations (name, checksum) VALUES ($1, $2)', [file, checksum]);
        });
        ran.push(file);
    }
    return ran;
}
