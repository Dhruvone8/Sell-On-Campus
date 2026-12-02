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

export const queryKeys = {
  listings: {
    all: ["listings"] as const,
    recentAll: () => ["listings", "recent"] as const,
    recent: (limit = 8) => ["listings", "recent", limit] as const,
    feeds: () => ["listings", "feed"] as const,
    feed: (params: ListingsFeedKeyParams) => ["listings", "feed", params] as const,
    details: () => ["listings", "detail"] as const,
    detail: (id: string) => ["listings", "detail", id] as const,
    relatedAll: () => ["listings", "related"] as const,
    related: (categoryName?: string, currentId?: string) =>
      ["listings", "related", categoryName ?? "", currentId ?? ""] as const,
    mine: (limit = 50) => ["listings", "mine", limit] as const,
    mineAll: () => ["listings", "mine"] as const,
    categories: () => ["listings", "categories"] as const,
  },
  users: {
    all: ["users"] as const,
    me: () => ["users", "me"] as const,
  },
};
