import Razorpay from 'razorpay';

/** Lazily constructed so a missing key fails the request, not the build. Mocked in tests. */
let client: Razorpay | null = null;

export function getRazorpay(): Razorpay {
    const key_id = process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
    const key_secret = process.env.RAZORPAY_KEY_SECRET;
    if (!key_id || !key_secret) throw new Error('Razorpay is not configured');
    if (!client) client = new Razorpay({ key_id, key_secret });
    return client;
}

export function razorpayKeyId(): string | undefined {
    return process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
}
