import { LegalPage } from '@/components/marketing/ui';

export const metadata = {
    title: 'Privacy policy',
    description: 'How Kada Ledger collects, uses and protects your personal and business information.',
};

export default function PrivacyPage() {
    return (
        <LegalPage title="Privacy policy" updated="20 December 2026">
            <section>
                <h2>Introduction</h2>
                <p>At Kada Ledger, we are committed to protecting the privacy of our users. This Privacy Policy outlines how we collect, use, and safeguard your personal and business information when you use our platform.</p>
            </section>
            <section>
                <h2>Information we collect</h2>
                <ul>
                    <li>Business details (name, address, GSTIN if you add one)</li>
                    <li>Contact information (phone number, email)</li>
                    <li>Transaction records, invoices, stock records and customer ledger data</li>
                    <li>Files you attach to entries (bill and receipt photos, PDFs)</li>
                    <li>Device information and usage logs for security monitoring</li>
                </ul>
            </section>
            <section>
                <h2>How we use your data</h2>
                <p>Your data is strictly used to provide and improve the Kada Ledger service. This includes processing transactions, providing analytics, preparing reminders you choose to send, and ensuring the security of your account. We never sell your data to third parties.</p>
            </section>
            <section>
                <h2>How we protect it</h2>
                <p>All data transmitted between your device and our servers is encrypted in transit (TLS). Records and attachments are stored on Google Cloud (Firebase), which encrypts data at rest. Passwords are never stored in readable form — only as a salted bcrypt hash. Attachments can be opened only by your signed-in account.</p>
            </section>
            <section>
                <h2>Signing in with Google or Apple</h2>
                <p>You can open your ledger with a Google or Apple account instead of a password. We store the permanent account identifier Google or Apple gives us. On the website, we also check your Google email address to identify the administrator. We don&apos;t save that address in your ledger or request your contacts or password from Google or Apple. Signing in this way doesn&apos;t share your ledger records with them. You can disconnect either one in Settings while another way to sign in remains.</p>
            </section>
            <section>
                <h2>Subscription payments</h2>
                <p>Razorpay processes web payments. Google Play and Apple process in-app payments on their respective stores. Kada Ledger verifies purchases directly with Google Play and Apple using a pseudonymous account identifier. We use payment references, subscription status and access dates to activate and restore paid access.</p>
            </section>
            <section>
                <h2>Your rights</h2>
                <p>You can <a href="/legal/delete-account">request account and data deletion</a> or ask us to access or correct your data. You can also request a portable copy of your ledger records for your own compliance needs by writing to <a href="mailto:support@thekada.in">support@thekada.in</a>.</p>
            </section>
        </LegalPage>
    );
}
