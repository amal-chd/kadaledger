/**
 * Run from a checkout with dependencies installed. No socket, credentials
 * or database required. Only the API handler and serialization are timed.
 */
const Module = require('node:module');
const root = process.cwd();
require(root + '/node_modules/ts-node').register({
    transpileOnly: true, compilerOptions: { module: 'commonjs', moduleResolution: 'node' },
});
let reads = 0;
let calls = 0;
const rows = Array.from({ length: 100 }, (_, i) => ({
    id: 't' + i, customerId: 'c' + i, customer: { id: 'c' + i, name: 'Customer ' + i, phoneNumber: null },
    amount: 123.45, amountMinor: '12345', date: new Date('2026-11-25T10:00:00Z'), type: 'CREDIT',
}));
const collection = {
    doc: id => ({
        ...collection, id,
        get: async () => {
            reads++;
            calls++;
            return { id, exists: true, data: () => ({ name: 'Customer ' + id, phoneNumber: null }) };
        },
    }),
    collection: () => collection,
    orderBy: () => collection,
    limit: n => ({
        get: async () => {
            calls++;
            reads += Math.min(rows.length, n);
            return { docs: rows.slice(0, n).map(r => ({ id: r.id, data: () => ({ ...r }) })) };
        },
    }),
};

// Isolate module substitution to synchronous loading in this standalone process.
const originalLoad = Module._load;
function loadHandler() {
    Module._load = function (name, ...rest) {
        if (name === '@/lib/auth') return { getJwtPayload: async () => ({ sub: 'test' }) };
        if (name === '@/lib/firebase-admin') return { firebaseAdmin: { firestore: () => collection } };
        return originalLoad.call(this, name.startsWith('@/') ? root + name.substring(1) : name, ...rest);
    };
    try {
        return require(root + '/app/api/transactions/route.ts').GET;
    } finally {
        Module._load = originalLoad;
    }
}

async function measure() {
    const get = loadHandler();
    const samples = [];
    let bytes;
    for (let i = 0; i <= 30; i++) {
        reads = calls = 0;
        const start = performance.now();
        const res = await get(new Request('http://local/api/transactions?limit=8'));
        bytes = (await res.arrayBuffer()).byteLength;
        if (!res.ok) throw new Error(String(res.status));
        if (i) samples.push(performance.now() - start);
    }
    samples.sort((a, b) => a - b);
    console.log({ bytes, reads, calls, medianMs: (samples[14] + samples[15]) / 2 });
}
measure().catch(error => { console.error(error); process.exitCode = 1; });
