import { safeFormatDate } from '@/lib/safe-date';
import { normalizePlanType, isPaidPlan, getPlanDurationDays } from '@/lib/admin-plans';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { getLocalDateInputValue } from '@/lib/client-time';
import { handleOptions } from '@/lib/cors';

describe('Unit Tests - Library Utilities', () => {
    describe('safeFormatDate', () => {
        test('formats valid date correctly', () => {
            const date = new Date('2025-01-15T12:00:00Z');
            const result = safeFormatDate(date, 'yyyy-MM-dd');
            expect(result).toBe('2025-01-15');
        });

        test('returns fallback for null or undefined', () => {
            expect(safeFormatDate(null)).toBe('—');
            expect(safeFormatDate(undefined, 'yyyy-MM-dd', 'N/A')).toBe('N/A');
        });

        test('returns fallback for invalid date strings', () => {
            expect(safeFormatDate('invalid-date-string')).toBe('—');
        });
    });

    describe('admin-plans utilities', () => {
        test('normalizePlanType handles standard, legacy, and fallback plan types', () => {
            expect(normalizePlanType('monthly')).toBe('MONTHLY');
            expect(normalizePlanType('yearly')).toBe('YEARLY');
            expect(normalizePlanType('lifetime')).toBe('LIFETIME');
            expect(normalizePlanType('trial')).toBe('FREE');
            expect(normalizePlanType('professional')).toBe('MONTHLY');
            expect(normalizePlanType('business')).toBe('YEARLY');
            expect(normalizePlanType('unknown')).toBe('FREE');
        });

        test('isPaidPlan identifies paid plans correctly', () => {
            expect(isPaidPlan('MONTHLY')).toBe(true);
            expect(isPaidPlan('YEARLY')).toBe(true);
            expect(isPaidPlan('LIFETIME')).toBe(true);
            expect(isPaidPlan('FREE')).toBe(false);
            expect(isPaidPlan('TRIAL')).toBe(false);
        });

        test('getPlanDurationDays returns correct durations', () => {
            expect(getPlanDurationDays('MONTHLY')).toBe(30);
            expect(getPlanDurationDays('YEARLY')).toBe(365);
            expect(getPlanDurationDays('LIFETIME')).toBeNull();
            expect(getPlanDurationDays('FREE')).toBeNull();
        });
    });

    describe('serializeFirestoreData', () => {
        test('handles primitives and null/undefined', () => {
            expect(serializeFirestoreData(null)).toBeNull();
            expect(serializeFirestoreData(undefined)).toBeUndefined();
            expect(serializeFirestoreData(42)).toBe(42);
            expect(serializeFirestoreData('text')).toBe('text');
        });

        test('converts Timestamp objects with toDate()', () => {
            const mockDate = new Date('2025-06-01T00:00:00.000Z');
            const mockTimestamp = { toDate: () => mockDate };
            expect(serializeFirestoreData(mockTimestamp)).toBe(mockDate.toISOString());
        });

        test('converts serialized timestamp format with _seconds and _nanoseconds', () => {
            const timestampObj = { _seconds: 1700000000, _nanoseconds: 0 };
            const expectedIso = new Date(1700000000 * 1000).toISOString();
            expect(serializeFirestoreData(timestampObj)).toBe(expectedIso);
        });

        test('recursively transforms arrays and nested objects', () => {
            const mockDate = new Date('2025-01-01T00:00:00.000Z');
            const data = {
                title: 'Test',
                created: { toDate: () => mockDate },
                items: [
                    { id: 1, timestamp: { _seconds: 1700000000, _nanoseconds: 0 } },
                    'simple-string'
                ]
            };

            const result = serializeFirestoreData(data);
            expect(result.created).toBe(mockDate.toISOString());
            expect(result.items[0].timestamp).toBe(new Date(1700000000 * 1000).toISOString());
            expect(result.items[1]).toBe('simple-string');
        });
    });

    describe('getLocalDateInputValue', () => {
        test('formats dates as YYYY-MM-DD', () => {
            const date = new Date(2025, 4, 9); // May 9, 2025
            expect(getLocalDateInputValue(date)).toBe('2025-05-09');
        });
    });

    describe('CORS helper', () => {
        test('handleOptions returns 204 with appropriate headers', () => {
            const res = handleOptions();
            expect(res.status).toBe(204);
            expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
            expect(res.headers.get('Access-Control-Allow-Headers')).toContain('Authorization');
        });
    });
});
