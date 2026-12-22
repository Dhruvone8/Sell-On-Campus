import type { Metadata } from "next";
import { HeroSection } from "@/components/home/hero-section";
import { CategoryGrid } from "@/components/home/category-grid";
import { RecentListings } from "@/components/home/recent-listings";
import { HowItWorks } from "@/components/home/how-it-works";
import { TrustPillars } from "@/components/home/trust-pillars";
import { FaqSection } from "@/components/home/faq-section";
import { SocialShareBanner } from "@/components/home/social-share-banner";
import { CtaBanner } from "@/components/home/cta-banner";
import { CAMPUS_FAQS } from "@/components/home/faq-data";
import { API_URL, APP_FAVICON_URL, APP_LOGO_URL } from "@/lib/constants";
import type { GetListingsResponse, Listing } from "@/lib/types";

const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://selloncampus.site").replace(/\/+$/, "");

async function getInitialRecentListings(): Promise<Listing[] | undefined> {
  try {
    const res = await fetch(`${API_URL}/api/listings?limit=8&sort=newest`, {
      next: { revalidate: 300 },
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return undefined;
    const data = (await res.json()) as GetListingsResponse;
    return Array.isArray(data.listings) ? data.listings : undefined;
  } catch {
    return undefined;
  }
}

export const metadata: Metadata = {
  title: "SellOnCampus | Student Marketplace For Your Campus",
  description:
    "Buy, sell, and trade textbooks, electronics, hostel essentials, and cycles directly with fellow students. Verified campus emails only.",
  alternates: {
    canonical: siteUrl,
  },
  openGraph: {
    title: "SellOnCampus | Student Marketplace For Your Campus",
    description:
      "Buy, sell, and trade textbooks, electronics, hostel essentials, and cycles directly with fellow students. Verified campus emails only.",
    url: siteUrl,
    siteName: "SellOnCampus",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "SellOnCampus | Student Marketplace For Your Campus",
    description:
      "Buy, sell, and trade textbooks, electronics, hostel essentials, and cycles directly with fellow students. Verified campus emails only.",
  },
};

export default async function HomePage() {
  const initialListings = await getInitialRecentListings();
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: siteUrl,
        name: "SellOnCampus",
        description:
          "Peer-to-peer campus marketplace for university students. Buy, sell, and trade textbooks, hostel gear, and cycles safely.",
        potentialAction: {
          "@type": "SearchAction",
          target: {
            "@type": "EntryPoint",
            urlTemplate: `${siteUrl}/listings?search={search_term_string}`,
          },
          "query-input": "required name=search_term_string",
        },
      },
      {
        "@type": "Organization",
        "@id": `${siteUrl}/#organization`,
        name: "SellOnCampus",
        url: siteUrl,
        logo: APP_LOGO_URL || APP_FAVICON_URL,
        sameAs: ["https://github.com/Dhruvone8/Sell-On-Campus"],
      },
      {
        "@type": "FAQPage",
        "@id": `${siteUrl}/#faq`,
        mainEntity: CAMPUS_FAQS.map((faq) => ({
          "@type": "Question",
          name: faq.question,
          acceptedAnswer: {
            "@type": "Answer",
            text: faq.answer,
          },
        })),
      },
    ],
  };

  return (
    <div className="w-full flex flex-col">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
        }}
      />
      <HeroSection />
      <CategoryGrid />
      <RecentListings initialListings={initialListings} />
      <HowItWorks />
      <TrustPillars />
      <FaqSection />
      <SocialShareBanner />
      <CtaBanner />
    </div>
  );
}
