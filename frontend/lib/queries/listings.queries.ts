"use client";

import {
  useQuery,
  useMutation,
  useQueryClient,
  keepPreviousData,
} from "@tanstack/react-query";
import { API_URL } from "@/lib/constants";
import { ApiError, fetchApiJson } from "@/lib/query-client";
import { queryKeys, ListingsFeedKeyParams } from "@/lib/query-keys";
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

function isSameFeedParams(a: ListingsFeedKeyParams, b: ListingsFeedKeyParams): boolean {
  return (
    (a.search || undefined) === (b.search || undefined) &&
    (a.category || undefined) === (b.category || undefined) &&
    (a.condition || undefined) === (b.condition || undefined) &&
    (a.minPrice || undefined) === (b.minPrice || undefined) &&
    (a.maxPrice || undefined) === (b.maxPrice || undefined) &&
    (a.sort || "newest") === (b.sort || "newest") &&
    (a.page ?? 1) === (b.page ?? 1) &&
    (a.limit ?? 12) === (b.limit ?? 12)
  );
}

export function useListingsFeed(
  params: ListingsFeedKeyParams,
  initialFeed?: { params: ListingsFeedKeyParams; data: GetListingsResponse }
) {
  const limit = params.limit ?? 12;
  const page = params.page ?? 1;
  const sort = params.sort || "newest";
  const normalizedParams: ListingsFeedKeyParams = {
    search: params.search,
    category: params.category,
    condition: params.condition,
    minPrice: params.minPrice,
    maxPrice: params.maxPrice,
    sort,
    page,
    limit,
  };
  const matchesInitial = Boolean(
    initialFeed && isSameFeedParams(normalizedParams, initialFeed.params)
  );

  return useQuery({
    queryKey: queryKeys.listings.feed(normalizedParams),
    queryFn: async () => {
      const queryParams = new URLSearchParams();
      queryParams.set("page", String(page));
      queryParams.set("limit", String(limit));
      queryParams.set("sort", sort);

      if (params.search) queryParams.set("search", params.search);
      if (params.category) queryParams.set("category", params.category);
      if (params.condition) queryParams.set("condition", params.condition);
      if (params.minPrice && !isNaN(Number(params.minPrice))) {
        queryParams.set("minPrice", params.minPrice);
      }
      if (params.maxPrice && !isNaN(Number(params.maxPrice))) {
        queryParams.set("maxPrice", params.maxPrice);
      }

      return fetchApiJson<GetListingsResponse>(
        `${API_URL}/api/listings?${queryParams.toString()}`
      );
    },
    initialData: matchesInitial ? initialFeed?.data : undefined,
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

export function useMyListings(limit = 50, enabled = true) {
  return useQuery({
    queryKey: queryKeys.listings.mine(limit),
    queryFn: async () => {
      const data = await fetchApiJson<{ listings?: Listing[] }>(
        `${API_URL}/api/listings/me?limit=${limit}`
      );
      return Array.isArray(data.listings) ? data.listings : [];
    },
    enabled,
  });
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
      const previousMineQueries = queryClient.getQueriesData<Listing[]>({
        queryKey: queryKeys.listings.mineAll(),
      });
      for (const [key, data] of previousMineQueries) {
        const match = data?.find((item) => item.id === listingId);
        if (match) {
          previousMineStatuses.set(key, match.status);
        }
      }

      queryClient.setQueryData<Listing>(
        queryKeys.listings.detail(listingId),
        (old) => (old ? { ...old, status } : old)
      );

      queryClient.setQueriesData<Listing[]>(
        { queryKey: queryKeys.listings.mineAll() },
        (old) =>
          old?.map((item) =>
            item.id === listingId ? { ...item, status } : item
          )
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
        queryClient.setQueryData<Listing[]>(key, (old) =>
          old?.map((item) =>
            item.id === listingId ? { ...item, status: prevStatus } : item
          )
        );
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
      queryClient.setQueriesData<Listing[]>(
        { queryKey: queryKeys.listings.mineAll() },
        (old) => old?.filter((item) => item.id !== listingId)
      );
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
