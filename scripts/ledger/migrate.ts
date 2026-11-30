/**
 * Applies db/migrations to the ledger Postgres database.
 *
 *   LEDGER_DATABASE_URL=postgres://... npx ts-node -O '{"module":"commonjs"}' scripts/ledger/migrate.ts
 *
 * Idempotent: already-applied files are skipped; a modified applied file aborts.
 */
import { Pool } from 'pg';
import { wrapPgPool, migrate } from '../../lib/ledger/sql';

async function main() {
    const url = process.env.LEDGER_DATABASE_URL;
    if (!url) {
        console.error('LEDGER_DATABASE_URL is not set');
        process.exit(2);
    }
    const pool = new Pool({
        connectionString: url,
        ssl: process.env.LEDGER_DB_SSL === 'disable' ? false : { rejectUnauthorized: true },
    });
    try {
        const ran = await migrate(wrapPgPool(pool));
        console.log(ran.length ? `Applied: ${ran.join(', ')}` : 'Up to date.');
    } finally {
        await pool.end();
    }
}

main().catch((e) => {
    console.error('Migration failed:', e.message);
    process.exit(1);
});
