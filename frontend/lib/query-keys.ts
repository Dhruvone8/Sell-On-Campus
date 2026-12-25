export interface ListingsFeedKeyParams {
  search?: string;
  category?: string;
  condition?: string;
  minPrice?: string;
  maxPrice?: string;
  sort?: string;
  page?: number;
  limit?: number;
}

export function buildListingsQuery(params: ListingsFeedKeyParams): string {
  const query = new URLSearchParams({
    page: String(params.page ?? 1),
    limit: String(params.limit ?? 12),
    sort: params.sort || "newest",
  });
  if (params.search) query.set("search", params.search);
  if (params.category) query.set("category", params.category);
  if (params.condition) query.set("condition", params.condition);
  for (const key of ["minPrice", "maxPrice"] as const) {
    const value = params[key];
    if (value && !Number.isNaN(Number(value))) query.set(key, value);
  }
  return query.toString();
}

export const queryKeys = {
  listings: {
    all: ["listings"] as const,
    recentAll: () => ["listings", "recent"] as const,
    recent: (limit = 8) => ["listings", "recent", limit] as const,
    feeds: () => ["listings", "feed"] as const,
    feed: (query: string) => ["listings", "feed", query] as const,
    details: () => ["listings", "detail"] as const,
    detail: (id: string) => ["listings", "detail", id] as const,
    relatedAll: () => ["listings", "related"] as const,
    related: (categoryName?: string, currentId?: string) =>
      ["listings", "related", categoryName ?? "", currentId ?? ""] as const,
    mine: (page: number, status: string, search: string) =>
      ["listings", "mine", page, status, search] as const,
    mineAll: () => ["listings", "mine"] as const,
    categories: () => ["listings", "categories"] as const,
  },
  users: {
    all: ["users"] as const,
    me: () => ["users", "me"] as const,
  },
};
