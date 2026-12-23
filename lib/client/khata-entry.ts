/**
 * Browser-side helper for posting a Khata entry (credit or payment).
 *
 * - Sends the amount exactly as typed; the server parses it strictly. (The
 *   forms used to send `parseFloat(amount)`, which turned "1,000" into 1 and
 *   posted it without complaint.)
 * - Sends an Idempotency-Key that identifies one entry attempt: reuse it when
 *   retrying the same entry, start a new one when the entry changes or after
 *   it succeeds. A retry after a timeout then can't post twice.
 */

export function newIdempotencyKey(): string {
    const c = (globalThis as { crypto?: Crypto }).crypto;
    if (c?.randomUUID) return c.randomUUID();
    const bytes = new Uint8Array(16);
    c?.getRandomValues?.(bytes);
    if (!c?.getRandomValues) for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

export interface KhataEntryInput {
    customerId: string;
    type: 'CREDIT' | 'PAYMENT';
    amount: string;
    description?: string;
}

export type KhataEntryResult =
    | { ok: true; transaction: unknown; replayed: boolean }
    | { ok: false; error: string; retryable: boolean };

export async function postKhataEntry(
    input: KhataEntryInput,
    opts: { token: string | null; idempotencyKey: string; fetchImpl?: typeof fetch }
): Promise<KhataEntryResult> {
    const doFetch = opts.fetchImpl ?? fetch;
    let res: Response;
    try {
        res = await doFetch('/api/transactions', {
            method: 'POST',
            signal: AbortSignal.timeout(30000),
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${opts.token ?? ''}`,
                'Idempotency-Key': opts.idempotencyKey,
            },
            body: JSON.stringify({
                customerId: input.customerId,
                type: input.type,
                amount: input.amount.trim(),
                description: input.description,
            }),
        });
    } catch {
        // Network failure: the entry may or may not have been saved. Retrying
        // with the SAME key is safe — the server returns the original if it was.
        return { ok: false, error: 'Network error — check your connection and try again.', retryable: true };
    }

    if (res.ok) {
        const transaction = await res.json().catch(() => null);
        if (!transaction?.id) return { ok: false, error: 'Entry not confirmed. Retry this same entry to check it.', retryable: true };
        return { ok: true, transaction, replayed: res.status === 200 };
    }
    const message = await res.json().then((b: { error?: string }) => b?.error).catch(() => undefined);
    if (res.status === 400 || res.status === 404 || res.status === 409) {
        return { ok: false, error: message || 'This entry could not be saved.', retryable: false };
    }
    return { ok: false, error: message && res.status < 500 ? message : 'Server error — try again.', retryable: res.status >= 500 };
}
