import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import ReactDOM from "react-dom";
import "./globals.css";
import { AppShell } from "@/components/layout/app-shell";
import { APP_LOGO_URL, APP_FAVICON_URL, getFaviconUrl } from "@/lib/constants";

const plusJakartaSans = localFont({
  src: "./fonts/plus-jakarta-sans-latin.woff2",
  variable: "--font-jakarta",
  weight: "400 800",
  display: "swap",
});

const siteBaseUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://selloncampus.site";

export const viewport: Viewport = {
  themeColor: "#f95a1e",
  width: "device-width",
  initialScale: 1,
};

export const metadata: Metadata = {
  metadataBase: new URL(siteBaseUrl),
  applicationName: "SellOnCampus",
  title: {
    default: "SellOnCampus — Campus Marketplace",
    template: "%s | SellOnCampus",
  },
  description:
    "Direct student-to-student campus marketplace. Buy and sell textbooks, electronics, cycles, and hostel essentials with verified students.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "SellOnCampus",
  },
  keywords: [
    "campus marketplace",
    "sell textbooks",
    "student marketplace",
    "buy college books",
    "used hostel essentials",
    "student to student campus sales",
    "campus cycles",
    "university gear exchange",
  ],
  openGraph: {
    title: "SellOnCampus — Campus Marketplace",
    description:
      "Direct student-to-student campus marketplace. Buy and sell textbooks, electronics, cycles, and hostel essentials with verified students.",
    url: siteBaseUrl,
    siteName: "SellOnCampus",
    locale: "en_IN",
    type: "website",
    images: APP_LOGO_URL
      ? [
          {
            url: APP_LOGO_URL,
            alt: "SellOnCampus Logo",
          },
        ]
      : undefined,
  },
  twitter: {
    card: "summary_large_image",
    title: "SellOnCampus — Campus Marketplace",
    description:
      "Direct student-to-student campus marketplace. Buy and sell textbooks, electronics, cycles, and hostel essentials with verified students.",
    images: APP_LOGO_URL ? [APP_LOGO_URL] : undefined,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  icons: {
    icon: [
      {
        url: getFaviconUrl(APP_FAVICON_URL, 32),
        sizes: "32x32",
        type: "image/png",
      },
      {
        url: getFaviconUrl(APP_FAVICON_URL, 64),
        sizes: "64x64",
        type: "image/png",
      },
      {
        url: APP_FAVICON_URL,
        type: "image/png",
      },
    ],
    shortcut: APP_FAVICON_URL,
    apple: [
      {
        url: getFaviconUrl(APP_FAVICON_URL, 180, true),
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  ReactDOM.preconnect("https://res.cloudinary.com");
  if (APP_LOGO_URL) {
    ReactDOM.preload(APP_LOGO_URL, { as: "image" });
  }

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakartaSans.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-canvas text-charcoal-900 font-sans selection:bg-brand-100 selection:text-brand-900">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
