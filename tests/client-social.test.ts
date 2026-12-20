import { providerUrl, takeSocialReturn } from '@/lib/client/social';

const store = new Map<string, string>();
beforeEach(() => {
    store.clear();
    (global as any).sessionStorage = { getItem: (k: string) => store.get(k) ?? null, removeItem: (k: string) => store.delete(k) };
    store.set('kada:social', JSON.stringify({ provider: 'google', from: 'login', search: '', state: 's1', nonce: 'n1' }));
});

const params = (url: string) => Object.fromEntries(new URL(url).searchParams);
const at = { clientId: 'id', origin: 'https://ledger.thekada.in', state: 's', nonceHash: 'h' };

test('requests email only from Google for the admin check', () => {
    expect(params(providerUrl('google', at))).toMatchObject({ response_type: 'id_token', scope: 'openid email', nonce: 'h', state: 's', redirect_uri: 'https://ledger.thekada.in/auth/callback' });
    // Apple refuses a fragment answer when any scope is requested.
    const apple = params(providerUrl('apple', at));
    expect(apple).toMatchObject({ response_type: 'code id_token', response_mode: 'fragment' });
    expect(apple.scope).toBeUndefined();
});

test('reads the answer once', () => {
    expect(takeSocialReturn('#state=s1&id_token=t')).toMatchObject({ idToken: 't', nonce: 'n1', from: 'login' });
    expect(takeSocialReturn('#state=s1&id_token=t')).toBeNull();
});

test('refuses an answer this tab did not ask for', () => {
    expect(takeSocialReturn('#state=other&id_token=t')).toBeNull();
    expect(takeSocialReturn('#state=s1&id_token=t')).toBeNull();
});

test('a cancelled sign-in carries no token', () => {
    expect(takeSocialReturn('#state=s1&error=access_denied')).toMatchObject({ idToken: null });
});
