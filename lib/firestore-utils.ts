/**
 * Recursively converts Firestore Timestamp objects to ISO date strings
 * This ensures proper JSON serialization for API responses
 */
export function serializeFirestoreData(data: any): any {
    if (data === null || data === undefined) {
        return data;
    }

    // Handle Firestore Timestamp objects (both SDK Timestamp and plain object format)
    if (data && typeof data === 'object') {
        // Check if it's a Timestamp with toDate method
        if (data.toDate && typeof data.toDate === 'function') {
            return data.toDate().toISOString();
        }

        // Check if it's a plain object with _seconds and _nanoseconds (serialized Timestamp)
        if (data._seconds !== undefined && data._nanoseconds !== undefined) {
            const date = new Date(data._seconds * 1000 + data._nanoseconds / 1000000);
            return date.toISOString();
        }
    }

    // Handle arrays
    if (Array.isArray(data)) {
        return data.map(item => serializeFirestoreData(item));
    }

    // Handle plain objects
    if (typeof data === 'object' && data.constructor === Object) {
        const serialized: any = {};
        for (const key in data) {
            if (data.hasOwnProperty(key)) {
                serialized[key] = serializeFirestoreData(data[key]);
            }
        }
        return serialized;
    }

    // Return primitives as-is
    return data;
}

/** Firestore rejects `undefined`; drop such fields from plain objects/arrays (Dates/Timestamps kept). */
export function withoutUndefined<T>(v: T): T {
    if (Array.isArray(v)) return v.map(withoutUndefined) as T;
    if (v && typeof v === 'object' && (v as object).constructor === Object) {
        return Object.fromEntries(
            Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined).map(([k, x]) => [k, withoutUndefined(x)])
        ) as T;
    }
    return v;
}

/**
 * Key-order-independent JSON for comparing a stored document with a freshly
 * built one. Prototypes, undefined fields and -0 are ignored, as Firestore does.
 */
export function stableJson(v: unknown): string {
    return JSON.stringify(withoutUndefined(v), (_key, value) =>
        value && typeof value === 'object' && !Array.isArray(value)
            ? Object.fromEntries(Object.keys(value).sort().map(k => [k, (value as Record<string, unknown>)[k]]))
            : value);
}
