import type { MetadataRoute } from "next";
import { API_URL } from "@/lib/constants";

export const revalidate = 3600;

const PAGE_SIZE = 50; // Matches backend listingQuerySchema limit max(50)
const MAX_PAGES = 40; // Up to 2,000 active/reserved listings

interface ListingSummary {
  id: string;
  updatedAt?: string;
  createdAt?: string;
  status?: string;
}

interface SitemapListingsResponse {
  listings?: ListingSummary[];
  pagination?: {
    totalPages?: number;
  };
}

async function fetchListingsPage(page: number): Promise<SitemapListingsResponse> {
  const res = await fetch(
    `${API_URL}/api/listings?limit=${PAGE_SIZE}&page=${page}&sort=newest`,
    {
      next: { revalidate: 3600 },
      headers: {
        Accept: "application/json",
      },
    }
  );

  if (!res.ok) {
    throw new Error(`Sitemap listings fetch failed (page=${page}): HTTP ${res.status}`);
  }

  return (await res.json()) as SitemapListingsResponse;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = (
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    "https://selloncampus.site"
  ).replace(/\/+$/, "");

  const allListings: ListingSummary[] = [];
  try {
    let page = 1;
    let totalPages = 1;

    do {
      const data = await fetchListingsPage(page);
      if (Array.isArray(data.listings)) {
        allListings.push(...data.listings);
      }
      totalPages = data.pagination?.totalPages ?? 1;
      page += 1;
    } while (page <= totalPages && page <= MAX_PAGES);
  } catch (error) {
    console.error("[sitemap] Failed to fetch listings:", error);
  }

  const activeListings = allListings.filter(
    (item) => !item.status || item.status === "ACTIVE" || item.status === "RESERVED"
  );

  const dynamicListingRoutes: MetadataRoute.Sitemap = activeListings.map((item) => {
    const timestamp = item.updatedAt || item.createdAt;
    return {
      url: `${siteUrl}/listings/${item.id}`,
      ...(timestamp ? { lastModified: new Date(timestamp) } : {}),
    };
  });

  const latestTimestamp = allListings
    .map((item) => item.updatedAt || item.createdAt)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: siteUrl,
      ...(latestTimestamp ? { lastModified: new Date(latestTimestamp) } : {}),
    },
    {
      url: `${siteUrl}/listings`,
      ...(latestTimestamp ? { lastModified: new Date(latestTimestamp) } : {}),
    },
  ];

  return [...staticRoutes, ...dynamicListingRoutes];
}
