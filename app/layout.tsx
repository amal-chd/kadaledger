import type { Metadata, Viewport } from "next";
import { Inter, Outfit } from "next/font/google";
import Script from "next/script";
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
  metadataBase: new URL('https://thekada.in'),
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
    url: "https://thekada.in",
    siteName: "Kada Ledger",
    title: "Kada Ledger — khata, GST invoices and inventory",
    description: "Give credit, collect faster, bill with GST and track stock — with records you can trust.",
    images: [
      {
        url: "/brand-logo-final.png",
        width: 1200,
        height: 630,
        alt: "Kada Ledger - Online Credit Book",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Kada Ledger | Digital Khata App",
    description: "Manage your business credits and debits effortlessly with Kada Ledger.",
    images: ["/brand-logo-final.png"],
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
      "@id": "https://thekada.in/#organization",
      "name": "Kada Ledger",
      "url": "https://thekada.in",
      "logo": {
        "@type": "ImageObject",
        "url": "https://thekada.in/brand-logo-final.png"
      },
      "email": "support@thekada.in"
    },
    {
      "@type": "WebSite",
      "@id": "https://thekada.in/#website",
      "url": "https://thekada.in",
      "name": "Kada Ledger",
      "publisher": {
        "@id": "https://thekada.in/#organization"
      }
    },
    {
      "@type": "SoftwareApplication",
      "name": "Kada Ledger",
      "operatingSystem": "Android, iOS, Web",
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
          <Toaster position="top-right" toastOptions={{ duration: 4000 }} />
        </ThemeProvider>
        <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
