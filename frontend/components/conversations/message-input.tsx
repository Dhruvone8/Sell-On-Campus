"use client";

import * as React from "react";
import { Send, Loader2, Pencil, X, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MessageData } from "./message-panel";

export interface MessageInputProps {
  onSendMessage: (content: string) => Promise<void>;
  onEditMessage?: (messageId: string, content: string) => Promise<boolean>;
  editingMessage?: MessageData | null;
  onCancelEdit?: () => void;
  isSending: boolean;
  disabled?: boolean;
  className?: string;
  isBuyer?: boolean;
}

const QUICK_PROMPTS = [
  "Is this still available?",
  "Can we meet at the campus library?",
  "What is your best price?",
];

export function MessageInput({
  onSendMessage,
  onEditMessage,
  editingMessage = null,
  onCancelEdit,
  isSending,
  disabled = false,
  className,
  isBuyer = false,
}: MessageInputProps) {
  const [content, setContent] = React.useState(editingMessage?.content ?? "");
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);

  React.useEffect(() => {
    if (!editingMessage) return;

    const frame = requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      const len = editingMessage.content.length;
      el.setSelectionRange(len, len);
      el.style.height = "auto";
      el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
    });

    return () => cancelAnimationFrame(frame);
  }, [editingMessage]);

  const isEditing = Boolean(editingMessage);
  const trimmed = content.trim();
  const isUnchangedEdit =
    isEditing && editingMessage !== null && trimmed === editingMessage.content.trim();

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!trimmed || isSending || disabled) return;

    if (editingMessage && onEditMessage) {
      if (isUnchangedEdit) return;
      await onEditMessage(editingMessage.id, trimmed);
      return;
    }

    await onSendMessage(trimmed);
    setContent("");

    // Reset textarea height
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape" && isEditing && onCancelEdit) {
      e.preventDefault();
      onCancelEdit();
      return;
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const handleInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setContent(e.target.value);
    // Auto expand
    e.target.style.height = "auto";
    e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
  };

  const handleQuickPromptClick = (prompt: string) => {
    setContent(prompt);
    if (textareaRef.current) {
      textareaRef.current.focus();
    }
  };

  return (
    <div
      className={cn(
        "p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-white border-t border-charcoal-200/80 space-y-2.5 shrink-0",
        className
      )}
    >
      {/* WhatsApp-style Edit Mode Bar */}
      {editingMessage && (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-brand-50/70 border border-brand-200/70 border-l-4 border-l-brand-500 animate-in fade-in-20 duration-150">
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-brand-700">
              <Pencil className="w-3 h-3 shrink-0" />
              <span>Editing message</span>
            </div>
            <p className="text-xs text-charcoal-600 truncate">
              {editingMessage.content}
            </p>
          </div>
          {onCancelEdit && (
            <button
              type="button"
              onClick={onCancelEdit}
              disabled={isSending}
              aria-label="Cancel editing"
              title="Cancel editing (Esc)"
              className="p-1.5 rounded-lg text-charcoal-500 hover:text-charcoal-800 hover:bg-white/80 transition-colors cursor-pointer shrink-0 disabled:opacity-40"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      )}

      {/* Quick Suggestion Chips (Buyer only, hidden while editing) */}
      {isBuyer && !isEditing && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-charcoal-400 shrink-0">
            Quick:
          </span>
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={disabled || isSending}
              onClick={() => handleQuickPromptClick(prompt)}
              className="text-[11px] font-medium text-charcoal-600 bg-charcoal-50 hover:bg-brand-50 hover:text-brand-700 hover:border-brand-200 border border-charcoal-200/70 px-2.5 py-1 rounded-full whitespace-nowrap transition-colors cursor-pointer shrink-0 touch-manipulation"
            >
              {prompt}
            </button>
          ))}
        </div>
      )}

      {/* Input Field & Submit */}
      <form onSubmit={handleSubmit} className="flex items-end gap-2">
        <div className="flex-1 relative">
          <textarea
            ref={textareaRef}
            rows={1}
            value={content}
            onChange={handleInput}
            onKeyDown={handleKeyDown}
            disabled={disabled || isSending}
            placeholder={isEditing ? "Edit your message..." : "Type a message..."}
            aria-label={isEditing ? "Edit your message" : "Type a message"}
            className="w-full px-4 py-2.5 rounded-2xl bg-charcoal-50 border border-charcoal-200/80 focus:bg-white focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 text-sm text-charcoal-900 outline-none transition-all placeholder:text-charcoal-400 resize-none max-h-32 leading-relaxed"
          />
        </div>

        <button
          type="submit"
          disabled={!trimmed || isSending || disabled || isUnchangedEdit}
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
