/* eslint-disable @next/next/no-img-element */
"use client";

import Link from "next/link";
import { useState } from "react";
import { ImageOff } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import type { Listing } from "@/lib/types";
import { formatPrice, formatRelativeTime } from "@/lib/utils";
import { ListingStampOverlay } from "@/components/listings/listing-stamp-overlay";
import { transformCloudinaryImage } from "@/lib/constants";
import { CONDITION_OPTIONS } from "./filters";

type Layout = "grid" | "list";

function frame(layout: Layout) {
  return layout === "list" ? "flex items-center gap-4 sm:gap-7" : "space-y-3";
}

function media(layout: Layout) {
  return "relative aspect-[4/3] overflow-hidden rounded-xl bg-charcoal-100 " +
    (layout === "list" ? "w-2/5 max-w-64 shrink-0" : "w-full");
}

export function ExchangeSkeleton({ layout }: { layout: Layout }) {
  return (
    <div className={frame(layout)} aria-hidden>
      <div className={media(layout)} />
      <div className="flex-1 space-y-2 motion-safe:animate-pulse">
        <div className="h-4 w-2/3 rounded bg-charcoal-200" />
        <div className="h-5 w-5/6 rounded bg-charcoal-200" />
        <div className="h-6 w-1/3 rounded bg-charcoal-200" />
      </div>
    </div>
  );
}

export function ExchangeCard({ listing, layout }: { listing: Listing; layout: Layout }) {
  const { user } = useAuth();
  const owner = user && (user.id === listing.sellerId || user.id === listing.seller?.id);
  const seller = listing.seller?.name || listing.seller?.fullName;
  const image = listing.images?.[0]?.imageUrl;
  const [failed, setFailed] = useState<string>();
  const condition = listing.condition && CONDITION_OPTIONS.find(option => option.value === listing.condition);

  return (
    <Link href={`/listings/${listing.id}`} className={`group min-w-0 rounded-xl ${frame(layout)}`}>
      <div className={media(layout)}>
        {image && failed !== image ? (
          <img src={transformCloudinaryImage(image, { width: 600 })} alt="" loading="lazy" onError={() => setFailed(image)}
            className="absolute inset-0 size-full object-contain motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-[1.025]" />
        ) : <div className="grid h-full place-items-center text-charcoal-500"><ImageOff aria-label="Photo unavailable" /></div>}
        {listing.status && listing.status !== "ACTIVE" && <ListingStampOverlay status={listing.status} size="sm" animate={false} />}
      </div>
      <div className="min-w-0 space-y-1.5 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold text-charcoal-600 sm:text-xs">
          {condition && <span className="rounded bg-charcoal-200/70 px-1.5 py-0.5 text-charcoal-700">{condition.label}</span>}
          {listing.category?.name}
        </div>
        <h3 className="line-clamp-2 text-sm font-bold tracking-tight transition-colors group-hover:text-brand-700 sm:text-base">{listing.title}</h3>
        {layout === "list" && <p className="hidden text-sm text-charcoal-600 sm:line-clamp-2">{listing.description}</p>}
        <p className="text-lg font-extrabold tracking-tight sm:text-xl">{formatPrice(listing.price)}</p>
        <div className="flex flex-wrap items-baseline gap-x-2 text-[11px] text-charcoal-600 sm:text-xs">
          {(owner || seller) && <span className="max-w-full truncate font-semibold">{owner ? "Your listing" : seller}</span>}
          <span>{formatRelativeTime(listing.createdAt)}</span>
        </div>
      </div>
    </Link>
  );
}
