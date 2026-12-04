import * as React from "react";
import type { Metadata } from "next";
import { ListingsPageContent } from "./listings-content";
import { Skeleton } from "@/components/ui/skeleton";
import { API_URL } from "@/lib/constants";
import type { GetListingsResponse } from "@/lib/types";
import type { ListingsFeedKeyParams } from "@/lib/query-keys";
import type { FilterValues } from "@/components/marketplace";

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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 w-full space-y-6 animate-pulse">
      <Skeleton className="h-20 w-full rounded-2xl" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="hidden lg:block lg:col-span-3">
          <Skeleton className="h-96 w-full rounded-2xl" />
        </div>
        <div className="lg:col-span-9 space-y-6">
          <Skeleton className="h-14 w-full rounded-2xl" />
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="aspect-square w-full rounded-2xl" />
            ))}
          </div>
        </div>
      </div>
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
