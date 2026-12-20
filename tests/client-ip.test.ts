import { clientIp } from '@/lib/rate-limit';

const req = (headers: Record<string, string>) => new Request('https://x.test', { headers });
const env = { ...process.env };
beforeEach(() => { delete process.env.TRUSTED_PROXY_HOPS; delete process.env.K_SERVICE; });
afterAll(() => { process.env = env; });

describe('clientIp', () => {
    it('uses the address Vercel sets', () => {
        expect(clientIp(req({ 'x-real-ip': '1.1.1.1', 'x-forwarded-for': '2.2.2.2' }))).toBe('1.1.1.1');
        expect(clientIp(req({ 'x-forwarded-for': '2.2.2.2, 3.3.3.3' }))).toBe('2.2.2.2');
    });

    it('ignores faked addresses on Cloud Run', () => {
        process.env.K_SERVICE = 'kadaledger';
        expect(clientIp(req({ 'x-real-ip': '6.6.6.6', 'x-forwarded-for': '6.6.6.6, 9.9.9.9' }))).toBe('9.9.9.9');
    });

    it('steps over Firebase Hosting when told to', () => {
        process.env.TRUSTED_PROXY_HOPS = '2';
        expect(clientIp(req({ 'x-forwarded-for': '6.6.6.6, 9.9.9.9, 151.101.1.1' }))).toBe('9.9.9.9');
        expect(clientIp(req({ 'x-forwarded-for': '9.9.9.9' }))).toBe('9.9.9.9');
    });

    it('never throws without an address', () => {
        process.env.K_SERVICE = 'kadaledger';
        expect(clientIp(req({}))).toBe('unknown');
    });
});
