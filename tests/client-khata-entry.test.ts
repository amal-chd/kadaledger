import { postKhataEntry, newIdempotencyKey } from '@/lib/client/khata-entry';
import { normalizeIdempotencyKey } from '@/lib/ledger/legacy-transaction-input';

const input = { customerId: 'c1', type: 'CREDIT' as const, amount: ' 1,000 ' };

function fakeFetch(status: number, body: unknown) {
    const calls: { url: string; init: RequestInit }[] = [];
    const impl = (async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
    }) as unknown as typeof fetch;
    return { impl, calls };
}

test('sends the typed amount unparsed and the idempotency key', async () => {
    const f = fakeFetch(400, { error: 'Invalid decimal amount: "1,000"' });
    const r = await postKhataEntry(input, { token: 't', idempotencyKey: 'key-12345678', fetchImpl: f.impl });
    const sent = JSON.parse(String(f.calls[0].init.body));
    expect(sent.amount).toBe('1,000'); // not 1 — the server rejects it instead of posting ₹1
    expect((f.calls[0].init.headers as Record<string, string>)['Idempotency-Key']).toBe('key-12345678');
    expect(r).toEqual({ ok: false, error: 'Invalid decimal amount: "1,000"', retryable: false });
});

test('a replayed success is reported as ok', async () => {
    const f = fakeFetch(200, { id: 'tx1' });
    expect(await postKhataEntry(input, { token: 't', idempotencyKey: 'key-12345678', fetchImpl: f.impl }))
        .toEqual({ ok: true, transaction: { id: 'tx1' }, replayed: true });
});

test('network errors and 5xx are retryable; the caller keeps the key', async () => {
    const boom = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch;
    expect(await postKhataEntry(input, { token: 't', idempotencyKey: 'key-12345678', fetchImpl: boom }))
        .toMatchObject({ ok: false, retryable: true });
    const f = fakeFetch(500, { error: 'Internal server error' });
    expect(await postKhataEntry(input, { token: 't', idempotencyKey: 'key-12345678', fetchImpl: f.impl }))
        .toEqual({ ok: false, error: 'Server error — try again.', retryable: true });
});

test('generated keys satisfy the server format and are unique', () => {
    const keys = new Set(Array.from({ length: 1000 }, newIdempotencyKey));
    expect(keys.size).toBe(1000);
    for (const k of [...keys].slice(0, 20)) expect(normalizeIdempotencyKey(k)).toBe(k);
});
