// Emulator test setup. Refuses to run against anything but a local emulator.
import { getApps, initializeApp } from 'firebase-admin/app';

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host || !/^(127\.0\.0\.1|localhost|\[::1\]):\d+$/.test(host)) {
    throw new Error(
        `Emulator tests require FIRESTORE_EMULATOR_HOST pointing at a local emulator (got "${host ?? ''}"). ` +
        'Run them with `npm run test:emulator`.'
    );
}
// Make sure lib/firebase-admin.ts never initialises with real credentials.
delete process.env.FIREBASE_CLIENT_EMAIL;
delete process.env.FIREBASE_PRIVATE_KEY;
process.env.FIREBASE_PROJECT_ID = 'demo-kadaledger';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'x'.repeat(40);
delete process.env.LEDGER_OUTBOX_ENABLED;

if (!getApps().length) initializeApp({ projectId: 'demo-kadaledger', storageBucket: 'demo-kadaledger.appspot.com' });

jest.setTimeout(120000);
