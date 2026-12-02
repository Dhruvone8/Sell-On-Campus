"use client";

import * as React from "react";
import Link from "next/link";
import { ListingCard } from "@/components/listings/listing-card";
import { ArrowRight } from "lucide-react";
import { useRelatedListings } from "@/lib/queries/listings.queries";

export interface RelatedListingsProps {
  categoryName?: string;
  currentListingId: string;
}

export function RelatedListings({
  categoryName,
  currentListingId,
}: RelatedListingsProps) {
  const { data: relatedItems = [], isPending: isLoading } = useRelatedListings(
    categoryName,
    currentListingId
  );

  if (isLoading || relatedItems.length === 0) {
    return null;
  }

  return (
    <section className="flex flex-col gap-6 pt-10 border-t border-charcoal-200/80 w-full">
      <div className="flex items-center justify-between pb-2 border-b border-charcoal-200/70">
        <h2 className="text-xl sm:text-2xl font-bold text-charcoal-900 font-jakarta">
          {categoryName ? `More from ${categoryName}` : "More on Campus"}
        </h2>

        <Link
          href={
            categoryName
              ? `/listings?search=${encodeURIComponent(categoryName.split(" ")[0])}`
              : "/listings"
          }
          className="text-xs sm:text-sm font-bold text-brand-600 hover:text-brand-700 inline-flex items-center gap-1 transition-colors"
        >
          <span>View all</span>
          <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {relatedItems.map((item) => (
          <ListingCard key={item.id} listing={item} aspectRatio="4/3" />
        ))}
      </div>
    </section>
  );
}
