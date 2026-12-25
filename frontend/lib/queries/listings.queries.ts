"use client";

import { useEffect, useState } from "react";

import {
  useQuery,
  useMutation,
  useQueryClient,
  keepPreviousData,
} from "@tanstack/react-query";
import { API_URL } from "@/lib/constants";
import { ApiError, fetchApiJson } from "@/lib/query-client";
import { buildListingsQuery, queryKeys, type ListingsFeedKeyParams } from "@/lib/query-keys";
import { useAuthStore } from "@/lib/stores/auth.store";
import type {
  Category,
  GetListingsResponse,
  Listing,
  ListingStatus,
} from "@/lib/types";

export const FALLBACK_CATEGORIES: Category[] = [
  { id: "095f6600-e992-4e23-8687-6c9b38163e04", name: "Books" },
  { id: "94340a8f-3f54-476a-a611-b78cf88a0864", name: "Cycles" },
  { id: "493f7421-52c1-4ee1-b859-56f23452f1bd", name: "Electronics" },
  { id: "554dc5e9-bcd0-4ff9-860c-e0e845283a96", name: "Furniture" },
  { id: "0a4677e8-9e92-4ca7-a992-e44d3985464f", name: "Hostel Items" },
  { id: "b289796a-9f4f-4226-a9bf-418c508c4335", name: "Lab Equipment" },
  { id: "8e48ab2b-f73b-40a2-a1b9-63c2b23f4b49", name: "Stationery" },
  { id: "39a4bad6-9b84-4fb7-8166-d03188e9c541", name: "Other" },
];

export function useCategories() {
  return useQuery({
    queryKey: queryKeys.listings.categories(),
    queryFn: async () => {
      const data = await fetchApiJson<{ categories?: Category[] }>(
        `${API_URL}/api/listings/categories`
      );
      if (Array.isArray(data.categories) && data.categories.length > 0) {
        return data.categories;
      }
      return FALLBACK_CATEGORIES;
    },
    staleTime: 10 * 60 * 1000, // 10 minutes
    placeholderData: FALLBACK_CATEGORIES,
  });
}

function retryOnColdStart(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
    return false;
  }
  return failureCount < 4;
}

function retryDelayBackoff(attemptIndex: number): number {
  return Math.min(2000 * 2 ** attemptIndex, 10_000);
}

export function useRecentListings(limit = 8, initialData?: Listing[]) {
  return useQuery({
    queryKey: queryKeys.listings.recent(limit),
    queryFn: async () => {
      const data = await fetchApiJson<GetListingsResponse>(
        `${API_URL}/api/listings?limit=${limit}&sort=newest`
      );
      return data.listings || [];
    },
    initialData,
    retry: retryOnColdStart,
    retryDelay: retryDelayBackoff,
  });
}

export function useListingsFeed(
  params: ListingsFeedKeyParams,
  initialFeed?: { params: ListingsFeedKeyParams; data: GetListingsResponse }
) {
  const query = buildListingsQuery(params);
  return useQuery({
    queryKey: queryKeys.listings.feed(query),
    queryFn: () => fetchApiJson<GetListingsResponse>(`${API_URL}/api/listings?${query}`),
    initialData: initialFeed && buildListingsQuery(initialFeed.params) === query ? initialFeed.data : undefined,
    placeholderData: keepPreviousData,
    retry: retryOnColdStart,
    retryDelay: retryDelayBackoff,
  });
}

export function useListingDetail(
  id: string,
  initialListing?: Listing | null,
  enabled = true
) {
  const hasMatchingInitial = Boolean(initialListing && initialListing.id === id);

  return useQuery({
    queryKey: queryKeys.listings.detail(id),
    queryFn: async () => {
      const data = await fetchApiJson<{ listing: Listing }>(
        `${API_URL}/api/listings/${id}`,
        { cache: "no-store" }
      );
      return data.listing;
    },
    enabled: Boolean(id) && enabled,
    initialData: hasMatchingInitial ? (initialListing as Listing) : undefined,
    initialDataUpdatedAt: hasMatchingInitial ? 0 : undefined,
  });
}

export function useRelatedListings(categoryName: string | undefined, currentListingId: string) {
  return useQuery({
    queryKey: queryKeys.listings.related(categoryName, currentListingId),
    queryFn: async () => {
      const queryParams = new URLSearchParams();
      queryParams.set("limit", "5");
      queryParams.set("sort", "newest");
      if (categoryName) {
        queryParams.set("search", categoryName.split(" ")[0]);
      }

      const data = await fetchApiJson<GetListingsResponse>(
        `${API_URL}/api/listings?${queryParams.toString()}`
      );
      return (data.listings || [])
        .filter((item) => item.id !== currentListingId)
        .slice(0, 4);
    },
    enabled: Boolean(currentListingId),
  });
}

type SellerFilter = "ALL" | ListingStatus;
type SellerPage = GetListingsResponse & { counts: Record<SellerFilter, number> };

export function useMyListings(enabled: boolean, searchQuery = "") {
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<SellerFilter>("ALL");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed === search) return;
    const timer = setTimeout(() => {
      setSearch(trimmed);
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery, search]);

  const query = useQuery({
    queryKey: queryKeys.listings.mine(page, filter, search),
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ page: String(page), limit: "50" });
      if (filter !== "ALL") params.set("status", filter);
      if (search) params.set("search", search);
      return fetchApiJson<SellerPage>(`${API_URL}/api/listings/me?${params}`, { signal });
    },
    enabled,
    placeholderData: keepPreviousData,
  });

  const { listings = [], counts = { ALL: 0, ACTIVE: 0, RESERVED: 0, SOLD: 0 }, pagination } = query.data ?? {};
  return {
    ...query,
    listings,
    counts,
    filter,
    changeFilter: (value: SellerFilter) => {
      setFilter(value);
      setPage(1);
    },
    paginationProps: {
      currentPage: pagination?.page ?? 1,
      totalPages: pagination?.totalPages ?? 0,
      totalItems: pagination?.total ?? 0,
      currentCount: listings.length,
      isLoading: query.isFetching,
      onPageChange: (next: number) => {
        setPage(next);
        window.scrollTo({ top: 0 });
      },
    },
  };
}

function withListingStatus(data: SellerPage | undefined, id: string, status: ListingStatus) {
  if (!data) return data;
  return {
    ...data,
    listings: data.listings.map((item) => item.id === id ? { ...item, status } : item),
  };
}


export function useUpdateListingStatusMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      listingId,
      status,
    }: {
      listingId: string;
      status: ListingStatus;
    }) => {
      return fetchApiJson<{ listing?: Listing }>(
        `${API_URL}/api/listings/${listingId}/status`,
        {
          method: "PATCH",
          body: JSON.stringify({ status }),
        }
      );
    },
    onMutate: async ({ listingId, status }) => {
      const sessionGen = useAuthStore.getState().sessionGeneration;
      await queryClient.cancelQueries({ queryKey: queryKeys.listings.detail(listingId) });
      await queryClient.cancelQueries({ queryKey: queryKeys.listings.mineAll() });

      const previousDetailStatus = queryClient.getQueryData<Listing>(
        queryKeys.listings.detail(listingId)
      )?.status;

      const previousMineStatuses = new Map<readonly unknown[], Listing["status"]>();
      const previousMineQueries = queryClient.getQueriesData<SellerPage>({
        queryKey: queryKeys.listings.mineAll(),
      });
      for (const [key, data] of previousMineQueries) {
        const match = data?.listings.find((item) => item.id === listingId);
        if (match) {
          previousMineStatuses.set(key, match.status);
        }
      }

      queryClient.setQueryData<Listing>(
        queryKeys.listings.detail(listingId),
        (old) => (old ? { ...old, status } : old)
      );

      queryClient.setQueriesData<SellerPage>(
        { queryKey: queryKeys.listings.mineAll() },
        (old) => withListingStatus(old, listingId, status)
      );

      return { sessionGen, previousDetailStatus, previousMineStatuses };
    },
    onError: (_err, { listingId }, context) => {
      if (!context || useAuthStore.getState().sessionGeneration !== context.sessionGen) {
        return;
      }
      if (context.previousDetailStatus !== undefined) {
        const rollbackStatus = context.previousDetailStatus;
        queryClient.setQueryData<Listing>(
          queryKeys.listings.detail(listingId),
          (old) => (old ? { ...old, status: rollbackStatus } : old)
        );
      }
      context.previousMineStatuses.forEach((prevStatus, key) => {
        queryClient.setQueryData<SellerPage>(key, (old) => withListingStatus(old, listingId, prevStatus));
      });
    },
    onSettled: (_data, _err, { listingId }, context) => {
      if (useAuthStore.getState().sessionGeneration !== context?.sessionGen) {
        return;
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.listings.detail(listingId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.listings.mineAll() });
      queryClient.invalidateQueries({ queryKey: queryKeys.listings.feeds() });
      queryClient.invalidateQueries({ queryKey: queryKeys.listings.recentAll() });
      queryClient.invalidateQueries({ queryKey: queryKeys.listings.relatedAll() });
    },
  });
}

export function useDeleteListingMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (listingId: string) => {
      return fetchApiJson<{ message?: string }>(
        `${API_URL}/api/listings/${listingId}`,
        { method: "DELETE" }
      );
    },
    onMutate: () => {
      return { sessionGen: useAuthStore.getState().sessionGeneration };
    },
    onSuccess: (_data, listingId, context) => {
      if (useAuthStore.getState().sessionGeneration !== context?.sessionGen) {
        return;
      }
      queryClient.removeQueries({ queryKey: queryKeys.listings.detail(listingId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.listings.mineAll() });
      queryClient.invalidateQueries({ queryKey: queryKeys.listings.feeds() });
      queryClient.invalidateQueries({ queryKey: queryKeys.listings.recentAll() });
      queryClient.invalidateQueries({ queryKey: queryKeys.listings.relatedAll() });
    },
  });
}

export function useCreateListingMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (formData: FormData) => {
      return fetchApiJson<{ message: string; listing?: Listing }>(
        `${API_URL}/api/listings`,
        {
          method: "POST",
          body: formData,
        }
      );
    },
    onMutate: () => {
      return { sessionGen: useAuthStore.getState().sessionGeneration };
    },
    onSuccess: (data, _variables, context) => {
      if (useAuthStore.getState().sessionGeneration !== context?.sessionGen) {
        return;
      }
      if (data.listing) {
        queryClient.setQueryData(
          queryKeys.listings.detail(data.listing.id),
          data.listing
        );
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.listings.mineAll() });
      queryClient.invalidateQueries({ queryKey: queryKeys.listings.feeds() });
      queryClient.invalidateQueries({ queryKey: queryKeys.listings.recentAll() });
      queryClient.invalidateQueries({ queryKey: queryKeys.listings.relatedAll() });
    },
  });
}

export function useUpdateListingMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      listingId,
      formData,
    }: {
      listingId: string;
      formData: FormData;
    }) => {
      return fetchApiJson<{ message: string; listing?: Listing }>(
        `${API_URL}/api/listings/${listingId}`,
        {
          method: "PATCH",
          body: formData,
        }
      );
    },
    onMutate: () => {
      return { sessionGen: useAuthStore.getState().sessionGeneration };
    },
    onSuccess: (data, { listingId }, context) => {
      if (useAuthStore.getState().sessionGeneration !== context?.sessionGen) {
        return;
      }
      if (data.listing) {
        queryClient.setQueryData(queryKeys.listings.detail(listingId), data.listing);
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.listings.detail(listingId) });
      queryClient.invalidateQueries({ queryKey: queryKeys.listings.mineAll() });
      queryClient.invalidateQueries({ queryKey: queryKeys.listings.feeds() });
      queryClient.invalidateQueries({ queryKey: queryKeys.listings.recentAll() });
      queryClient.invalidateQueries({ queryKey: queryKeys.listings.relatedAll() });
    },
  });
}
