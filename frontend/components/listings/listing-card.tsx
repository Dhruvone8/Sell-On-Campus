/* eslint-disable @next/next/no-img-element */
"use client";

import * as React from "react";
import Link from "next/link";
import { Listing } from "@/lib/types";
import { formatPrice, formatRelativeTime, getInitials, cn } from "@/lib/utils";
import { Tag, UserCheck } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { ListingStampOverlay } from "./listing-stamp-overlay";
import { transformCloudinaryImage } from "@/lib/constants";

export interface ListingCardProps {
  listing: Listing;
  aspectRatio?: "4/3" | "square";
  layout?: "grid" | "list";
  className?: string;
}

const CONDITION_LABELS: Record<string, { label: string; badgeClass: string }> = {
  NEW: { label: "Brand New", badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200/80" },
  LIKE_NEW: { label: "Like New", badgeClass: "bg-blue-50 text-blue-800 border-blue-200/80" },
  GOOD: { label: "Good", badgeClass: "bg-amber-50 text-amber-800 border-amber-200/80" },
  FAIR: { label: "Fair", badgeClass: "bg-charcoal-100 text-charcoal-800 border-charcoal-200/80" },
};

export function ListingCard({
  listing,
  aspectRatio = "4/3",
  layout = "grid",
  className,
}: ListingCardProps) {
  const { user } = useAuth();
  const isOwner = Boolean(user && (user.id === listing.sellerId || user.id === listing.seller?.id));

  const [imageError, setImageError] = React.useState(false);
  const primaryImage = listing.images?.[0]?.imageUrl;
  const conditionMeta = listing.condition ? CONDITION_LABELS[listing.condition] : null;

  const sellerName = listing.seller?.name || listing.seller?.fullName || "Campus Student";
  const sellerInitials = getInitials(sellerName);
  const sellerImage = listing.seller?.profileImageUrl || listing.seller?.avatarUrl;

  return (
    <Link
      href={`/listings/${listing.id}`}
      className={cn(
        "group bg-white rounded-2xl overflow-hidden border border-charcoal-200/80 shadow-xs hover:border-charcoal-300 hover:shadow-sm transition-[border-color,box-shadow] duration-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20",
        layout === "list" ? "flex flex-col sm:flex-row" : "flex flex-col",
        className
      )}
    >
      {/* Media Box */}
      <div
        className={cn(
          "relative bg-charcoal-100 overflow-hidden shrink-0",
          layout === "list"
            ? "w-full sm:w-56 h-48 sm:h-auto"
            : aspectRatio === "4/3"
            ? "w-full aspect-[4/3]"
            : "w-full aspect-square"
        )}
      >
        {primaryImage && !imageError ? (
          <img
            src={transformCloudinaryImage(primaryImage, { width: 600 })}
            alt={listing.title}
            onError={() => setImageError(true)}
            className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300 ease-out"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center bg-charcoal-100/90 text-charcoal-400 p-4 text-center">
            <Tag className="w-7 h-7 mb-1.5 stroke-[1.5] text-charcoal-400" />
            <span className="text-xs font-medium text-charcoal-500">
              {listing.category?.name || "Campus Item"}
            </span>
          </div>
        )}

        {/* Condition Capsule (Top Right) */}
        {conditionMeta && (
          <div className="absolute top-2.5 right-2.5 z-10">
            <span
              className={cn(
                "inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold border shadow-2xs tracking-tight bg-white",
                conditionMeta.badgeClass
              )}
            >
              {conditionMeta.label}
            </span>
          </div>
        )}

        {/* Compact Price Capsule (Bottom Left) */}
        <div className="absolute bottom-2.5 left-2.5 z-10">
          <span className="inline-flex items-baseline px-2.5 py-1 rounded-lg bg-charcoal-900 text-white font-bold text-xs sm:text-sm tracking-tight tabular-nums shadow-xs">
            {formatPrice(listing.price)}
          </span>
        </div>

        {/* Dynamic SOLD / RESERVED Stamp Overlay (Static on public cards) */}
        {listing.status && listing.status !== "ACTIVE" && (
          <ListingStampOverlay status={listing.status} size="sm" animate={false} />
        )}
      </div>

      {/* Card Details */}
      <div className="p-4 sm:p-5 flex flex-col flex-1 justify-between gap-3">
        <div className="space-y-1.5">
          {/* Category, Timestamp & Own Listing tag */}
          <div className="flex items-center justify-between text-xs text-charcoal-500 gap-1.5">
            <div className="flex items-center gap-1.5 min-w-0 truncate">
              <span className="font-semibold text-brand-700 text-xs truncate">
                {listing.category?.name || "Marketplace"}
              </span>
              <span className="text-charcoal-300">•</span>
              <span className="text-charcoal-500 text-xs shrink-0">
                {formatRelativeTime(listing.createdAt)}
              </span>
            </div>

            {isOwner && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-brand-50 text-brand-700 border border-brand-200/80 shrink-0">
                <UserCheck className="w-3 h-3 stroke-[1.5]" />
                <span>Your Listing</span>
              </span>
            )}
          </div>

          {/* Title */}
          <h3 className="font-bold text-charcoal-900 group-hover:text-brand-600 transition-colors line-clamp-1 text-base leading-snug">
            {listing.title}
          </h3>

          {/* Description */}
          {listing.description && (
            <p className={cn(
              "text-xs text-charcoal-500 leading-relaxed",
              layout === "list" ? "line-clamp-2" : "line-clamp-2"
            )}>
              {listing.description}
            </p>
          )}
        </div>

        {/* Footer with Seller & Verified Campus */}
        <div className="pt-3 flex items-center justify-between border-t border-charcoal-100">
          <div className="flex items-center gap-2 min-w-0">
            {sellerImage ? (
              <img
                src={transformCloudinaryImage(sellerImage, { width: 64, height: 64, crop: "fill", gravity: "face" })}
                alt={sellerName}
                className="w-6 h-6 rounded-full object-cover shrink-0 ring-1 ring-charcoal-200"
              />
            ) : (
              <div className="w-6 h-6 rounded-full bg-charcoal-100 text-charcoal-700 font-bold text-[10px] flex items-center justify-center shrink-0">
                {sellerInitials}
              </div>
            )}
            <span className="text-xs font-medium text-charcoal-700 truncate max-w-[140px]">
              {isOwner ? "You (Seller)" : sellerName}
            </span>
          </div>

          <span className="text-[11px] font-medium text-charcoal-400">
            {isOwner ? "Owner" : "Verified"}
          </span>
        </div>
      </div>
    </Link>
  );
}

export function ListingCardSkeleton({
  aspectRatio = "4/3",
  layout = "grid",
}: {
  aspectRatio?: "4/3" | "square";
  layout?: "grid" | "list";
}) {
  return (
    <div
      className={cn(
        "bg-white rounded-2xl overflow-hidden border border-charcoal-200/70 shadow-xs animate-pulse",
        layout === "list" ? "flex flex-col sm:flex-row" : "flex flex-col"
      )}
    >
      <div
        className={cn(
          "bg-charcoal-200/70 relative shrink-0",
          layout === "list"
            ? "w-full sm:w-56 h-48 sm:h-auto"
            : aspectRatio === "4/3"
            ? "w-full aspect-[4/3]"
            : "w-full aspect-square"
        )}
      >
        <div className="absolute bottom-2 left-2 h-4 w-12 bg-charcoal-300/80 rounded-md" />
      </div>
      <div className="p-4 sm:p-5 flex flex-col flex-1 justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex justify-between items-center">
            <div className="h-3 w-16 bg-charcoal-200 rounded" />
            <div className="h-3 w-12 bg-charcoal-200 rounded" />
          </div>
          <div className="h-4 w-3/4 bg-charcoal-200 rounded" />
          <div className="h-3 w-full bg-charcoal-100 rounded" />
        </div>
        <div className="pt-3 flex items-center justify-between border-t border-charcoal-100">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-full bg-charcoal-200" />
            <div className="h-3 w-20 bg-charcoal-200 rounded" />
          </div>
          <div className="h-3 w-10 bg-charcoal-100 rounded" />
        </div>
      </div>
    </div>
  );
}
