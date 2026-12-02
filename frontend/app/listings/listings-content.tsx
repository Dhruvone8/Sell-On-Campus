"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { GetListingsResponse, ListingPagination } from "@/lib/types";
import {
  MarketplaceHeader,
  FilterSidebar,
  MobileFilterDrawer,
  MarketplaceControls,
  MarketplaceGrid,
  MarketplacePagination,
  FilterValues,
} from "@/components/marketplace";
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
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = React.useState(false);

  const {
    data,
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

  // Compute active non-default filter count
  const activeFilterCount = React.useMemo(() => {
    let count = 0;
    if (filters.search) count++;
    if (filters.category) count++;
    if (filters.condition) count++;
    if (filters.minPrice || filters.maxPrice) count++;
    return count;
  }, [filters]);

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
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 w-full overflow-x-hidden">
      {/* Campus Status Banner */}
      <MarketplaceHeader
        onOpenMobileFilters={() => setIsMobileDrawerOpen(true)}
        activeFilterCount={activeFilterCount}
      />

      {/* Main Workspace (Sticky Filter + Listings Grid) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Sticky Filter Panel (Desktop) */}
        <aside className="lg:col-span-3 w-full lg:sticky lg:top-20 z-10 hidden lg:block">
          <FilterSidebar
            filters={filters}
            onFilterChange={handleFilterChange}
            onResetFilters={handleResetFilters}
            activeFilterCount={activeFilterCount}
          />
        </aside>

        {/* Right Listings Section */}
        <section className="lg:col-span-9 flex flex-col gap-6 w-full">
          <h2 className="sr-only">Marketplace Listings</h2>
          {/* Controls & Meta Bar */}
          <MarketplaceControls
            totalItems={pagination.total}
            filters={filters}
            onFilterChange={handleFilterChange}
            layout={layout}
            onLayoutChange={setLayout}
          />

          {/* Listings Grid or List or Skeletons or Empty */}
          <MarketplaceGrid
            listings={listings}
            isLoading={isLoading}
            isUpdating={isTransitioning}
            layout={layout}
            onResetFilters={handleResetFilters}
            hasActiveFilters={activeFilterCount > 0}
          />

          {/* Pagination Controls */}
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
        </section>
      </div>

      {/* Mobile Filters Slide-over */}
      <MobileFilterDrawer
        isOpen={isMobileDrawerOpen}
        onClose={() => setIsMobileDrawerOpen(false)}
        filters={filters}
        onFilterChange={handleFilterChange}
        onResetFilters={handleResetFilters}
        activeFilterCount={activeFilterCount}
      />
    </div>
  );
}
