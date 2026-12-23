import type { Firestore } from 'firebase-admin/firestore';
import { normalizePhone } from './phone';
import { sessionAllowed } from './vendor-session';

/** Revoke access atomically. Financial records and files require a separate retention review. */
export async function closeVendor(db: Firestore, id: string, actor: 'ADMIN' | 'VENDOR', version?: number) {
    if (!id || id.includes('/') || id === 'admin') return 400;
    const ref = db.collection('vendors').doc(id);
    return db.runTransaction(async tx => {
        const account = await tx.get(ref);
        if (!account.exists) return 404;
        if (actor === 'VENDOR' && !sessionAllowed(account.data(), version)) return 401;
        const phone = normalizePhone(account.get('phoneSearchKey') || account.get('phoneNumber'));
        const index = phone ? await tx.get(db.collection('phone_index').doc(phone)) : null;
        const links = await Promise.all(['auth_identities', 'devices'].map(collection =>
            tx.get(db.collection(collection).where('vendorId', '==', id).limit(451))));
        if (links.reduce((n, result) => n + result.size, 0) > 450) return 409;
        if (index?.get('vendorId') === id) tx.delete(index.ref);
        for (const result of links) for (const link of result.docs) tx.delete(link.ref);
        tx.create(db.collection('account_closures').doc(id), {
            vendorId: id, actor, requestedAt: new Date(), status: 'PENDING_RETENTION_REVIEW',
        });
        tx.delete(ref);
        return 202;
    });
}
