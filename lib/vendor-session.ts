import jwt from 'jsonwebtoken';
import { getJwtSecret } from './jwt-secret';

type Account = {
    accessSuspended?: boolean;
    planStatus?: string;
    subscription?: { status?: string };
    sessionVersion?: number;
    phoneNumber?: string | null;
};

export function suspended(account: Account) {
    return account.accessSuspended === true || account.planStatus === 'SUSPENDED' || account.subscription?.status === 'SUSPENDED';
}

export function issueVendorToken(id: string, account: Account) {
    return jwt.sign({
        sub: id, phone: account.phoneNumber ?? '', role: 'VENDOR', sessionVersion: account.sessionVersion ?? 0,
    }, getJwtSecret(), { expiresIn: '7d' });
}

export function sessionAllowed(account: Account | undefined, version = 0) {
    return !!account && !suspended(account) && version === (account.sessionVersion ?? 0);
}
