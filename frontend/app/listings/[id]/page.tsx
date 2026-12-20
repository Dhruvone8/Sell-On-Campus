import * as React from "react";
import type { Metadata } from "next";
import { ListingDetailContent } from "./listing-detail-content";
import { Skeleton } from "@/components/ui/skeleton";
import { Listing } from "@/lib/types";
import { API_URL, APP_LOGO_URL } from "@/lib/constants";

interface PageProps {
  params: Promise<{ id: string }>;
}

const siteUrl = (
  process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
  process.env.NEXT_PUBLIC_APP_URL?.trim() ||
  "https://selloncampus.site"
).replace(/\/+$/, "");

async function getListing(id: string): Promise<Listing | null> {
  const res = await fetch(`${API_URL}/api/listings/${id}`, {
    next: { revalidate: 60 },
    headers: {
      Accept: "application/json",
    },
  });

  if (res.status === 404) {
    return null;
  }

  if (!res.ok) {
    throw new Error(`Listing API returned ${res.status} for id=${id}`);
  }

  const data = await res.json();
  return data.listing ?? null;
}

const CONDITION_SCHEMA_MAP: Record<string, string> = {
  NEW: "https://schema.org/NewCondition",
  LIKE_NEW: "https://schema.org/UsedCondition",
  GOOD: "https://schema.org/UsedCondition",
  FAIR: "https://schema.org/UsedCondition",
};

const CONDITION_LABEL_MAP: Record<string, string> = {
  NEW: "Brand New",
  LIKE_NEW: "Like New",
  GOOD: "Good Condition",
  FAIR: "Fair Condition",
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const listing = await getListing(id);

  if (!listing) {
    // Avoid 404 here so the client can perform a credentialed no-store fetch for REMOVED_BY_ADMIN listings
    return {
      title: "Listing Unavailable",
      robots: {
        index: false,
        follow: false,
      },
    };
  }

  const baseTitle =
    listing.title.length > 36
      ? `${listing.title.slice(0, 33).trimEnd()}...`
      : listing.title;
  const condLabel = listing.condition
    ? CONDITION_LABEL_MAP[listing.condition] || "Used"
    : "Used";
  const numericPrice = Number(listing.price);
  const hasValidPrice =
    listing.price !== undefined &&
    listing.price !== null &&
    Number.isFinite(numericPrice) &&
    numericPrice > 0;
  const priceFormatted = hasValidPrice
    ? `₹${numericPrice.toLocaleString("en-IN")}`
    : "";

  const title = priceFormatted
    ? `${baseTitle} – ${condLabel}, ${priceFormatted}`
    : `${baseTitle} – ${condLabel}`;

  const descSnippet = listing.description
    ? listing.description.replace(/\s+/g, " ").trim().slice(0, 155)
    : "Buy and sell pre-owned campus essentials directly from verified university peers on SellOnCampus.";
  const description = priceFormatted
    ? `${priceFormatted} • ${descSnippet}`
    : descSnippet;

  const userPhoto = listing.images?.[0]?.imageUrl;
  const mainImage = userPhoto || APP_LOGO_URL;
  const pageUrl = `${siteUrl}/listings/${id}`;

  return {
    title,
    description,
    robots: {
      index: listing.status !== "SOLD",
      follow: true,
    },
    openGraph: {
      title: `${title} | SellOnCampus`,
      description,
      url: pageUrl,
      siteName: "SellOnCampus",
      type: "website",
      images: mainImage
        ? [
            {
              url: mainImage,
              alt: listing.title,
            },
          ]
        : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | SellOnCampus`,
      description,
      images: mainImage ? [mainImage] : undefined,
    },
    alternates: {
      canonical: pageUrl,
    },
  };
}

function DetailLoadingFallback() {
  return (
    <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col gap-6 animate-pulse">
      <Skeleton className="h-6 w-72 rounded-lg" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 flex flex-col gap-6">
          <Skeleton className="w-full aspect-[4/3] rounded-2xl" />
          <div className="grid grid-cols-4 gap-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="aspect-[4/3] rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
        <div className="lg:col-span-5 flex flex-col gap-5">
          <Skeleton className="h-72 w-full rounded-2xl" />
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  );
}

export default async function ListingDetailPage({ params }: PageProps) {
  const { id } = await params;
  const listing = await getListing(id);

  if (!listing) {
    // Fall back to a credentialed no-store client fetch so owners/active admins can still view REMOVED_BY_ADMIN listings
    return (
      <React.Suspense fallback={<DetailLoadingFallback />}>
        <ListingDetailContent id={id} initialListing={null} />
      </React.Suspense>
    );
  }

  const pageUrl = `${siteUrl}/listings/${id}`;
  const images = listing.images?.map((img) => img.imageUrl) || [];
  if (images.length === 0 && APP_LOGO_URL) {
    images.push(APP_LOGO_URL);
  }

  const categoryName = listing.category?.name || "Campus Gear";
  const numericPrice = Number(listing.price);
  const hasValidOfferPrice =
    listing.price !== undefined &&
    listing.price !== null &&
    Number.isFinite(numericPrice) &&
    numericPrice >= 0;

  const availability =
    listing.status === "SOLD"
      ? "https://schema.org/SoldOut"
      : listing.status === "RESERVED"
      ? "https://schema.org/LimitedAvailability"
      : "https://schema.org/InStock";

  // Structured Data (Product + BreadcrumbList)
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Product",
        "@id": `${pageUrl}#product`,
        name: listing.title,
        description: listing.description,
        image: images,
        category: categoryName,
        ...(listing.brand ? { brand: { "@type": "Brand", name: listing.brand } } : {}),
        ...(listing.model ? { model: listing.model } : {}),
        ...(hasValidOfferPrice
          ? {
              offers: {
                "@type": "Offer",
                url: pageUrl,
                price: numericPrice,
                priceCurrency: "INR",
                itemCondition:
                  (listing.condition && CONDITION_SCHEMA_MAP[listing.condition]) ||
                  "https://schema.org/UsedCondition",
                availability,
                seller: {
                  "@type": "Organization",
                  name: "Verified campus student seller",
                },
              },
            }
          : {}),
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${pageUrl}#breadcrumb`,
        itemListElement: [
          {
            "@type": "ListItem",
            position: 1,
            name: "Home",
            item: siteUrl,
          },
          {
            "@type": "ListItem",
            position: 2,
            name: "Marketplace",
            item: `${siteUrl}/listings`,
          },
          {
            "@type": "ListItem",
            position: 3,
            name: categoryName,
            item: `${siteUrl}/listings?category=${encodeURIComponent(categoryName)}`,
          },
          {
            "@type": "ListItem",
            position: 4,
            name: listing.title,
            item: pageUrl,
          },
        ],
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
        }}
      />
      <React.Suspense fallback={<DetailLoadingFallback />}>
        <ListingDetailContent id={id} initialListing={listing} />
      </React.Suspense>
    </>
  );
}
