jest.mock('@/lib/auth', () => ({ getJwtPayload: jest.fn() }));
import { getJwtPayload } from '@/lib/auth';
import { POST } from '@/app/api/whatsapp/reminder/route';

test('unauthenticated callers get 401', async () => {
    (getJwtPayload as jest.Mock).mockResolvedValue(null);
    expect((await POST()).status).toBe(401);
});

test('never claims a reminder was sent (SEC-12)', async () => {
    (getJwtPayload as jest.Mock).mockResolvedValue({ sub: 'v1', phone: '0' });
    const res = await POST();
    expect(res.status).toBe(501);
    const body = await res.json();
    expect(body).toMatchObject({ success: false, delivered: false });
    expect(JSON.stringify(body)).not.toMatch(/sent \(mock\)/i);
});
