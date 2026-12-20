/* eslint-disable @next/next/no-img-element */
"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { transformCloudinaryImage } from "@/lib/constants";
import { Check, CheckCheck, Pencil, Reply, Camera } from "lucide-react";
import type { ReplyToData } from "./message-panel";

export interface MessageBubbleProps {
  messageId?: string;
  content: string;
  imageUrl?: string | null;
  createdAt: string;
  editedAt?: string | null;
  isCurrentUser: boolean;
  sequence?: number;
  peerLastReadSequence?: number;
  canEdit?: boolean;
  isEditing?: boolean;
  onEdit?: () => void;
  replyTo?: ReplyToData | null;
  replyAuthorName?: string;
  onReply?: () => void;
  onScrollToMessage?: (messageId: string) => void;
  onPreviewImage?: (url: string) => void;
  isHighlighted?: boolean;
  className?: string;
}

export function MessageBubble({
  messageId,
  content,
  imageUrl = null,
  createdAt,
  editedAt,
  isCurrentUser,
  sequence,
  peerLastReadSequence,
  canEdit = false,
  isEditing = false,
  onEdit,
  replyTo = null,
  replyAuthorName,
  onReply,
  onScrollToMessage,
  onPreviewImage,
  isHighlighted = false,
  className,
}: MessageBubbleProps) {
  const formattedTime = React.useMemo(() => {
    try {
      const date = new Date(createdAt);
      return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    } catch {
      return "";
    }
  }, [createdAt]);

  const formattedEditedTime = React.useMemo(() => {
    if (!editedAt) return "";
    try {
      const date = new Date(editedAt);
      return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    } catch {
      return "";
    }
  }, [editedAt]);

  // Determine read status for outgoing messages
  const isReadByPeer =
    isCurrentUser &&
    sequence !== undefined &&
    peerLastReadSequence !== undefined &&
    sequence <= peerLastReadSequence;

  const replyButton = onReply ? (
    <button
      type="button"
      onClick={onReply}
      aria-label="Reply to message"
      title="Reply"
      className="p-1 sm:p-1.5 rounded-full text-charcoal-400 hover:text-brand-600 hover:bg-brand-50 transition-all cursor-pointer shrink-0 touch-manipulation opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
    >
      <Reply className="w-3.5 h-3.5" />
    </button>
  ) : null;

  const hasMediaOrReply = Boolean(replyTo || imageUrl);

  return (
    <div
      id={messageId ? `msg-${messageId}` : undefined}
      className={cn(
        "group flex w-full my-0.5 py-1 px-2 -mx-2 rounded-xl transition-colors duration-500 animate-in fade-in-20",
        isCurrentUser ? "justify-end" : "justify-start",
        isHighlighted && "bg-brand-200/65",
        className
      )}
    >
      <div
        className={cn(
          "flex flex-col min-w-0 max-w-[85%] sm:max-w-[70%]",
          isCurrentUser ? "items-end" : "items-start"
        )}
      >
        {editedAt && (
          <span
            title={formattedEditedTime ? `Edited at ${formattedEditedTime}` : "Edited"}
            className="text-[10px] font-medium text-charcoal-400 px-1 mb-0.5 select-none"
          >
            Edited
          </span>
        )}

        <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 max-w-full">
          {isCurrentUser && replyButton}

          {isCurrentUser && canEdit && onEdit && (
            <button
              type="button"
              onClick={onEdit}
              aria-label="Edit message"
              title="Edit message"
              className={cn(
                "p-1 sm:p-1.5 rounded-full text-charcoal-400 hover:text-brand-600 hover:bg-brand-50 transition-all cursor-pointer shrink-0 touch-manipulation",
                isEditing
                  ? "opacity-100 text-brand-600 bg-brand-50"
                  : "opacity-75 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
              )}
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}

          <div
            className={cn(
              "shadow-2xs transition-all min-w-0",
              hasMediaOrReply ? "p-1 rounded-xl" : "px-3.5 py-2 space-y-0.5 rounded-2xl",
              isCurrentUser
                ? "bg-brand-500 text-white rounded-br-xs"
                : "bg-white border border-charcoal-200/80 text-charcoal-900 rounded-bl-xs",
              isEditing && "ring-2 ring-brand-300 ring-offset-1",
              isHighlighted && "ring-2 ring-brand-600/50 ring-offset-2"
            )}
          >
            {replyTo && (
              <button
                type="button"
                onClick={() => onScrollToMessage?.(replyTo.id)}
                className={cn(
                  "w-full flex items-stretch overflow-hidden rounded-lg text-left transition-colors cursor-pointer min-w-0",
                  isCurrentUser
                    ? "bg-brand-700/65 hover:bg-brand-700/80 text-white"
                    : "bg-brand-50 hover:bg-brand-100/70 text-charcoal-800"
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "w-1 shrink-0",
                    isCurrentUser ? "bg-brand-200" : "bg-brand-500"
                  )}
                />
                <span className="px-2.5 py-1.5 min-w-0 flex-1">
                  <span
                    className={cn(
                      "block text-[11px] font-semibold leading-tight truncate",
                      isCurrentUser ? "text-brand-100" : "text-brand-600"
                    )}
                  >
                    {replyAuthorName || "Message"}
                  </span>
                  <span
                    className={cn(
                      "flex items-center gap-1 text-xs leading-snug truncate mt-0.5",
                      isCurrentUser ? "text-white/80" : "text-charcoal-600"
                    )}
                  >
                    {replyTo.imageUrl && <Camera className="w-3 h-3 shrink-0 opacity-85" />}
                    <span className="truncate">{replyTo.content || "Photo"}</span>
                  </span>
                </span>
                {replyTo.imageUrl && (
                  <img
                    src={transformCloudinaryImage(replyTo.imageUrl, { width: 96, height: 96, crop: "fill" })}
                    alt=""
                    className="w-10 h-10 object-cover shrink-0 self-center mr-1 rounded"
                  />
                )}
              </button>
            )}

            {imageUrl && (
              <button
                type="button"
                onClick={() => onPreviewImage?.(imageUrl)}
                aria-label="View attached image"
                className={cn(
                  "block w-full overflow-hidden rounded-lg cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-300",
                  replyTo && "mt-1"
                )}
              >
                <img
                  src={transformCloudinaryImage(imageUrl, { width: 640 })}
                  alt={content || "Chat photo"}
                  loading="lazy"
                  className="w-full max-w-[240px] sm:max-w-[280px] max-h-64 object-cover rounded-lg bg-charcoal-100"
                />
              </button>
            )}

            <div
              className={cn(
                "flex flex-wrap items-end gap-x-2 gap-y-0.5 min-w-0",
                hasMediaOrReply && (content ? "px-2 pt-1.5 pb-1" : "px-2 pt-1 pb-0.5")
              )}
            >
              {content && (
                <p className="min-w-0 max-w-full text-xs sm:text-sm whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-snug">
                  {content}
                </p>
              )}

              <div
                className={cn(
                  "ml-auto flex items-center gap-1 text-[10px] font-medium shrink-0",
                  isCurrentUser ? "text-brand-100" : "text-charcoal-400"
                )}
              >
                <span>{formattedTime}</span>
                {isCurrentUser && sequence !== undefined && (
                  isReadByPeer ? (
                    <CheckCheck className="w-3.5 h-3.5 text-white/90" />
                  ) : (
                    <Check className="w-3.5 h-3.5 text-brand-200/80" />
                  )
                )}
              </div>
            </div>
          </div>

          {!isCurrentUser && replyButton}
        </div>
      </div>
    </div>
  );
}

