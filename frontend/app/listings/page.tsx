import * as React from "react";
import type { Metadata } from "next";
import { ListingsPageContent } from "./listings-content";
import { MarketplaceGrid } from "@/components/marketplace/marketplace-grid";
import { API_URL } from "@/lib/constants";
import type { GetListingsResponse } from "@/lib/types";
import type { ListingsFeedKeyParams } from "@/lib/query-keys";
import type { FilterValues } from "@/components/marketplace/filters";

const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://selloncampus.site").replace(/\/+$/, "");

interface ListingsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function firstParam(val: string | string[] | undefined): string | undefined {
  return Array.isArray(val) ? val[0] : val;
}

function parseListingsParams(
  raw: Record<string, string | string[] | undefined>
): ListingsFeedKeyParams {
  const search = firstParam(raw.search)?.trim() || undefined;
  const category = firstParam(raw.category)?.trim() || undefined;
  const condition = (firstParam(raw.condition)?.trim() as FilterValues["condition"]) || undefined;
  const minPrice = firstParam(raw.minPrice)?.trim() || undefined;
  const maxPrice = firstParam(raw.maxPrice)?.trim() || undefined;
  const sort = (firstParam(raw.sort)?.trim() as FilterValues["sort"]) || "newest";
  const pageRaw = parseInt(firstParam(raw.page) || "1", 10);
  const page = Number.isNaN(pageRaw) || pageRaw < 1 ? 1 : pageRaw;

  return {
    search,
    category,
    condition,
    minPrice,
    maxPrice,
    sort,
    page,
    limit: 12,
  };
}

async function getInitialListingsFeed(
  params: ListingsFeedKeyParams
): Promise<GetListingsResponse | undefined> {
  try {
    const query = new URLSearchParams();
    query.set("page", String(params.page ?? 1));
    query.set("limit", String(params.limit ?? 12));
    query.set("sort", params.sort || "newest");
    if (params.search) query.set("search", params.search);
    if (params.category) query.set("category", params.category);
    if (params.condition) query.set("condition", params.condition);
    if (params.minPrice && !isNaN(Number(params.minPrice))) {
      query.set("minPrice", params.minPrice);
    }
    if (params.maxPrice && !isNaN(Number(params.maxPrice))) {
      query.set("maxPrice", params.maxPrice);
    }

    const res = await fetch(`${API_URL}/api/listings?${query.toString()}`, {
      next: { revalidate: 60 },
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(3000),
    });
    if (!res.ok) return undefined;
    return (await res.json()) as GetListingsResponse;
  } catch {
    return undefined;
  }
}

export async function generateMetadata({
  searchParams,
}: ListingsPageProps): Promise<Metadata> {
  const parsed = parseListingsParams(await searchParams);
  const hasFilters = Boolean(
    parsed.search ||
      parsed.category ||
      parsed.condition ||
      parsed.minPrice ||
      parsed.maxPrice ||
      (parsed.sort && parsed.sort !== "newest")
  );
  const page = parsed.page ?? 1;
  const canonicalUrl =
    !hasFilters && page > 1
      ? `${siteUrl}/listings?page=${page}`
      : `${siteUrl}/listings`;

  const title =
    !hasFilters && page > 1
      ? `Campus Marketplace (Page ${page}) — Buy & Sell College Gear`
      : "Campus Marketplace — Buy & Sell College Gear";
  const description =
    "Explore student listings for textbooks, electronics, hostel essentials, lab equipment, and campus cycles directly from verified university peers.";

  return {
    title,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    ...(hasFilters
      ? {
          robots: {
            index: false,
            follow: true,
          },
        }
      : {}),
    openGraph: {
      title: `${title} | SellOnCampus`,
      description,
      url: canonicalUrl,
      siteName: "SellOnCampus",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} | SellOnCampus`,
      description,
    },
  };
}

function ListingsLoadingFallback() {
  return (
    <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
      <div className="h-96 sm:h-80" />
      <MarketplaceGrid listings={[]} layout="grid" isLoading hasActiveFilters={false} />
    </div>
  );
}

export default async function ListingsPage({ searchParams }: ListingsPageProps) {
  const parsedParams = parseListingsParams(await searchParams);
  const initialData = await getInitialListingsFeed(parsedParams);

  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": `${siteUrl}/listings#webpage`,
        url: `${siteUrl}/listings`,
        name: "Campus Marketplace — Buy & Sell College Gear | SellOnCampus",
        description:
          "Explore student listings for textbooks, electronics, hostel essentials, lab equipment, and campus cycles directly from verified university peers.",
        isPartOf: {
          "@type": "WebSite",
          "@id": `${siteUrl}/#website`,
          name: "SellOnCampus",
        },
      },
      {
        "@type": "BreadcrumbList",
        "@id": `${siteUrl}/listings#breadcrumb`,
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
            name: "Campus Marketplace",
            item: `${siteUrl}/listings`,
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
      <React.Suspense fallback={<ListingsLoadingFallback />}>
        <ListingsPageContent initialData={initialData} initialParams={parsedParams} />
      </React.Suspense>
    </>
  );
}
