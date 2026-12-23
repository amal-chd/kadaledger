import { NextResponse } from 'next/server';
import { activeVendor } from '@/lib/auth';
import { closeVendor } from '@/lib/vendor-closure';
import { firebaseAdmin } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';


export async function DELETE(req: Request) {
    try {
        const user = await activeVendor(req.headers.get('authorization'));
        if (!user) return corsResponse(NextResponse.json({ error: 'Unauthorized' }, { status: 401 }));
        const status = await closeVendor(firebaseAdmin.firestore(), user.sub, 'VENDOR', user.sessionVersion);
        return corsResponse(NextResponse.json(status === 202
            ? { message: 'Account access closed. Stored records and files are pending retention review.' }
            : { error: 'Could not close the account. Sign in again or contact support.' }, { status }));

    } catch (error) {
        console.error('Delete account error:', error);
        return corsResponse(NextResponse.json({ error: 'Internal server error' }, { status: 500 }));
    }
}

export async function OPTIONS() {
    return handleOptions();
}

function corsResponse(res: NextResponse) {
    res.headers.set('Access-Control-Allow-Origin', '*');
    res.headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, DELETE, PATCH');
    res.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    return res;
}

function handleOptions() {
    return new NextResponse(null, {
        status: 204,
        headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, DELETE, PATCH',
            'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        },
    });
}
