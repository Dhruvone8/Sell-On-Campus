"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Listing } from "@/lib/types";
import { formatPrice, cn } from "@/lib/utils";
import { useAuth } from "@/lib/auth-context";
import { MessageSquare, Loader2, Edit3, ShieldCheck, MapPin, Tag, Coins, Trash2, Flag, Share2 } from "lucide-react";
import { API_URL, getListingShareUrl } from "@/lib/constants";
import { Modal } from "@/components/ui/modal";
import { ReportListingModal } from "./report-listing-modal";
import { ShareListingModal } from "./share-listing-modal";
import { StatusChanger } from "@/components/my-listings/status-changer";
import toast from "react-hot-toast";
import { ListingStatus } from "@/lib/types";

export interface ListingInfoCardProps {
  listing: Listing;
  onStatusChange?: (newStatus: ListingStatus) => void;
}

const CONDITION_META: Record<string, { label: string; badgeClass: string }> = {
  NEW: { label: "Brand New", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  LIKE_NEW: { label: "Like New", badgeClass: "bg-blue-50 text-blue-700 border-blue-200" },
  GOOD: { label: "Good", badgeClass: "bg-amber-50 text-amber-700 border-amber-200" },
  FAIR: { label: "Fair", badgeClass: "bg-charcoal-100 text-charcoal-700 border-charcoal-200" },
};

export function ListingInfoCard({ listing, onStatusChange }: ListingInfoCardProps) {
  const router = useRouter();
  const { user, isAuthenticated } = useAuth();
  const [isMessaging, setIsMessaging] = React.useState(false);
  const [messageError, setMessageError] = React.useState<string | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const [isReportModalOpen, setIsReportModalOpen] = React.useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = React.useState(false);

  const handleShare = async () => {
    const shareUrl = getListingShareUrl(listing.id);
    const priceText = listing.price ? ` (${formatPrice(listing.price)})` : "";

    // On mobile devices where navigator.share is supported, invoke native share sheet directly
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: listing.title,
          text: `Check out "${listing.title}"${priceText} on SellOnCampus!`,
          url: shareUrl,
        });
        return;
      } catch (err: unknown) {
        if ((err as Error)?.name === "AbortError") {
          return;
        }
      }
    }

    // Fallback to desktop share modal
    setIsShareModalOpen(true);
  };

  const isOwner = Boolean(
    user && (user.id === listing.sellerId || user.id === listing.seller?.id)
  );

  const isSold = listing.status === "SOLD";
  const isReserved = listing.status === "RESERVED";

  const conditionInfo = listing.condition ? CONDITION_META[listing.condition] : null;

  const handleMessageSeller = async () => {
    if (isOwner) {
      return;
    }

    setMessageError(null);

    if (!isAuthenticated) {
      router.push(`/login?redirect=/listings/${listing.id}`);
      return;
    }

    try {
      setIsMessaging(true);
      const apiUrl = API_URL;
      const res = await fetch(`${apiUrl}/api/conversations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({ listingId: listing.id }),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.message || "Failed to start conversation");
      }

      const data = await res.json();
      const conversationId = data.conversation?.id;

      if (conversationId) {
        router.push(`/conversations?conversationId=${conversationId}`);
      } else {
        router.push("/conversations");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Error contacting seller";
      toast.error(msg);
      setMessageError(msg);
      setIsMessaging(false);
    }
  };

  const handleDeleteListing = async () => {
    try {
      setIsDeleting(true);
      setDeleteError(null);
      const apiUrl = API_URL;
      const res = await fetch(`${apiUrl}/api/listings/${listing.id}`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.message || "Failed to delete listing");
      }

      toast.success("Listing deleted successfully");
      router.push("/my-listings");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to delete listing";
      toast.error(msg);
      setDeleteError(msg);
      setIsDeleting(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 rounded-2xl bg-white border border-charcoal-200/70 shadow-xs flex flex-col gap-4">
      {/* Category Tag & Status Pill */}
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold uppercase tracking-wider text-charcoal-500">
          {listing.category?.name || "Marketplace"}
        </span>

        <div className="flex items-center gap-2">
          {isOwner && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200 text-xs font-bold">
              <Tag className="w-3 h-3 stroke-[2.2]" />
              <span>Your Listing</span>
            </span>
          )}

          {isOwner ? (
            <StatusChanger
              listingId={listing.id}
              currentStatus={listing.status}
              onStatusChange={onStatusChange}
            />
          ) : isSold ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-charcoal-100 text-charcoal-600 text-xs font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-charcoal-500" />
              Sold
            </span>
          ) : isReserved ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 text-xs font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
              Reserved
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              Available
            </span>
          )}
        </div>
      </div>

      {/* Listing Title & Share Button (Non-owner gets top share icon) */}
      <div className="flex items-start justify-between gap-3">
        <h1 className="text-xl min-[360px]:text-2xl sm:text-3xl font-bold text-charcoal-900 tracking-tight leading-snug font-jakarta flex-1">
          {listing.title}
        </h1>
        {!isOwner && (
          <button
            type="button"
            onClick={handleShare}
            aria-label="Share listing"
            title="Share listing"
            className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-charcoal-50 hover:bg-charcoal-100 border border-charcoal-200/80 text-charcoal-600 hover:text-brand-600 hover:border-brand-200 transition-colors shadow-2xs shrink-0 cursor-pointer active:scale-95"
          >
            <Share2 className="w-4.5 h-4.5 stroke-[2.2]" />
          </button>
        )}
      </div>

      {/* Price & Condition */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 pt-1">
        <span className="text-2xl min-[360px]:text-3xl sm:text-4xl font-extrabold text-brand-600 tracking-tight leading-none font-jakarta">
          {formatPrice(listing.price)}
        </span>

        {conditionInfo && (
          <span
            className={cn(
              "px-2.5 sm:px-3 py-1 rounded-xl text-xs font-bold border shadow-2xs",
              conditionInfo.badgeClass
            )}
          >
            {conditionInfo.label}
          </span>
        )}
      </div>

      {/* Error message if chat initialization fails */}
      {messageError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
          {messageError}
        </div>
      )}

      {/* Primary Action Row / Owner Controls */}
      <div className="pt-2">
        {isOwner ? (
          <div className="grid grid-cols-3 gap-2.5">
            {/* Edit Icon Button */}
            <Link
              href={`/listings/${listing.id}/edit`}
              title="Edit listing details"
              aria-label="Edit listing"
              className="h-11 rounded-xl bg-white hover:bg-brand-50 text-brand-700 border border-brand-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.98] shadow-2xs hover:shadow-xs"
            >
              <Edit3 className="w-4 h-4 stroke-[2]" />
              <span className="hidden sm:inline">Edit</span>
            </Link>

            {/* Delete Icon Button */}
            <button
              type="button"
              onClick={() => setIsDeleteModalOpen(true)}
              title="Delete this listing"
              aria-label="Delete listing"
              className="h-11 rounded-xl bg-white hover:bg-red-50 text-red-600 border border-red-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.98] shadow-2xs hover:shadow-xs"
            >
              <Trash2 className="w-4 h-4 stroke-[2]" />
              <span className="hidden sm:inline">Delete</span>
            </button>

            {/* Share Icon Button */}
            <button
              type="button"
              onClick={handleShare}
              title="Share listing link"
              aria-label="Share listing"
              className="h-11 rounded-xl bg-white hover:bg-charcoal-50 text-charcoal-700 border border-charcoal-200 font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer active:scale-[0.98] shadow-2xs hover:shadow-xs"
            >
              <Share2 className="w-4 h-4 stroke-[2]" />
              <span className="hidden sm:inline">Share</span>
            </button>
          </div>
        ) : isSold ? (
          <button
            type="button"
            disabled
            className="w-full h-12 rounded-xl bg-charcoal-100 text-charcoal-400 text-sm font-bold flex items-center justify-center gap-2 cursor-not-allowed"
          >
            <span>This item has been sold</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={isMessaging}
            onClick={handleMessageSeller}
            className="w-full h-12 rounded-xl bg-brand-500 hover:bg-brand-600 text-white text-sm sm:text-base font-bold flex items-center justify-center gap-2 shadow-sm shadow-brand-500/25 hover:shadow-md transition-all active:scale-[0.99] cursor-pointer disabled:opacity-75"
          >
            {isMessaging ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Connecting to Chat...</span>
              </>
            ) : (
              <>
                <MessageSquare className="w-5 h-5 stroke-[2.2]" />
                <span>Message Seller</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Safety & Community Trust Row */}
      <div className="pt-4 border-t border-charcoal-100 grid grid-cols-1 gap-2.5 text-xs text-charcoal-500">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>Verified campus email student seller</span>
        </div>
        <div className="flex items-center gap-2">
          <MapPin className="w-4 h-4 text-brand-600 shrink-0" />
          <span>Direct in-person campus pickup and inspection</span>
        </div>
        <div className="flex items-center gap-2">
          <Coins className="w-4 h-4 text-amber-600 shrink-0" />
          <span>Zero buyer fees • Direct student-to-student deal</span>
        </div>
      </div>

      {/* Utility Actions Row: Report */}
      {!isOwner && (
        <div className="pt-2 flex items-center justify-end text-xs text-charcoal-500">
          <button
            type="button"
            onClick={() => setIsReportModalOpen(true)}
            className="inline-flex items-center gap-1.5 text-xs text-charcoal-400 hover:text-rose-600 transition-colors cursor-pointer group py-1 px-2 rounded-lg hover:bg-rose-50/60"
          >
            <Flag className="w-3.5 h-3.5 group-hover:text-rose-600 transition-colors" />
            <span>Report this listing</span>
          </button>
        </div>
      )}

      {/* Share Listing Modal */}
      <ShareListingModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        listing={listing}
      />

      {/* Report Listing Modal */}
      <ReportListingModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        listingId={listing.id}
        sellerId={listing.sellerId || listing.seller?.id}
        listingTitle={listing.title}
      />

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={isDeleteModalOpen}
        onClose={() => !isDeleting && setIsDeleteModalOpen(false)}
        title="Delete Listing"
        maxWidth="sm"
      >
        <div className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 pt-4 space-y-4">
            <p className="text-xs sm:text-sm text-charcoal-600 leading-relaxed">
              Are you sure you want to delete <span className="font-semibold text-charcoal-900 break-words">&ldquo;{listing.title}&rdquo;</span>? This will permanently remove the listing, photos, and any conversations associated with it. This action cannot be undone.
            </p>

            {deleteError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                {deleteError}
              </div>
            )}
          </div>

          <div className="shrink-0 flex items-center justify-end gap-2.5 px-5 sm:px-6 pb-5 sm:pb-6 pt-2">
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => setIsDeleteModalOpen(false)}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-charcoal-700 bg-charcoal-100 hover:bg-charcoal-200 transition-colors disabled:opacity-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={handleDeleteListing}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-red-600 hover:bg-red-700 transition-colors shadow-xs active:scale-[0.98] disabled:opacity-60 cursor-pointer"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Deleting...</span>
                </>
              ) : (
                <>
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </>
              )}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
