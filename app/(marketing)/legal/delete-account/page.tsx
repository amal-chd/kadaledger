import { LegalPage } from '@/components/marketing/ui';

export const metadata = {
    title: 'Delete your Kada Ledger account',
    description: 'Request deletion of your Kada Ledger account and associated business records.',
};

export default function DeleteAccountPage() {
    return (
        <LegalPage title="Delete your Kada Ledger account" updated="20 December 2026">
            <section>
                <h2>Request deletion</h2>
                <p>Email support using the button below. Include the business name and phone number on your Kada Ledger account so we can verify ownership. If you sign in with Google or Apple and have no phone number on the account, say which one you use. Keep your password and one-time codes private.</p>
                <p><a href="mailto:support@thekada.in?subject=Kada%20Ledger%20account%20deletion">Email Kada Ledger support to request deletion</a></p>
            </section>
            <section>
                <h2>Before you submit</h2>
                <p>Download any business records you need from the web dashboard under Settings. If you subscribed through Google Play or the App Store, cancel renewal in that store to stop future charges.</p>
            </section>
            <section>
                <h2>What the request covers</h2>
                <p>After we verify the request, it covers your account, customer and supplier records, ledger entries, invoices and attachments. Payment records may be retained where needed for tax, fraud prevention or legal obligations. Support will explain any retention that applies.</p>
            </section>
        </LegalPage>
    );
}
