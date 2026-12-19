import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
    APIException, AppStoreServerAPIClient, AutoRenewStatus, Environment, SignedDataVerifier, Status,
    VerificationException, VerificationStatus,
    type JWSTransactionDecodedPayload, type JWSRenewalInfoDecodedPayload,
} from '@apple/app-store-server-library';
import { appleSandboxAllowed } from './access';
import { APPLE_PRODUCTS, InvalidStorePurchase, type StorePurchase } from './store-payments';

const clients = new Map<Environment, AppStoreServerAPIClient>();
const verifiers = new Map<Environment, SignedDataVerifier>();

function appConfig() {
    const bundleId = process.env.APPLE_BUNDLE_ID;
    const appId = Number(process.env.APPLE_APP_ID);
    if (!bundleId || !Number.isSafeInteger(appId) || appId < 1) throw new Error('Apple billing unavailable');
    return { bundleId, appId };
}

function client(environment: Environment) {
    let instance = clients.get(environment);
    if (!instance) {
        const key = process.env.APPLE_IAP_PRIVATE_KEY?.replace(/\\n/g, '\n');
        const issuer = process.env.APPLE_IAP_ISSUER_ID;
        const keyId = process.env.APPLE_IAP_KEY_ID;
        if (!key || !issuer || !keyId) throw new Error('Apple billing unavailable');
        instance = new AppStoreServerAPIClient(key, keyId, issuer, appConfig().bundleId, environment);
        clients.set(environment, instance);
    }
    return instance;
}

function verifier(environment: Environment) {
    let instance = verifiers.get(environment);
    if (!instance) {
        const { bundleId, appId } = appConfig();
        const root = readFileSync(path.join(process.cwd(), 'lib/payments/certificates/AppleRootCA-G3.cer'));
        instance = new SignedDataVerifier([root], true, environment, bundleId,
            environment === Environment.PRODUCTION ? appId : undefined);
        verifiers.set(environment, instance);
    }
    return instance;
}

function environmentHint(signed: string, allowSandbox: boolean) {
    try {
        const payload = JSON.parse(Buffer.from(signed.split('.')[1], 'base64url').toString());
        // The hint only selects the validator. All payload claims must still pass signature verification.
        const hint = payload.environment ?? payload.data?.environment ?? payload.summary?.environment;
        if (hint === Environment.PRODUCTION) return Environment.PRODUCTION;
        if (hint === Environment.SANDBOX && allowSandbox) return Environment.SANDBOX;
    } catch {
        // Handled as an invalid store purchase below.
    }
    throw new InvalidStorePurchase('Unknown or disabled Apple purchase environment');
}

export function validAppleJws(payload: unknown): payload is string {
    return typeof payload === 'string' && payload.length <= 24000 &&
        /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(payload);
}

function handleVerificationError(error: unknown): never {
    if (error instanceof VerificationException && error.status !== VerificationStatus.RETRYABLE_VERIFICATION_FAILURE) {
        throw new InvalidStorePurchase('Apple could not verify the signed purchase');
    }
    throw error;
}

export function appleMembership(
    transaction: JWSTransactionDecodedPayload,
    renewal: JWSRenewalInfoDecodedPayload,
    status: number | undefined,
    checkedAt: number,
): StorePurchase {
    const productId = transaction.productId ?? '';
    const planType = Object.prototype.hasOwnProperty.call(APPLE_PRODUCTS, productId)
        ? APPLE_PRODUCTS[productId as keyof typeof APPLE_PRODUCTS] : null;
    if (!planType || !transaction.originalTransactionId) throw new InvalidStorePurchase('Unknown Apple subscription');
    const expiry = status === Status.BILLING_GRACE_PERIOD ? renewal.gracePeriodExpiresDate : transaction.expiresDate;
    const endDate = typeof expiry === 'number' && Number.isFinite(expiry) ? new Date(expiry) : null;
    const active = (status === Status.ACTIVE || status === Status.BILLING_GRACE_PERIOD) && Boolean(
        endDate && endDate.getTime() > checkedAt && !transaction.revocationDate && !transaction.isUpgraded,
    );
    return {
        id: transaction.originalTransactionId, source: 'APP_STORE', planType, checkedAt, endDate: endDate ?? null,
        accountToken: transaction.appAccountToken ?? renewal.appAccountToken ?? null,
        status: active ? 'ACTIVE' : 'EXPIRED',
        autoRenews: active && renewal.autoRenewStatus === AutoRenewStatus.ON,
    };
}

export function appleStatusCoversTransaction(current: JWSTransactionDecodedPayload, submitted: JWSTransactionDecodedPayload): boolean {
    if (current.transactionId && current.transactionId === submitted.transactionId) return true;
    return typeof current.purchaseDate === 'number' && typeof submitted.purchaseDate === 'number' &&
        current.purchaseDate >= submitted.purchaseDate;
}

async function currentApplePurchase(
    transaction: JWSTransactionDecodedPayload,
    environment: Environment,
    checkedAt: number,
) {
    if (!transaction.originalTransactionId || !Object.prototype.hasOwnProperty.call(APPLE_PRODUCTS, transaction.productId ?? '')) {
        throw new InvalidStorePurchase('Unknown Apple subscription');
    }
    try {
        const state = await client(environment).getAllSubscriptionStatuses(transaction.originalTransactionId);
        const item = state.data?.flatMap(group => group.lastTransactions ?? [])
            .find(row => row.originalTransactionId === transaction.originalTransactionId);
        if (!item?.signedTransactionInfo || !item.signedRenewalInfo || item.status == null) throw new Error('Apple subscription status is pending');
        const checks = verifier(environment);
        const [verifiedTxn, renewal] = await Promise.all([
            checks.verifyAndDecodeTransaction(item.signedTransactionInfo),
            checks.verifyAndDecodeRenewalInfo(item.signedRenewalInfo),
        ]);
        if (verifiedTxn.originalTransactionId !== transaction.originalTransactionId ||
            renewal.originalTransactionId !== transaction.originalTransactionId) {
            throw new Error('Unexpected Apple subscription response');
        }
        if (!appleStatusCoversTransaction(verifiedTxn, transaction)) throw new Error('Apple subscription status is pending');
        // Some updates omit the app-account token. The signed original is safe to use for initial binding.
        const purchase = appleMembership({ ...verifiedTxn, appAccountToken: verifiedTxn.appAccountToken ?? renewal.appAccountToken ?? transaction.appAccountToken },
            renewal, item.status, checkedAt);
        if (environment === Environment.SANDBOX) purchase.id = `sandbox:${purchase.id}`;
        return purchase;
    } catch (error) {
        // App Store status can lag the device's newly verified transaction. Let the client retry.
        if (error instanceof APIException && error.httpStatusCode === 404) throw new Error('Apple subscription status is pending');
        return handleVerificationError(error);
    }
}

export async function verifyApplePurchase(signedTransaction: string, vendorId: string) {
    const checkedAt = Date.now();
    const environment = environmentHint(signedTransaction, appleSandboxAllowed(vendorId));
    try {
        const transaction = await verifier(environment).verifyAndDecodeTransaction(signedTransaction);
        return await currentApplePurchase(transaction, environment, checkedAt);
    } catch (error) {
        return handleVerificationError(error);
    }
}

export async function verifyAppleNotification(signedPayload: string) {
    const checkedAt = Date.now();
    const environment = environmentHint(signedPayload, appleSandboxAllowed());
    try {
        const checks = verifier(environment);
        const notification = await checks.verifyAndDecodeNotification(signedPayload);
        const signedTransaction = notification.data?.signedTransactionInfo;
        if (!signedTransaction) return null;
        const transaction = await checks.verifyAndDecodeTransaction(signedTransaction);
        return await currentApplePurchase(transaction, environment, checkedAt);
    } catch (error) {
        return handleVerificationError(error);
    }
}
