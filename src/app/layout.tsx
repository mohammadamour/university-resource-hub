import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/react";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { SITE_NAME, SITE_NAME_EN, SITE_URL } from "@/lib/constants";
import SessionTracker from "@/components/features/SessionTracker";
import "./globals.css";

const ROOT_SEO_TITLE = `${SITE_NAME} | ملخصات جامعة جدارا، أسئلة سنوات وكويزات تفاعلية`;
const ROOT_SEO_DESCRIPTION =
  "منصة ملخصات لطلاب جامعة جدارا — ملخصات دراسية، سلايدات، أسئلة سنوات سابقة، وكويزات تفاعلية مجانية بدون تسجيل دخول (Molakhasat).";

export const metadata: Metadata = {
  title: {
    default: ROOT_SEO_TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: ROOT_SEO_DESCRIPTION,
  keywords: [
    "ملخصات",
    "موقع ملخصات",
    "ملخصات جدارا",
    "ملخصات جامعة جدارا",
    "جامعة جدارا",
    "أسئلة سنوات جدارا",
    "كويزات جامعة جدارا",
    "سلايدات جامعة جدارا",
    "تخصصات IT جدارا",
    "molakhasat",
    "mulakhasat",
    "molakhasat.me",
    "jadara university summaries",
  ],
  metadataBase: new URL(SITE_URL),
  alternates: {
    canonical: "/",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  verification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION }
    : undefined,
  openGraph: {
    title: ROOT_SEO_TITLE,
    description: ROOT_SEO_DESCRIPTION,
    url: "/",
    siteName: SITE_NAME,
    locale: "ar_JO",
    type: "website",
    images: [
      {
        url: "/og-default.jpg",
        width: 1200,
        height: 630,
        alt: `${SITE_NAME} — منصة ملخصات جامعة جدارا`,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: ROOT_SEO_TITLE,
    description: ROOT_SEO_DESCRIPTION,
    images: ["/og-default.jpg"],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  // Structured data helps Google display the Arabic brand name ("ملخصات") above the URL in search snippets
  const websiteJsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: SITE_NAME,
    alternateName: [SITE_NAME_EN, "Mulakhasat", "ملخصات جدارا", "ملخصات جامعة جدارا"],
    url: SITE_URL,
    inLanguage: "ar",
  };

  return (
    <html
      lang="ar"
      dir="rtl"
      className="h-full antialiased"
    >
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Arabic:wght@400;500;600;700&family=Reem+Kufi:wght@500;600;700&display=swap"
          rel="stylesheet"
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
        />
      </head>
      <body className="min-h-full flex flex-col bg-background text-foreground font-sans">
        {children}
        {/* Session duration, action count, bounce & returning visit tracker */}
        <SessionTracker />
        {/* Vercel Analytics: page views, referrers, country breakdown */}
        <Analytics />
        {/* Speed Insights: real Web Vitals (LCP, CLS, FID) from actual student devices */}
        <SpeedInsights />
      </body>
    </html>
  );
}
