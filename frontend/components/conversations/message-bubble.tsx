"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Check, CheckCheck, Pencil } from "lucide-react";

export interface MessageBubbleProps {
  content: string;
  createdAt: string;
  editedAt?: string | null;
  isCurrentUser: boolean;
  sequence?: number;
  peerLastReadSequence?: number;
  canEdit?: boolean;
  isEditing?: boolean;
  onEdit?: () => void;
  className?: string;
}

export function MessageBubble({
  content,
  createdAt,
  editedAt,
  isCurrentUser,
  sequence,
  peerLastReadSequence,
  canEdit = false,
  isEditing = false,
  onEdit,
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

  return (
    <div
      className={cn(
        "group flex w-full my-1.5 animate-in fade-in-20 duration-150",
        isCurrentUser ? "justify-end" : "justify-start",
        className
      )}
    >
      <div
        className={cn(
          "flex flex-col max-w-[85%] sm:max-w-[70%]",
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

        <div className="flex items-center gap-1.5 max-w-full">
          {isCurrentUser && canEdit && onEdit && (
            <button
              type="button"
              onClick={onEdit}
              aria-label="Edit message"
              title="Edit message"
              className={cn(
                "p-1.5 rounded-full text-charcoal-400 hover:text-brand-600 hover:bg-brand-50 transition-all cursor-pointer shrink-0",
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
              "px-4 py-2.5 space-y-1 shadow-2xs transition-all min-w-0",
              isCurrentUser
                ? "bg-brand-500 text-white rounded-2xl rounded-br-xs"
                : "bg-white border border-charcoal-200/80 text-charcoal-900 rounded-2xl rounded-bl-xs",
              isEditing && "ring-2 ring-brand-300 ring-offset-1"
            )}
          >
            <p className="text-xs sm:text-sm whitespace-pre-wrap break-words leading-relaxed">
              {content}
            </p>

            <div
              className={cn(
                "flex items-center gap-1 text-[10px] font-medium justify-end",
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
      </div>
    </div>
  );
}

