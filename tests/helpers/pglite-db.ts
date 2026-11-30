import { PGlite } from '@electric-sql/pglite';
import type { SqlDatabase } from '@/lib/ledger/sql';
import { migrate } from '@/lib/ledger/sql';

/**
 * A real Postgres engine (WASM) for tests. The app role is a non-superuser
 * so row-level security is exercised exactly as in production (superusers
 * bypass RLS).
 */
export async function createTestLedgerDb(): Promise<{ db: SqlDatabase; pg: PGlite; superDb: SqlDatabase }> {
    const pg = new PGlite();
    const asSuper = wrap(pg, null);
    await migrate(asSuper);
    await pg.exec(`
        CREATE ROLE ledger_app NOLOGIN NOBYPASSRLS;
        GRANT USAGE ON SCHEMA ledger TO ledger_app;
        GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA ledger TO ledger_app;
    `);
    return { db: wrap(pg, 'ledger_app'), pg, superDb: asSuper };
}

function wrap(pg: PGlite, role: string | null): SqlDatabase {
    const asRole = role ? `SET ROLE ${role};` : '';
    // PGlite is single-connection; serialise transactions like a pool of 1.
    let chain: Promise<unknown> = Promise.resolve();
    const run = <T>(fn: () => Promise<T>): Promise<T> => {
        const next = chain.then(fn, fn);
        chain = next.catch(() => undefined);
        return next;
    };
    return {
        query: (text, params) => run(async () => {
            if (role) await pg.exec(asRole);
            try { return (await pg.query(text, params as any[])) as any; }
            finally { if (role) await pg.exec('RESET ROLE;'); }
        }),
        exec: (sql) => run(async () => { await pg.exec(sql); }),
        transaction: (fn) => run(() => pg.transaction(async (tx) => {
            if (role) await tx.exec(`SET LOCAL ROLE ${role};`);
            return fn({
                query: (t, p) => tx.query(t, p as any[]) as any,
                exec: async (s) => { await tx.exec(s); },
            });
        })),
    };
}
