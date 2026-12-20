/* eslint-disable @next/next/no-img-element */
"use client";

import * as React from "react";
import { formatPrice, formatRelativeTime, getInitials, cn } from "@/lib/utils";
import { transformCloudinaryImage } from "@/lib/constants";
import { Tag } from "lucide-react";

export type ConversationItemData = {
  id: string;
  buyerId?: string;
  sellerId?: string;
  isBuyer?: boolean;
  listing: {
    id: string;
    title: string;
    price: string | number;
    status: string;
    sellerId?: string;
    updatedAt?: string;
  };
  otherUser: {
    id: string;
    name: string;
    profileImageUrl: string | null;
  };
  lastMessage: {
    id: string;
    content: string;
    imageUrl?: string | null;
    senderId: string;
    sequence: number;
    editedAt?: string | null;
    version?: number;
    createdAt: string;
  } | null;
  unreadCount: number;
};

export interface ConversationItemProps {
  conversation: ConversationItemData;
  isSelected: boolean;
  isTyping?: boolean;
  onSelect: () => void;
  className?: string;
}

export function ConversationItem({
  conversation,
  isSelected,
  isTyping = false,
  onSelect,
  className,
}: ConversationItemProps) {
  const { otherUser, listing, lastMessage, unreadCount } = conversation;
  const initials = getInitials(otherUser.name || "Student");

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "w-full text-left p-3.5 rounded-xl transition-[border-color,background-color] duration-150 cursor-pointer flex items-start gap-3 relative border select-none group",
        isSelected
          ? "bg-brand-50/60 border-brand-300 shadow-2xs"
          : "bg-white border-charcoal-200/80 hover:bg-charcoal-50/70 hover:border-charcoal-300",
        unreadCount > 0 && !isSelected && "border-l-2 border-l-brand-500",
        className
      )}
    >
      {/* Avatar Box */}
      <div className="relative shrink-0 mt-0.5">
        {otherUser.profileImageUrl ? (
          <img
            src={transformCloudinaryImage(otherUser.profileImageUrl, { width: 120, height: 120, crop: "fill", gravity: "face" })}
            alt={otherUser.name}
            className="w-10 h-10 rounded-lg object-cover ring-1 ring-charcoal-200"
          />
        ) : (
          <div className="w-10 h-10 rounded-lg bg-charcoal-100 border border-charcoal-200 flex items-center justify-center text-charcoal-700 font-bold text-xs font-jakarta">
            {initials}
          </div>
        )}
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-brand-500 ring-2 ring-white" />
        )}
      </div>

      {/* Conversation Info */}
      <div className="flex-1 min-w-0 space-y-1">
        {/* Top: Name & Time */}
        <div className="flex items-center justify-between gap-1.5">
          <h4
            className={cn(
              "text-xs font-bold text-charcoal-900 truncate font-jakarta group-hover:text-brand-600 transition-colors",
              unreadCount > 0 && "font-black text-charcoal-950"
            )}
          >
            {otherUser.name}
          </h4>
          {lastMessage?.createdAt && (
            <span className="text-[10px] text-charcoal-400 font-medium shrink-0">
              {formatRelativeTime(lastMessage.createdAt)}
            </span>
          )}
        </div>

        {/* Middle: Item context badge & price */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-charcoal-600">
          <span className="inline-flex items-center gap-1 font-semibold text-brand-700 bg-brand-50/80 border border-brand-200/60 px-1.5 py-0.5 rounded-md truncate max-w-[160px] min-w-0 shrink">
            <Tag className="w-2.5 h-2.5 shrink-0" />
            <span className="truncate">{listing.title}</span>
          </span>
          <span className="font-extrabold text-charcoal-800 shrink-0 font-jakarta">
            {formatPrice(listing.price)}
          </span>
          {(listing.status === "RESERVED" || listing.status === "SOLD") && (
            <span
              className={cn(
                "text-[10px] font-semibold px-1.5 py-0.5 rounded-full border shrink-0",
                listing.status === "RESERVED"
                  ? "bg-amber-50 text-amber-700 border-amber-200/80"
                  : "bg-charcoal-100 text-charcoal-600 border-charcoal-200"
              )}
            >
              {listing.status === "RESERVED" ? "Reserved" : "Sold"}
            </span>
          )}
        </div>

        {/* Bottom: Message snippet & unread pill */}
        <div className="flex items-center justify-between gap-2 pt-0.5">
          <p
            className={cn(
              "text-xs truncate",
              isTyping
                ? "font-semibold text-brand-600 italic"
                : unreadCount > 0
                  ? "font-semibold text-charcoal-900"
                  : "text-charcoal-500 font-normal"
            )}
          >
            {isTyping
              ? "Typing..."
              : lastMessage
                ? lastMessage.imageUrl && !lastMessage.content
                  ? "📷 Photo"
                  : lastMessage.imageUrl
                    ? `📷 ${lastMessage.content}`
                    : lastMessage.content
                : "Start the conversation..."}
          </p>

          {unreadCount > 0 && (
            <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full text-[10px] font-bold bg-brand-500 text-white shrink-0 shadow-2xs">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
