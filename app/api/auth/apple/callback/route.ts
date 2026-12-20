import { ANDROID_PACKAGE } from '@/lib/social-auth';

export const dynamic = 'force-dynamic';

const FIELDS = ['code', 'id_token', 'state', 'error'];

/**
 * Apple posts its answer here when the Android app asks for it; this hands it
 * back to the app. Nothing is trusted or kept: the app sends the token to
 * /api/auth/social, where its signature and nonce are checked.
 */
export async function POST(req: Request) {
    const form = new URLSearchParams(await req.text());
    const answer = new URLSearchParams();
    for (const field of FIELDS) {
        const value = form.get(field);
        if (value) answer.set(field, value.slice(0, 8192));
    }
    // URLSearchParams escapes # and ;, so nothing posted can change the intent's target.
    const to = `intent://callback?${answer}#Intent;package=${ANDROID_PACKAGE};scheme=signinwithapple;end`;
    return new Response(null, { status: 303, headers: { Location: to, 'Cache-Control': 'no-store' } });
}
