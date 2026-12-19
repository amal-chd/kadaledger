import { LegalPage } from '@/components/marketing/ui';

export const metadata = {
    title: 'Terms of service',
    description: 'The terms that apply when you use Kada Ledger.',
};

export default function TermsPage() {
    return (
        <LegalPage title="Terms of service" updated="4 December 2026">
            <section>
                <h2>Agreement to terms</h2>
                <p>By accessing or using Kada Ledger, you agree to be bound by these Terms of Service. If you do not agree to all of these terms, you are prohibited from using our services.</p>
            </section>
            <section>
                <h2>Service description</h2>
                <p>Kada Ledger provides a digital cloud-based platform for merchants to manage customer credit, transactions, and payments. Our service includes web access, mobile applications, and automated communication tools.</p>
            </section>
            <section>
                <h2>User responsibilities</h2>
                <ul>
                    <li>You must provide accurate and complete business information.</li>
                    <li>You are responsible for maintaining the confidentiality of your account.</li>
                    <li>You must not use the service for any illegal or unauthorized purpose.</li>
                </ul>
            </section>
            <section>
                <h2>Fair use policy</h2>
                <p>We reserve the right to limit or terminate service for accounts that exhibit abnormal usage patterns or attempt to reverse-engineer our proprietary systems.</p>
            </section>
            <section>
                <h2>Subscription and payments</h2>
                <p>Paid web plans are prepaid and run for the period shown at checkout. In-app subscriptions renew through the store until cancelled. Use the original store to manage or cancel those subscriptions and request refunds. For a web payment or refund question, contact support@thekada.in. Applicable consumer rights continue to apply.</p>
            </section>
        </LegalPage>
    );
}
