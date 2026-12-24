'use client';

/** Error from the API, with the field it refers to when the server names one. */
export class ApiError extends Error {
    constructor(message: string, public status: number, public field?: string, public code?: string) {
        super(message);
    }

    /** The server refused because this needs Kada Ledger Pro. */
    get proRequired() {
        return this.code === 'PRO_REQUIRED';
    }
}

const token = () => (typeof window === 'undefined' ? null : localStorage.getItem('token'));

/**
 * Authenticated fetch for the dashboard. JSON in/out; FormData passes through.
 * Throws ApiError with the server's message (and field) on failure.
 */
export async function api<T = any>(path: string, init: RequestInit & { json?: unknown; idempotencyKey?: string } = {}): Promise<T> {
    const headers = new Headers(init.headers);
    const t = token();
    if (t) headers.set('Authorization', `Bearer ${t}`);
    if (init.idempotencyKey) headers.set('Idempotency-Key', init.idempotencyKey);
    let body = init.body;
    if (init.json !== undefined) {
        headers.set('Content-Type', 'application/json');
        body = JSON.stringify(init.json);
    }
    let res: Response;
    try {
        const timeout = AbortSignal.timeout(30000);
        const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;
        res = await fetch(path, { ...init, headers, body, signal });
    } catch {
        throw new ApiError('No connection — check your internet and try again', 0);
    }
    if (res.status === 204) return undefined as T;
    const data = await res.json().catch(() => null);
    if (res.ok && data == null) throw new ApiError('No confirmation received. Check your ledger before retrying.', 0);
    if (!res.ok) {
        const msg = res.status === 429 ? 'Too many requests — please wait a minute' : res.status >= 500 ? (data?.detail || 'Something went wrong on our side. Please try again.') : data?.error || `Request failed (${res.status})`;
        throw new ApiError(msg, res.status, data?.field, data?.code);
    }
    return data as T;
}

/** Authenticated file URL → object URL (attachments need the bearer token, so plain <a href> won't work). */
export async function fetchBlobUrl(path: string): Promise<string> {
    const res = await fetch(path, { signal: AbortSignal.timeout(30000), headers: { Authorization: `Bearer ${token()}` } });
    if (!res.ok) throw new ApiError('Could not open the file', res.status);
    return URL.createObjectURL(await res.blob());
}
