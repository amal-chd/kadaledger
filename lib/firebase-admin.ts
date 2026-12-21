import "server-only";
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { getStorage } from 'firebase-admin/storage';

/** Why the database is unavailable, if it is (shown in logs and 503 responses). */
let configProblem: string | null = null;

export function isUsingFirestoreEmulator(): boolean {
    const host = process.env.FIRESTORE_EMULATOR_HOST;
    return process.env.NODE_ENV !== 'production' && Boolean(host && /^(127\.0\.0\.1|localhost):\d+$/.test(host));
}

function describeKeyProblem(raw: string | undefined): string {
    const key = (raw || '').replace(/\\n/g, '\n');
    if (!key) return 'FIREBASE_PRIVATE_KEY is empty';
    if (!key.includes('BEGIN PRIVATE KEY')) {
        return `FIREBASE_PRIVATE_KEY is not a PEM private key (length ${key.length}; a service-account key is ~1,700 characters and starts with "-----BEGIN PRIVATE KEY-----")`;
    }
    return 'FIREBASE_PRIVATE_KEY could not be parsed';
}

// Check if app is already initialized
if (!getApps().length) {
    try {
        if (isUsingFirestoreEmulator()) {
            // Local development against the Firestore emulator (scripts/dev/local-stack.sh).
            // Never used in production builds; needs no credentials.
            const projectId = process.env.FIREBASE_PROJECT_ID || 'demo-kadaledger';
            initializeApp({ projectId, storageBucket: process.env.FIREBASE_STORAGE_BUCKET || `${projectId}.appspot.com` });
            console.log(`Firebase Admin Initialized (emulator at ${process.env.FIRESTORE_EMULATOR_HOST})`);
        } else if (process.env.NODE_ENV === 'development' && process.env.FIREBASE_USE_APPLICATION_DEFAULT === 'true') {
            const projectId = process.env.FIREBASE_PROJECT_ID;
            if (!projectId) throw new Error('FIREBASE_PROJECT_ID is required for Application Default Credentials');
            initializeApp({
                projectId,
                credential: applicationDefault(),
                storageBucket: process.env.FIREBASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
            });
            console.log(`Firebase Admin Initialized for ${projectId} (Application Default Credentials)`);
        } else if (process.env.FIREBASE_PROJECT_ID && process.env.FIREBASE_CLIENT_EMAIL && process.env.FIREBASE_PRIVATE_KEY) {
            initializeApp({
                credential: cert({
                    projectId: process.env.FIREBASE_PROJECT_ID,
                    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
                    // Replace newlines in private key which might be escaped in env vars
                    privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
                }),
                // Attachments bucket (server-only access; see storage.rules).
                storageBucket: process.env.FIREBASE_STORAGE_BUCKET || process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
            });
            console.log('Firebase Admin Initialized');
        } else {
            configProblem = 'FIREBASE_PROJECT_ID / FIREBASE_CLIENT_EMAIL / FIREBASE_PRIVATE_KEY are not set';
            console.warn(`Firebase Admin not initialised: ${configProblem}. For local development without credentials run \`npm run dev:local\`.`);
        }
    } catch (error) {
        configProblem = process.env.NODE_ENV === 'development' && process.env.FIREBASE_USE_APPLICATION_DEFAULT === 'true'
            ? 'Application Default Credentials or FIREBASE_PROJECT_ID could not be configured'
            : describeKeyProblem(process.env.FIREBASE_PRIVATE_KEY);
        console.error(`Firebase Admin not initialised: ${configProblem}. Every database request will fail until this is fixed. For local development without credentials run \`npm run dev:local\`.`, (error as Error)?.message);
    }
}

/** True when Firestore can be used. */
export function isDatabaseConfigured(): boolean {
    return getApps().length > 0;
}

/**
 * A 503 JSON body for routes to return when the database isn't configured,
 * instead of an opaque 500. The detail is for operators; it names no secret.
 */
export function databaseUnavailableBody() {
    return {
        error: 'The service is temporarily unavailable. Please try again shortly.',
        ...(process.env.NODE_ENV !== 'production' ? { detail: configProblem ?? 'Firebase Admin is not initialised' } : {}),
    };
}

export const firebaseAdmin = {
    firestore: () => getFirestore(),
    messaging: () => getMessaging(),
    storage: () => getStorage(),
};
