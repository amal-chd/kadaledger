import type { Metadata, Viewport } from "next";
import { Inter, Outfit } from "next/font/google";
import "./globals.css";
import { Toaster } from 'react-hot-toast';
import { ThemeProvider } from "./components/theme-provider";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const outfit = Outfit({ subsets: ["latin"], variable: "--font-outfit", display: "swap" });

// Pinch-zoom stays enabled (WCAG 1.4.4); the old maximumScale/userScalable lock is gone.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b1b33",
};

export const metadata: Metadata = {
  metadataBase: new URL('https://ledger.thekada.in'),
  title: {
    default: "Kada Ledger — khata, GST invoices and inventory",
    template: "%s | Kada Ledger"
  },
  description: "Customer and supplier khata, GST invoices, inventory and WhatsApp reminders with a UPI link — on phone and web. Free to start.",
  keywords: ["online credit book", "digital khata book", "ledger book app", "business accounting india", "udhar khata", "cash book app", "Kada Ledger"],
  authors: [{ name: "Kada Ledger Team" }],
  openGraph: {
    type: "website",
    locale: "en_IN",
    url: "https://ledger.thekada.in",
    siteName: "Kada Ledger",
    title: "Kada Ledger — khata, GST invoices and inventory",
    description: "Give credit, collect faster, bill with GST and track stock — with records you can trust.",
    images: [
      {
        url: "/release/feature-graphic.jpg",
        width: 1024,
        height: 500,
        alt: "Kada Ledger - Online Credit Book",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Kada Ledger | Digital Khata App",
    description: "Manage your business credits and debits effortlessly with Kada Ledger.",
    images: ["/release/feature-graphic.jpg"],
  },
  icons: {
    icon: "/brand-logo-final.png",
    shortcut: "/brand-logo-final.png",
    apple: "/brand-logo-final.png",
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": "https://ledger.thekada.in/#organization",
      "name": "Kada Ledger",
      "url": "https://ledger.thekada.in",
      "logo": {
        "@type": "ImageObject",
        "url": "https://ledger.thekada.in/brand-logo-final.png"
      },
      "email": "support@thekada.in"
    },
    {
      "@type": "WebSite",
      "@id": "https://ledger.thekada.in/#website",
      "url": "https://ledger.thekada.in",
      "name": "Kada Ledger",
      "publisher": {
        "@id": "https://ledger.thekada.in/#organization"
      }
    },
    {
      "@type": "SoftwareApplication",
      "name": "Kada Ledger",
      "operatingSystem": "Android, Web",
      "applicationCategory": "BusinessApplication",
      "offers": {
        "@type": "Offer",
        "price": "0",
        "priceCurrency": "INR"
      }
    }
  ]
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en-IN" suppressHydrationWarning data-scroll-behavior="smooth" className={`${inter.variable} ${outfit.variable}`}>
      <body
        className="antialiased bg-background text-foreground font-sans"
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
          />
          {children}
          <Toaster position="top-center" toastOptions={{ duration: 4000, className: 'liquid-glass !rounded-2xl !text-sm !font-medium !text-ink dark:!text-white', style: { background: 'var(--lg-fill)', boxShadow: 'inset 0 1px 0 var(--lg-rim), var(--lg-shadow)', color: 'inherit' } }} />
        </ThemeProvider>
      </body>
    </html>
  );
}
