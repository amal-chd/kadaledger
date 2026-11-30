import MarketingHeader from '@/components/marketing/MarketingHeader';
import Footer from '@/components/Footer';

/**
 * Public site shell (Kada product-family design language).
 * Always light: marketing pages don't follow the dashboard's dark mode.
 */
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
    return (
        <div className="marketing min-h-screen bg-white font-sans text-slate-700 antialiased [color-scheme:light]">
            <MarketingHeader />
            {/* Content slides under the floating header; heroes paint behind it (design-system.css). */}
            <div className="marketing-body">
                <main id="main-content">{children}</main>
            </div>
            <Footer />
        </div>
    );
}
