import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';

const DEFAULT_PLANS = [
    {
        id: 'monthly',
        name: 'Monthly Starter',
        interval: 'month',
        price: 199,
        isActive: true,
        features: ['Unlimited customers & suppliers', 'WhatsApp reminders with UPI pay link', 'PDF statements', 'Email support'],
        sortOrder: 1,
    },
    {
        id: 'yearly',
        name: 'Yearly Growth',
        interval: 'year',
        price: 1999,
        isActive: true,
        save: 'Save ~16%',
        features: ['Everything in Starter', 'Invoices with tax', 'Reports for any date range', 'Priority support'],
        sortOrder: 2,
    },
    {
        id: 'lifetime',
        name: 'Lifetime Enterprise',
        interval: 'lifetime',
        price: 6499,
        isActive: true,
        save: 'Best Value',
        features: ['Everything in Growth', 'One-time payment', 'All future updates'],
        sortOrder: 3,
    },
];

export async function GET() {
    try {
        if (!firebaseAdmin.apps.length) {
            return NextResponse.json(DEFAULT_PLANS);
        }

        const db = firebaseAdmin.firestore();
        // Fetch all plans and filter/sort in memory to avoid composite index requirement
        const plansSnapshot = await db.collection('plans').get();

        if (plansSnapshot.empty) {
            return NextResponse.json(DEFAULT_PLANS);
        }

        const plans = plansSnapshot.docs
            .map(doc => ({ id: doc.id, ...doc.data() }))
            .filter((plan: any) => plan.isActive === true)
            .sort((a: any, b: any) => (a.price || 0) - (b.price || 0));

        return NextResponse.json(plans);
    } catch (error) {
        console.warn('API PLANS WARN (Falling back to default plans):', error);
        return NextResponse.json(DEFAULT_PLANS);
    }
}
