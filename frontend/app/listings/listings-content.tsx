"use client";

import "./exchange.css";
import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { GetListingsResponse, ListingPagination } from "@/lib/types";
import { MarketplaceHeader } from "@/components/marketplace/marketplace-header";
import { MarketplaceControls } from "@/components/marketplace/marketplace-controls";
import { MarketplaceGrid } from "@/components/marketplace/marketplace-grid";
import { MarketplacePagination } from "@/components/marketplace/marketplace-pagination";
import type { FilterValues } from "@/components/marketplace/filters";
import { useListingsFeed } from "@/lib/queries/listings.queries";
import type { ListingsFeedKeyParams } from "@/lib/query-keys";

export interface ListingsPageContentProps {
  initialData?: GetListingsResponse;
  initialParams?: ListingsFeedKeyParams;
}

export function ListingsPageContent({
  initialData,
  initialParams,
}: ListingsPageContentProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Parse filters from URL
  const search = searchParams.get("search") || undefined;
  const category = searchParams.get("category") || undefined;
  const condition = (searchParams.get("condition") as FilterValues["condition"]) || undefined;
  const minPrice = searchParams.get("minPrice") || undefined;
  const maxPrice = searchParams.get("maxPrice") || undefined;
  const sort = (searchParams.get("sort") as FilterValues["sort"]) || "newest";
  const pageParam = parseInt(searchParams.get("page") || "1", 10);
  const currentPage = isNaN(pageParam) || pageParam < 1 ? 1 : pageParam;

  const filters: FilterValues = React.useMemo(
    () => ({
      search,
      category,
      condition,
      minPrice,
      maxPrice,
      sort,
    }),
    [search, category, condition, minPrice, maxPrice, sort]
  );

  // Layout mode
  const [layout, setLayout] = React.useState<"grid" | "list">("grid");

  const {
    data,
    isError,
    refetch,
    isPending: isLoading,
    isPlaceholderData,
    isFetching,
  } = useListingsFeed(
    {
      ...filters,
      page: currentPage,
      limit: 12,
    },
    initialData && initialParams
      ? { params: initialParams, data: initialData }
      : undefined
  );

  const isTransitioning = isPlaceholderData && isFetching;

  const listings = data?.listings || [];
  const pagination: ListingPagination = data?.pagination || {
    page: currentPage,
    limit: 12,
    total: listings.length,
    totalPages: 1,
  };

  const hasActiveFilters = Boolean(search || category || condition || minPrice || maxPrice);

  const buildUrlWithFilters = React.useCallback(
    (newFilters: Partial<FilterValues>, newPage = 1) => {
      const merged = { ...filters, ...newFilters };
      const params = new URLSearchParams();

      if (merged.search) params.set("search", merged.search);
      if (merged.category) params.set("category", merged.category);
      if (merged.condition) params.set("condition", merged.condition);
      if (merged.minPrice) params.set("minPrice", merged.minPrice);
      if (merged.maxPrice) params.set("maxPrice", merged.maxPrice);
      if (merged.sort && merged.sort !== "newest") params.set("sort", merged.sort);
      if (newPage > 1) params.set("page", String(newPage));

      const queryString = params.toString();
      return `/listings${queryString ? `?${queryString}` : ""}`;
    },
    [filters]
  );

  // Update URL helper
  const updateUrlWithFilters = React.useCallback(
    (newFilters: Partial<FilterValues>, newPage = 1) => {
      router.push(buildUrlWithFilters(newFilters, newPage), { scroll: false });
    },
    [buildUrlWithFilters, router]
  );

  const handleFilterChange = (newFilters: Partial<FilterValues>) => {
    updateUrlWithFilters(newFilters, 1);
  };

  const handleResetFilters = () => {
    router.push("/listings", { scroll: false });
  };

  const handlePageChange = (page: number) => {
    updateUrlWithFilters({}, page);
    window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
  };

  return (
    <div className="exchange mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
      <MarketplaceHeader category={category} onFilterChange={handleFilterChange} />
      <MarketplaceControls
        totalItems={data && !isTransitioning ? pagination.total : undefined}
        filters={filters}
        onFilterChange={handleFilterChange}
        onResetFilters={handleResetFilters}
        layout={layout}
        onLayoutChange={setLayout}
      />
      {isError && (
        <div role="alert" className="py-10 text-center">
          <p className="font-bold">We couldn’t load the latest listings.</p>
          <button className="mt-3 font-semibold text-brand-700 underline" onClick={() => refetch()}>Try again</button>
        </div>
      )}
      {(!isError || data) && (
        <MarketplaceGrid
          listings={listings}
          isLoading={isLoading}
          isUpdating={isTransitioning}
          layout={layout}
          onResetFilters={handleResetFilters}
          hasActiveFilters={hasActiveFilters}
        />
      )}
      {!isLoading && pagination.totalPages > 1 && (
        <MarketplacePagination
          currentPage={currentPage}
          totalPages={pagination.totalPages}
          totalItems={pagination.total}
          currentCount={listings.length}
          isLoading={isTransitioning}
          getPageHref={(page) => buildUrlWithFilters({}, page)}
          onPageChange={handlePageChange}
        />
      )}
    </div>
  );
}
