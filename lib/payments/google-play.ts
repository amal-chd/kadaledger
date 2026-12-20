import { GoogleAuth, OAuth2Client } from 'google-auth-library';
import { bearerToken } from '@/lib/auth';
import { PLAY_PACKAGE, PLAY_LIFETIME, PLAY_PRODUCTS, InvalidStorePurchase, type StorePurchase } from './store-payments';

type PlaySubscription = {
    subscriptionState?: string;
    acknowledgementState?: string;
    testPurchase?: object;
    linkedPurchaseToken?: string;
    externalAccountIdentifiers?: { obfuscatedExternalAccountId?: string };
    lineItems?: {
        productId?: string;
        expiryTime?: string;
        offerDetails?: { basePlanId?: string };
        autoRenewingPlan?: { autoRenewEnabled?: boolean };
    }[];
};

const rootUrl = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PLAY_PACKAGE}/purchases`;
const publisherScope = 'https://www.googleapis.com/auth/androidpublisher';
const pushVerifier = new OAuth2Client();
let credentialsClient: GoogleAuth | undefined;

function publisherAuth() {
    const json = process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
    if (!json) throw new Error('Play API unavailable');
    credentialsClient ??= new GoogleAuth({ credentials: JSON.parse(json), scopes: [publisherScope] });
    return credentialsClient;
}

export function playMembership(data: PlaySubscription, token: string, checkedAt: number, allowSandbox: boolean) {
    if (data.testPurchase && !allowSandbox) throw new InvalidStorePurchase('Test purchases are disabled');
    if (data.subscriptionState === 'SUBSCRIPTION_STATE_PENDING') return null;
    const approved = (data.lineItems ?? []).flatMap(line => {
        const id = line.productId ?? '';
        const product = Object.prototype.hasOwnProperty.call(PLAY_PRODUCTS, id)
            ? PLAY_PRODUCTS[id as keyof typeof PLAY_PRODUCTS] : null;
        if (!product || line.offerDetails?.basePlanId !== product.basePlan) return [];
        const expiration = Date.parse(line.expiryTime ?? '');
        return [{ line, product, expiration: Number.isFinite(expiration) ? expiration : 0 }];
    }).sort((a, b) => b.expiration - a.expiration);
    const match = approved[0];
    if (!match) throw new InvalidStorePurchase('Unknown Play subscription');
    const canAccess = ['SUBSCRIPTION_STATE_ACTIVE', 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', 'SUBSCRIPTION_STATE_CANCELED']
        .includes(data.subscriptionState ?? '') && match.expiration > checkedAt;
    const purchase: StorePurchase = {
        id: token,
        source: 'PLAY_STORE',
        planType: match.product.planType,
        accountToken: data.externalAccountIdentifiers?.obfuscatedExternalAccountId ?? null,
        checkedAt,
        status: canAccess ? 'ACTIVE' : 'EXPIRED',
        endDate: match.expiration ? new Date(match.expiration) : null,
        autoRenews: canAccess && match.line.autoRenewingPlan?.autoRenewEnabled === true,
        replacedId: data.linkedPurchaseToken,
    };
    return {
        purchase,
        shouldAcknowledge: canAccess && data.acknowledgementState === 'ACKNOWLEDGEMENT_STATE_PENDING',
        productId: match.line.productId!,
    };
}

export function validPlayToken(token: unknown): token is string {
    return typeof token === 'string' && /^[A-Za-z0-9._~+=/-]{12,4096}$/.test(token);
}

type PlayProduct = {
    productId?: string; purchaseState?: number; purchaseType?: number; acknowledgementState?: number;
    consumptionState?: number; obfuscatedExternalAccountId?: string;
};

export function playLifetime(data: PlayProduct, token: string, checkedAt: number, allowSandbox: boolean) {
    if (data.purchaseType === 0 && !allowSandbox) throw new InvalidStorePurchase('Test purchases are disabled');
    if (data.productId && data.productId !== PLAY_LIFETIME) throw new InvalidStorePurchase('Unknown Play product');
    if (data.purchaseState === 2) return null;
    if (data.purchaseState !== 0 && data.purchaseState !== 1) throw new InvalidStorePurchase('Unknown purchase state');
    const active = data.purchaseState === 0 && data.consumptionState === 0;
    const purchase: StorePurchase = {
        id: token, source: 'PLAY_STORE', accountToken: data.obfuscatedExternalAccountId ?? null,
        planType: 'LIFETIME', checkedAt, status: active ? 'ACTIVE' : 'EXPIRED', endDate: null, autoRenews: false,
    };
    return { purchase, productId: PLAY_LIFETIME, shouldAcknowledge: active && data.acknowledgementState === 0 };
}

export async function verifyPlayPurchase(token: string, productId?: string) {
    const checkedAt = Date.now();
    let data;
    try {
        if (productId === PLAY_LIFETIME) {
            const result = await publisherAuth().request<PlayProduct>({
                url: `${rootUrl}/products/${PLAY_LIFETIME}/tokens/${encodeURIComponent(token)}`, timeout: 8500,
            });
            return playLifetime(result.data, token, checkedAt, process.env.ALLOW_STORE_SANDBOX === 'true');
        }
        ({ data } = await publisherAuth().request<PlaySubscription>({
            url: `${rootUrl}/subscriptionsv2/tokens/${encodeURIComponent(token)}`,
            timeout: 8500,
        }));
    } catch (error) {
        const status = (error as { response?: { status?: number } }).response?.status;
        if (status === 400 || status === 404 || status === 410) throw new InvalidStorePurchase('Play purchase was not found');
        throw error;
    }
    return playMembership(data, token, checkedAt, process.env.ALLOW_STORE_SANDBOX === 'true');
}

export async function acknowledgePlayPurchase(token: string, productId: string) {
    try {
        await publisherAuth().request({
            url: `${rootUrl}/${productId === PLAY_LIFETIME ? 'products' : 'subscriptions'}/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}:acknowledge`,
            method: 'POST',
            data: {},
            timeout: 8500,
        });
    } catch (error) {
        const status = (error as { response?: { status?: number } }).response?.status;
        // Client sync and Pub/Sub can try to acknowledge the same purchase.
        if (status !== 400 && status !== 409) throw error;
        const state = await verifyPlayPurchase(token, productId);
        if (!state || state.shouldAcknowledge) throw error;
    }
}

export async function isAuthenticatedPlayPush(request: Request) {
    const audience = process.env.GOOGLE_PLAY_PUSH_AUDIENCE;
    const pushEmail = process.env.GOOGLE_PLAY_PUSH_EMAIL;
    if (!audience || !pushEmail) throw new Error('Play notifications unavailable');
    const idToken = bearerToken(request.headers.get('authorization'));
    if (!idToken) return false;
    try {
        const payload = (await pushVerifier.verifyIdToken({ idToken, audience })).getPayload();
        return payload?.email_verified === true && payload.email === pushEmail;
    } catch {
        return false;
    }
}
