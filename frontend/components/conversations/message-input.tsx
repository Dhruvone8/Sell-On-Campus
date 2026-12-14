/* eslint-disable @next/next/no-img-element */
"use client";

import * as React from "react";
import { Send, Loader2, Pencil, Reply, X, Check, AlertCircle, MapPin, ImagePlus } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MessageData } from "./message-panel";
import toast from "react-hot-toast";

const MAX_CHAT_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_CHAT_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export interface MessageInputProps {
  conversationId?: string;
  onSendMessage: (
    content: string,
    replyToId?: string,
    imageFile?: File | null
  ) => Promise<boolean | void>;
  onEditMessage?: (messageId: string, content: string) => Promise<boolean>;
  onTypingChange?: (conversationId: string, isTyping: boolean) => void;
  editingMessage?: MessageData | null;
  onCancelEdit?: () => void;
  replyingToMessage?: MessageData | null;
  replyAuthorName?: string;
  onCancelReply?: () => void;
  composeDraft?: string;
  onComposeDraftChange?: (draft: string) => void;
  submissionError?: string | null;
  onDismissSubmissionError?: () => void;
  isSending: boolean;
  disabled?: boolean;
  className?: string;
  isBuyer?: boolean;
  hasMessages?: boolean;
  isSold?: boolean;
}

const TYPING_THROTTLE_MS = 2000;
const TYPING_IDLE_TIMEOUT_MS = 2500;

const INQUIRY_PROMPTS = [
  { label: "Is this still available?", text: "Is this still available?" },
  { label: "Best price?", text: "What is your best price?" },
  { label: "Meet at library?", text: "Can we meet at the campus library?" },
];

const MEETUP_PROMPTS = [
  { label: "Library", text: "Can we meet at the campus library?" },
  { label: "Main Gate", text: "Can we meet near the main gate?" },
  { label: "Canteen", text: "Can we meet near the canteen?" },
  { label: "Hostel", text: "Can we meet near the hostel block?" },
  { label: "After class", text: "Are you free to meet after classes today?" },
  { label: "On my way", text: "I'm on my way!" },
];

export function MessageInput({
  conversationId,
  onSendMessage,
  onEditMessage,
  onTypingChange,
  editingMessage = null,
  onCancelEdit,
  replyingToMessage = null,
  replyAuthorName,
  onCancelReply,
  composeDraft = "",
  onComposeDraftChange,
  submissionError = null,
  onDismissSubmissionError,
  isSending,
  disabled = false,
  className,
  isBuyer = false,
  hasMessages = false,
  isSold = false,
}: MessageInputProps) {
  const [content, setContent] = React.useState(
    editingMessage ? editingMessage.content : composeDraft
  );
  const [selectedImage, setSelectedImage] = React.useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = React.useState<string | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const previewUrlRef = React.useRef<string | null>(null);
  const editingId = editingMessage?.id ?? null;
  const replyingId = replyingToMessage?.id ?? null;

  React.useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, []);

  const clearSelectedImage = React.useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setSelectedImage(null);
    setImagePreviewUrl(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, []);

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_CHAT_IMAGE_TYPES.has(file.type)) {
      toast.error("Only JPEG, PNG, and WebP images are allowed");
      e.target.value = "";
      return;
    }

    if (file.size > MAX_CHAT_IMAGE_BYTES) {
      toast.error("Image must be 5 MB or smaller");
      e.target.value = "";
      return;
    }

    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
    }
    const nextUrl = URL.createObjectURL(file);
    previewUrlRef.current = nextUrl;
    setSelectedImage(file);
    setImagePreviewUrl(nextUrl);
    if (submissionError) {
      onDismissSubmissionError?.();
    }
    textareaRef.current?.focus();
  };

  const isActivelyTypingRef = React.useRef(false);
  const lastTypingSentAtRef = React.useRef(0);
  const typingIdleTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const onTypingChangeRef = React.useRef(onTypingChange);

  React.useEffect(() => {
    onTypingChangeRef.current = onTypingChange;
  }, [onTypingChange]);

  const stopTyping = React.useCallback(() => {
    if (typingIdleTimerRef.current) {
      clearTimeout(typingIdleTimerRef.current);
      typingIdleTimerRef.current = null;
    }
    if (isActivelyTypingRef.current && conversationId) {
      isActivelyTypingRef.current = false;
      lastTypingSentAtRef.current = 0;
      onTypingChangeRef.current?.(conversationId, false);
    }
  }, [conversationId]);

  React.useEffect(() => () => stopTyping(), [stopTyping]);

  const notifyTyping = React.useCallback(() => {
    if (!conversationId || !onTypingChangeRef.current || Boolean(editingId)) return;

    const now = Date.now();
    if (!isActivelyTypingRef.current || now - lastTypingSentAtRef.current >= TYPING_THROTTLE_MS) {
      isActivelyTypingRef.current = true;
      lastTypingSentAtRef.current = now;
      onTypingChangeRef.current(conversationId, true);
    }

    if (typingIdleTimerRef.current) {
      clearTimeout(typingIdleTimerRef.current);
    }
    typingIdleTimerRef.current = setTimeout(stopTyping, TYPING_IDLE_TIMEOUT_MS);
  }, [conversationId, editingId, stopTyping]);

  React.useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;

    const frame = requestAnimationFrame(() => {
      if (editingId || replyingId) {
        el.focus();
        const len = el.value.length;
        el.setSelectionRange(len, len);
      }
      if (el.value) {
        el.style.height = "auto";
        el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
      }
    });

    return () => cancelAnimationFrame(frame);
  }, [editingId, replyingId]);

  const isEditing = Boolean(editingMessage);
  const trimmed = content.trim();
  const isUnchangedEdit =
    isEditing && editingMessage !== null && trimmed === editingMessage.content.trim();
  const hasPayload = isEditing ? Boolean(trimmed) : Boolean(trimmed || selectedImage);

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!hasPayload || isSending || disabled) return;

    if (editingMessage && onEditMessage) {
      if (!trimmed || isUnchangedEdit) return;
      await onEditMessage(editingMessage.id, trimmed);
      return;
    }

    stopTyping();
    const result = await onSendMessage(trimmed, replyingToMessage?.id, selectedImage);
    if (result === false) return;

    setContent("");
    onComposeDraftChange?.("");
    clearSelectedImage();

    // Reset textarea height
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape") {
      if (isEditing && onCancelEdit) {
        e.preventDefault();
        onCancelEdit();
        return;
      }
      if (replyingToMessage && onCancelReply) {
        e.preventDefault();
        onCancelReply();
        return;
      }
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextValue = e.target.value;
    setContent(nextValue);
    if (!isEditing) {
      onComposeDraftChange?.(nextValue);
      if (nextValue.trim()) {
        notifyTyping();
      } else {
        stopTyping();
      }
    }
    if (submissionError) {
      onDismissSubmissionError?.();
    }
    // Auto expand
    e.target.style.height = "auto";
    e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
  };

  const handleQuickPromptClick = (prompt: string) => {
    setContent(prompt);
    if (!isEditing) {
      onComposeDraftChange?.(prompt);
      notifyTyping();
    }
    if (submissionError) {
      onDismissSubmissionError?.();
    }
    if (textareaRef.current) {
      const el = textareaRef.current;
      el.focus();
      requestAnimationFrame(() => {
        el.style.height = "auto";
        el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
      });
    }
  };

  const activePrompts =
    isEditing || isSold
      ? null
      : hasMessages
        ? { heading: "Meetup:", isMeetup: true, items: MEETUP_PROMPTS }
        : isBuyer
          ? { heading: "Quick:", isMeetup: false, items: INQUIRY_PROMPTS }
          : null;

  return (
    <div
      className={cn(
        "p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-white border-t border-charcoal-200/80 space-y-2.5 shrink-0",
        className
      )}
    >
      {/* Inline Submission / Edit Error */}
      {submissionError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs animate-in fade-in-20 duration-150"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="break-words">{submissionError}</span>
          </div>
          {onDismissSubmissionError && (
            <button
              type="button"
              onClick={onDismissSubmissionError}
              aria-label="Dismiss error"
              className="p-1 rounded-md text-red-500 hover:text-red-700 hover:bg-red-100/70 transition-colors cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* WhatsApp-style Edit / Reply Context Bar */}
      {(editingMessage || replyingToMessage) && (() => {
        const activeMessage = editingMessage || replyingToMessage!;
        const onCancelBar = editingMessage ? onCancelEdit : onCancelReply;
        const barLabel = editingMessage
          ? "Editing message"
          : `Replying to ${replyAuthorName || "message"}`;
        const cancelLabel = editingMessage ? "Cancel editing" : "Cancel reply";

        return (
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-brand-50/70 border border-brand-200/70 border-l-4 border-l-brand-500 animate-in fade-in-20 duration-150">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-brand-700">
                {editingMessage ? (
                  <Pencil className="w-3 h-3 shrink-0" />
                ) : (
                  <Reply className="w-3 h-3 shrink-0" />
                )}
                <span className="truncate">{barLabel}</span>
              </div>
              <p className="text-xs text-charcoal-600 truncate">
                {activeMessage.content}
              </p>
            </div>
            {onCancelBar && (
              <button
                type="button"
                onClick={onCancelBar}
                disabled={isSending}
                aria-label={cancelLabel}
                title={`${cancelLabel} (Esc)`}
                className="p-1.5 rounded-lg text-charcoal-500 hover:text-charcoal-800 hover:bg-white/80 transition-colors cursor-pointer shrink-0 touch-manipulation disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        );
      })()}

      {/* Attached Image Preview */}
      {!isEditing && imagePreviewUrl && selectedImage && (
        <div className="flex items-center gap-3 px-3 py-2 rounded-xl bg-charcoal-50 border border-charcoal-200/80 animate-in fade-in-20 duration-150">
          <img
            src={imagePreviewUrl}
            alt="Selected attachment preview"
            className="w-12 h-12 rounded-lg object-cover border border-charcoal-200 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-charcoal-800 truncate">
              {selectedImage.name}
            </p>
            <p className="text-[11px] text-charcoal-500">
              {(selectedImage.size / 1024 / 1024).toFixed(2)} MB
            </p>
          </div>
          <button
            type="button"
            onClick={clearSelectedImage}
            disabled={isSending}
            aria-label="Remove attached image"
            className="p-1.5 rounded-lg text-charcoal-500 hover:text-charcoal-800 hover:bg-white transition-colors cursor-pointer shrink-0 touch-manipulation disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Quick Inquiry / Campus Meetup Preset Chips */}
      {activePrompts && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-charcoal-400 shrink-0">
            {activePrompts.isMeetup && <MapPin className="w-3 h-3 text-brand-500" />}
            {activePrompts.heading}
          </span>
          {activePrompts.items.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={disabled || isSending}
              onClick={() => handleQuickPromptClick(item.text)}
              className="text-[11px] font-medium text-charcoal-600 bg-charcoal-50 hover:bg-brand-50 hover:text-brand-700 hover:border-brand-200 border border-charcoal-200/70 px-2.5 py-1 rounded-full whitespace-nowrap transition-colors cursor-pointer shrink-0 touch-manipulation"
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {/* Input Field & Submit */}
      <form onSubmit={handleSubmit} className="flex items-end gap-2">
        {!isEditing && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleImagePick}
              disabled={disabled || isSending}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={disabled || isSending}
              aria-label="Attach image"
              title="Send a photo"
              className="h-10 w-10 sm:h-11 sm:w-11 rounded-xl bg-charcoal-50 hover:bg-brand-50 border border-charcoal-200/80 hover:border-brand-200 text-charcoal-600 hover:text-brand-600 flex items-center justify-center transition-colors cursor-pointer shrink-0 touch-manipulation disabled:opacity-40 disabled:pointer-events-none"
            >
              <ImagePlus className="w-4 h-4" />
            </button>
          </>
        )}

        <div className="flex-1 relative">
          <textarea
            ref={textareaRef}
            rows={1}
            value={content}
            onChange={handleInput}
            onKeyDown={handleKeyDown}
            disabled={disabled || isSending}
            placeholder={
              isEditing
                ? "Edit your message..."
                : selectedImage
                  ? "Add a caption (optional)..."
                  : "Type a message..."
            }
            aria-label={isEditing ? "Edit your message" : "Type a message"}
            className="w-full px-4 py-2.5 rounded-2xl bg-charcoal-50 border border-charcoal-200/80 focus:bg-white focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 text-sm text-charcoal-900 outline-none transition-all placeholder:text-charcoal-400 resize-none max-h-32 leading-relaxed"
          />
        </div>

        <button
          type="submit"
          disabled={!hasPayload || isSending || disabled || isUnchangedEdit}
          className="h-10 w-10 sm:h-11 sm:w-11 rounded-xl bg-brand-500 hover:bg-brand-600 text-white flex items-center justify-center transition-all shadow-sm active:scale-95 disabled:opacity-40 disabled:pointer-events-none cursor-pointer shrink-0"
          title={isEditing ? "Save edit" : "Send message"}
          aria-label={isEditing ? "Save edit" : "Send message"}
        >
          {isSending ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : isEditing ? (
            <Check className="w-4 h-4" />
          ) : (
            <Send className="w-4 h-4" />
          )}
        </button>
      </form>
    </div>
  );
}
