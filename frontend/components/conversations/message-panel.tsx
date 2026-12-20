/* eslint-disable @next/next/no-img-element */
"use client";

import * as React from "react";
import { ConversationItemData } from "./conversation-item";
import { ListingContextHeader } from "./listing-context-header";
import { MessageBubble } from "./message-bubble";
import { MessageInput } from "./message-input";
import { PushNudgeBanner } from "./push-nudge-banner";
import { MessageSquare, Loader2, AlertCircle, Bookmark, CheckCircle2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { transformCloudinaryImage } from "@/lib/constants";
import toast from "react-hot-toast";

export type ReplyToData = {
  id: string;
  content: string;
  imageUrl?: string | null;
  senderId: string;
  sequence: number;
  editedAt?: string | null;
  version?: number;
};

export type MessageData = {
  id: string;
  content: string;
  imageUrl?: string | null;
  conversationId: string;
  senderId: string;
  sequence: number;
  editedAt?: string | null;
  version?: number;
  replyToId?: string | null;
  replyTo?: ReplyToData | null;
  createdAt: string;
};

const EDIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

/** Format a date into a WhatsApp-style day label: Today, Yesterday, or "3 Oct 2026" */
function formatDateLabel(date: Date): string {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffMs = today.getTime() - target.getTime();
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";

  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Get a YYYY-MM-DD string for grouping */
function toDateKey(dateStr: string): string {
  const d = new Date(dateStr);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export interface MessagePanelProps {
  conversation: ConversationItemData | null;
  messages: MessageData[];
  currentUserId: string | null;
  isLoadingMessages: boolean;
  isSending: boolean;
  onSendMessage: (
    content: string,
    replyToId?: string,
    imageFile?: File | null
  ) => Promise<boolean | void>;
  onEditMessage?: (messageId: string, content: string) => Promise<boolean>;
  editingMessage?: MessageData | null;
  onStartEdit?: (message: MessageData) => void;
  onCancelEdit?: () => void;
  replyingToMessage?: MessageData | null;
  onStartReply?: (message: MessageData) => void;
  onCancelReply?: () => void;
  onListingStatusChange?: (listingId: string, newStatus: string, updatedAt?: string) => void;
  onLoadMessageHistory?: (targetMessageId: string) => Promise<boolean>;
  onBack?: () => void;
  error?: string | null;
  submissionError?: string | null;
  onDismissSubmissionError?: () => void;
  isConnected?: boolean;
  isPeerTyping?: boolean;
  onTypingChange?: (conversationId: string, isTyping: boolean) => void;
  peerLastReadSequence?: number;
  initialUserLastReadSequence?: number;
  className?: string;
}

export function MessagePanel({
  conversation,
  messages,
  currentUserId,
  isLoadingMessages,
  isSending,
  onSendMessage,
  onEditMessage,
  editingMessage = null,
  onStartEdit,
  onCancelEdit,
  replyingToMessage = null,
  onStartReply,
  onCancelReply,
  onListingStatusChange,
  onLoadMessageHistory,
  onBack,
  error,
  submissionError = null,
  onDismissSubmissionError,
  isConnected,
  isPeerTyping = false,
  onTypingChange,
  peerLastReadSequence,
  initialUserLastReadSequence,
  className,
}: MessagePanelProps) {
  const messagesEndRef = React.useRef<HTMLDivElement>(null);
  const prevScrollMetaRef = React.useRef<{ conversationId: string | null; count: number; lastId: string | null }>({
    conversationId: null,
    count: 0,
    lastId: null,
  });
  const [composeDrafts, setComposeDrafts] = React.useState<Record<string, string>>({});
  const [composeImages, setComposeImages] = React.useState<Record<string, File | null>>({});
  const [now, setNow] = React.useState(() => Date.now());
  const [highlightedMessageId, setHighlightedMessageId] = React.useState<string | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = React.useState<string | null>(null);
  const highlightTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const jumpRequestIdRef = React.useRef(0);
  const previewTriggerRef = React.useRef<HTMLElement | null>(null);
  const previewDialogRef = React.useRef<HTMLDivElement>(null);
  const previewCloseButtonRef = React.useRef<HTMLButtonElement>(null);

  const openImagePreview = React.useCallback((url: string) => {
    previewTriggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setPreviewImageUrl(url);
  }, []);

  const closeImagePreview = React.useCallback(() => {
    setPreviewImageUrl(null);
    const trigger = previewTriggerRef.current;
    previewTriggerRef.current = null;
    requestAnimationFrame(() => {
      if (trigger?.isConnected) {
        trigger.focus();
      }
    });
  }, []);

  React.useEffect(() => {
    if (!previewImageUrl) return;

    const focusFrame = requestAnimationFrame(() => {
      previewCloseButtonRef.current?.focus();
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeImagePreview();
        return;
      }

      if (e.key === "Tab") {
        const dialog = previewDialogRef.current;
        if (!dialog) return;
        const focusables = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusables.length === 0) {
          e.preventDefault();
          dialog.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (!dialog.contains(active)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && active === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      cancelAnimationFrame(focusFrame);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [previewImageUrl, closeImagePreview]);

  React.useEffect(() => {
    jumpRequestIdRef.current += 1;
    return () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    };
  }, [conversation?.id]);

  const scrollAndHighlight = React.useCallback((messageId: string) => {
    const el = document.getElementById(`msg-${messageId}`);
    if (!el) return false;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightedMessageId(messageId);
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => setHighlightedMessageId(null), 2200);
    return true;
  }, []);

  const handleScrollToMessage = React.useCallback(
    async (messageId: string) => {
      if (scrollAndHighlight(messageId)) return;

      if (!onLoadMessageHistory) {
        toast.error("Original message is unavailable");
        return;
      }

      const requestId = ++jumpRequestIdRef.current;
      try {
        const found = await onLoadMessageHistory(messageId);
        if (jumpRequestIdRef.current !== requestId) return;
        if (!found) {
          toast.error("Original message is no longer available");
          return;
        }
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (jumpRequestIdRef.current !== requestId) return;
            if (!scrollAndHighlight(messageId)) {
              toast.error("Original message is unavailable");
            }
          });
        });
      } catch {
        if (jumpRequestIdRef.current === requestId) {
          toast.error("Couldn't load older messages");
        }
      }
    },
    [onLoadMessageHistory, scrollAndHighlight]
  );

  // Periodically refresh current time so the 15-minute edit action hides when expired
  React.useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(interval);
  }, []);

  // Auto-scroll on initial load or when a new message is appended (avoid yanking scroll on edits)
  React.useEffect(() => {
    if (isLoadingMessages) return;

    const convId = conversation?.id ?? null;
    const lastId = messages.length > 0 ? messages[messages.length - 1].id : null;
    const prev = prevScrollMetaRef.current;

    const switchedConversation = prev.conversationId !== convId;
    const newMessageAppended = lastId !== null && lastId !== prev.lastId;

    if (switchedConversation || newMessageAppended) {
      messagesEndRef.current?.scrollIntoView({ behavior: switchedConversation ? "auto" : "smooth" });
    }

    prevScrollMetaRef.current = {
      conversationId: convId,
      count: messages.length,
      lastId,
    };
  }, [conversation?.id, messages, isLoadingMessages]);

  // Find the index of the first unread incoming message for the divider
  const unreadDividerIndex = React.useMemo(() => {
    if (initialUserLastReadSequence === undefined || initialUserLastReadSequence === null) return -1;
    for (let i = 0; i < messages.length; i++) {
      const msg = messages[i];
      const isIncoming = currentUserId
        ? msg.senderId !== currentUserId
        : msg.senderId === conversation?.otherUser.id;
      if (isIncoming && msg.sequence > initialUserLastReadSequence) {
        return i;
      }
    }
    return -1;
  }, [messages, initialUserLastReadSequence, currentUserId, conversation?.otherUser.id]);

  // Determine if the current user is the prospective buyer
  const isBuyer = React.useMemo(() => {
    if (!conversation) return false;
    if (conversation.isBuyer !== undefined) {
      return conversation.isBuyer;
    }
    if (currentUserId && conversation.buyerId) {
      return currentUserId === conversation.buyerId;
    }
    if (currentUserId && conversation.sellerId) {
      return currentUserId !== conversation.sellerId;
    }
    if (currentUserId && conversation.listing?.sellerId) {
      return currentUserId !== conversation.listing.sellerId;
    }
    return false;
  }, [conversation, currentUserId]);

  const isSeller = React.useMemo(() => {
    if (!conversation) return false;
    if (conversation.isBuyer !== undefined) return !conversation.isBuyer;
    if (currentUserId && conversation.sellerId) {
      return currentUserId === conversation.sellerId;
    }
    if (currentUserId && conversation.listing?.sellerId) {
      return currentUserId === conversation.listing.sellerId;
    }
    if (currentUserId && conversation.buyerId) {
      return currentUserId !== conversation.buyerId;
    }
    return false;
  }, [conversation, currentUserId]);

  if (!conversation) {
    return (
      <div
        className={cn(
          "flex-1 flex flex-col items-center justify-center p-8 bg-canvas text-center space-y-4",
          className
        )}
      >
        <div className="w-16 h-16 rounded-2xl bg-white border border-charcoal-200/80 flex items-center justify-center text-charcoal-400 shadow-xs">
          <MessageSquare className="w-8 h-8 opacity-60 text-brand-500" />
        </div>
        <div className="space-y-1 max-w-sm">
          <h3 className="text-base font-bold text-charcoal-900 font-jakarta">
            No Conversation Selected
          </h3>
          <p className="text-xs text-charcoal-500 leading-relaxed">
            Select a conversation from the left inbox sidebar to review messages or discuss price and meetup details.
          </p>
        </div>
      </div>
    );
  }

  const getAuthorLabel = (senderId: string) => {
    const isSelf = currentUserId
      ? senderId === currentUserId
      : senderId !== conversation.otherUser.id;
    return isSelf ? "You" : conversation.otherUser.name;
  };

  return (
    <div
      className={cn(
        "flex-1 flex flex-col h-full min-h-0 bg-canvas overflow-hidden",
        className
      )}
    >
      {/* 1. Top Context Bar */}
      <ListingContextHeader
        otherUser={conversation.otherUser}
        listing={conversation.listing}
        isSeller={isSeller}
        onListingStatusChange={(listingId, newStatus, updatedAt) =>
          onListingStatusChange?.(listingId, newStatus, updatedAt)
        }
        isConnected={isConnected}
        isTyping={isPeerTyping}
        onBack={onBack}
      />

      {/* 1b. Inline Listing Status Notice */}
      {(conversation.listing.status === "RESERVED" ||
        conversation.listing.status === "SOLD") && (
        <div
          className={cn(
            "px-3.5 sm:px-4 py-2 text-xs font-medium leading-snug border-b flex items-start sm:items-center gap-2 shrink-0 animate-in fade-in-20 duration-150",
            conversation.listing.status === "RESERVED"
              ? "bg-amber-50/90 border-amber-200/80 text-amber-800"
              : "bg-charcoal-100/90 border-charcoal-200 text-charcoal-700"
          )}
        >
          {conversation.listing.status === "RESERVED" ? (
            <Bookmark className="w-3.5 h-3.5 shrink-0 mt-0.5 sm:mt-0 text-amber-600" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 sm:mt-0 text-charcoal-500" />
          )}
          <span>
            {conversation.listing.status === "RESERVED"
              ? isSeller
                ? "Marked as Reserved — switch back to Active or mark Sold anytime from the header."
                : "The seller marked this item as Reserved."
              : isSeller
                ? "Marked as Sold — this listing is no longer active."
                : "This item has been marked as Sold by the seller."}
          </span>
        </div>
      )}

      {/* 2. Message History Stream */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6 space-y-2 scrollbar-thin" data-lenis-prevent>
        {error && (
          <div className="p-3 mb-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {isLoadingMessages ? (
          <div className="h-full flex flex-col items-center justify-center text-charcoal-400 py-16">
            <Loader2 className="w-6 h-6 animate-spin text-brand-500 mb-2" />
            <p className="text-xs font-medium text-charcoal-500">
              Loading chat messages...
            </p>
          </div>
        ) : messages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-2">
            <p className="text-xs font-bold text-charcoal-700">
              No messages in this chat yet
            </p>
            <p className="text-[11px] text-charcoal-500 max-w-xs">
              Send a message below or pick a quick suggestion to discuss availability, price, and campus handoff.
            </p>
          </div>
        ) : (
          <>
            {messages.map((msg, index) => {
              // Current user if sender matches currentUserId OR sender is NOT otherUser.id
              const isCurrentUser = currentUserId
                ? msg.senderId === currentUserId
                : msg.senderId !== conversation.otherUser.id;

              // Show unread divider before the first unread incoming message
              const showUnreadDivider = index === unreadDividerIndex;

              // Date separator: show when the day changes from the previous message
              const currentDateKey = toDateKey(msg.createdAt);
              const prevDateKey = index > 0 ? toDateKey(messages[index - 1].createdAt) : null;
              const showDateSeparator = index === 0 || currentDateKey !== prevDateKey;

              return (
                <React.Fragment key={msg.id}>
                  {showDateSeparator && (
                    <div className="flex items-center justify-center my-4 select-none">
                      <span className="text-[10px] font-semibold text-charcoal-500 bg-charcoal-100/80 border border-charcoal-200/60 px-3 py-1 rounded-full shadow-2xs">
                        {formatDateLabel(new Date(msg.createdAt))}
                      </span>
                    </div>
                  )}
                  {showUnreadDivider && (
                    <div className="flex items-center gap-3 my-3 select-none">
                      <div className="flex-1 h-px bg-brand-300/60" />
                      <span className="text-[10px] font-bold text-brand-500 uppercase tracking-wider px-2">
                        Unread Messages
                      </span>
                      <div className="flex-1 h-px bg-brand-300/60" />
                    </div>
                  )}
                  <MessageBubble
                    messageId={msg.id}
                    content={msg.content}
                    imageUrl={msg.imageUrl}
                    createdAt={msg.createdAt}
                    editedAt={msg.editedAt}
                    isCurrentUser={isCurrentUser}
                    sequence={msg.sequence}
                    peerLastReadSequence={peerLastReadSequence}
                    canEdit={
                      isCurrentUser &&
                      Boolean(msg.content.trim()) &&
                      Boolean(onStartEdit) &&
                      now - new Date(msg.createdAt).getTime() <= EDIT_WINDOW_MS
                    }
                    isEditing={editingMessage?.id === msg.id}
                    onEdit={onStartEdit ? () => onStartEdit(msg) : undefined}
                    replyTo={msg.replyTo}
                    replyAuthorName={msg.replyTo ? getAuthorLabel(msg.replyTo.senderId) : undefined}
                    onReply={onStartReply ? () => onStartReply(msg) : undefined}
                    onScrollToMessage={handleScrollToMessage}
                    onPreviewImage={openImagePreview}
                    isHighlighted={highlightedMessageId === msg.id}
                  />
                </React.Fragment>
              );
            })}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      {/* 2b. In-chat Web Push Notification Nudge */}
      <PushNudgeBanner otherUserName={conversation.otherUser.name} />

      {/* 3. Bottom Composer Bar */}
      <MessageInput
        key={`${conversation.id}:${editingMessage?.id ?? "compose"}`}
        conversationId={conversation.id}
        onSendMessage={onSendMessage}
        onEditMessage={onEditMessage}
        onTypingChange={onTypingChange}
        editingMessage={editingMessage}
        onCancelEdit={onCancelEdit}
        replyingToMessage={replyingToMessage}
        replyAuthorName={
          replyingToMessage ? getAuthorLabel(replyingToMessage.senderId) : undefined
        }
        onCancelReply={onCancelReply}
        composeDraft={composeDrafts[conversation.id] ?? ""}
        onComposeDraftChange={(draft) =>
          setComposeDrafts((prev) =>
            prev[conversation.id] === draft ? prev : { ...prev, [conversation.id]: draft }
          )
        }
        selectedImage={composeImages[conversation.id] ?? null}
        onSelectedImageChange={(file) =>
          setComposeImages((prev) =>
            prev[conversation.id] === file ? prev : { ...prev, [conversation.id]: file }
          )
        }
        submissionError={submissionError}
        onDismissSubmissionError={onDismissSubmissionError}
        isSending={isSending}
        disabled={isLoadingMessages}
        isBuyer={isBuyer}
        hasMessages={messages.length > 0}
        isSold={conversation.listing.status === "SOLD"}
      />

      {previewImageUrl && (
        <div
          ref={previewDialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label="Image preview"
          onClick={closeImagePreview}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in-20 duration-150"
        >
          <button
            ref={previewCloseButtonRef}
            type="button"
            onClick={closeImagePreview}
            aria-label="Close image preview"
            className="absolute top-4 right-4 p-2 rounded-full bg-white/15 hover:bg-white/25 text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={transformCloudinaryImage(previewImageUrl, { width: 1600 })}
            alt="Full size chat attachment"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[85vh] max-w-full rounded-xl object-contain shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
