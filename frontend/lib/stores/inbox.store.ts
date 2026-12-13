import { create } from "zustand";
import { devtools } from "zustand/middleware";
import type { ConversationItemData } from "@/components/conversations/conversation-item";
import type { MessageData } from "@/components/conversations/message-panel";

// ---------------------------------------------------------------------------
// State shape
// ---------------------------------------------------------------------------

interface InboxState {
  // ── Badge counts (formerly in AuthContext) ──────────────────────────────
  unreadMessagesCount: number;
  unreadNotificationsCount: number;

  // ── Conversations list ──────────────────────────────────────────────────
  conversations: ConversationItemData[];
  isLoadingConversations: boolean;

  // ── Active conversation ─────────────────────────────────────────────────
  selectedConversationId: string | null;
  /** Transient pending conversation (not yet persisted — e.g. "start chat" flow) */
  currentPendingConversation: ConversationItemData | null;

  // ── Messages ────────────────────────────────────────────────────────────
  messages: MessageData[];
  /** Buffered message edits received while a conversation's messages are still loading */
  pendingMessageUpdates: Record<string, MessageData>;
  editingMessage: MessageData | null;
  replyingToMessage: MessageData | null;
  isLoadingMessages: boolean;
  isSendingMessage: boolean;

  // ── Read-receipt sequences ───────────────────────────────────────────────
  /** Highest sequence the peer has read — drives single/double checkmark */
  peerLastReadSequence: number;
  /** User's own lastReadSequence at the time messages were first loaded — drives "Unread Messages" divider */
  initialUserLastReadSequence: number | undefined;
}

// ---------------------------------------------------------------------------
// Actions shape
// ---------------------------------------------------------------------------

interface InboxActions {
  // Badge counts
  setUnreadMessagesCount: (n: number | ((prev: number) => number)) => void;
  setUnreadNotificationsCount: (n: number | ((prev: number) => number)) => void;

  // Conversations list
  setConversations: (conversations: ConversationItemData[]) => void;
  setIsLoadingConversations: (value: boolean) => void;
  /** Update a single conversation's unread count in-place */
  updateConversationUnread: (conversationId: string, unreadCount: number) => void;
  /** Prepend a brand-new conversation to the top of the list */
  prependConversation: (conversation: ConversationItemData) => void;
  /** Replace/upsert a conversation by id (e.g. after a new message arrives) */
  upsertConversation: (conversation: ConversationItemData) => void;
  /** Update listing status across all matching conversations and pending chat */
  updateListingStatus: (listingId: string, status: string) => void;

  // Active conversation selection
  setSelectedConversationId: (id: string | null) => void;
  setCurrentPendingConversation: (conversation: ConversationItemData | null) => void;

  // Messages
  setMessages: (messages: MessageData[]) => void;
  appendMessage: (message: MessageData) => void;
  updateMessage: (message: MessageData) => void;
  updateConversationLastMessage: (conversationId: string, message: MessageData) => void;
  setEditingMessage: (message: MessageData | null) => void;
  setReplyingToMessage: (message: MessageData | null) => void;
  setIsLoadingMessages: (value: boolean) => void;
  setIsSendingMessage: (value: boolean) => void;

  // Read-receipt sequences
  setPeerLastReadSequence: (sequence: number) => void;
  setInitialUserLastReadSequence: (sequence: number | undefined) => void;

  /** Reset active-chat state when switching conversations */
  resetActiveChat: () => void;
  /** Full store reset on logout */
  reset: () => void;
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

const initialState: InboxState = {
  unreadMessagesCount: 0,
  unreadNotificationsCount: 0,
  conversations: [],
  isLoadingConversations: true,
  selectedConversationId: null,
  currentPendingConversation: null,
  messages: [],
  pendingMessageUpdates: {},
  editingMessage: null,
  replyingToMessage: null,
  isLoadingMessages: false,
  isSendingMessage: false,
  peerLastReadSequence: 0,
  initialUserLastReadSequence: undefined,
};

function isStaleMessageVersion(
  incoming: { version?: number },
  existing: { version?: number }
): boolean {
  return (
    typeof incoming.version === "number" &&
    typeof existing.version === "number" &&
    incoming.version < existing.version
  );
}

export const useInboxStore = create<InboxState & InboxActions>()(
  devtools(
    (set) => ({
      ...initialState,

      // ── Badge counts ────────────────────────────────────────────────────
      setUnreadMessagesCount: (n) =>
        set(
          (s) => ({
            unreadMessagesCount:
              typeof n === "function" ? n(s.unreadMessagesCount) : n,
          }),
          false,
          "inbox/setUnreadMessagesCount"
        ),

      setUnreadNotificationsCount: (n) =>
        set(
          (s) => ({
            unreadNotificationsCount:
              typeof n === "function" ? n(s.unreadNotificationsCount) : n,
          }),
          false,
          "inbox/setUnreadNotificationsCount"
        ),

      // ── Conversations list ──────────────────────────────────────────────
      setConversations: (conversations) =>
        set({ conversations }, false, "inbox/setConversations"),

      setIsLoadingConversations: (isLoadingConversations) =>
        set({ isLoadingConversations }, false, "inbox/setIsLoadingConversations"),

      updateConversationUnread: (conversationId, unreadCount) =>
        set(
          (s) => ({
            conversations: s.conversations.map((c) =>
              c.id === conversationId ? { ...c, unreadCount } : c
            ),
          }),
          false,
          "inbox/updateConversationUnread"
        ),

      prependConversation: (conversation) =>
        set(
          (s) => ({ conversations: [conversation, ...s.conversations] }),
          false,
          "inbox/prependConversation"
        ),

      upsertConversation: (conversation) =>
        set(
          (s) => {
            const exists = s.conversations.some((c) => c.id === conversation.id);
            if (exists) {
              return {
                conversations: s.conversations.map((c) =>
                  c.id === conversation.id ? conversation : c
                ),
              };
            }
            return { conversations: [conversation, ...s.conversations] };
          },
          false,
          "inbox/upsertConversation"
        ),

      updateListingStatus: (listingId, status) =>
        set(
          (s) => ({
            conversations: s.conversations.map((c) =>
              c.listing.id === listingId
                ? { ...c, listing: { ...c.listing, status } }
                : c
            ),
            currentPendingConversation:
              s.currentPendingConversation?.listing.id === listingId
                ? {
                    ...s.currentPendingConversation,
                    listing: { ...s.currentPendingConversation.listing, status },
                  }
                : s.currentPendingConversation,
          }),
          false,
          "inbox/updateListingStatus"
        ),

      // ── Active conversation ─────────────────────────────────────────────
      setSelectedConversationId: (selectedConversationId) =>
        set(
          (s) =>
            s.selectedConversationId === selectedConversationId
              ? s
              : {
                  selectedConversationId,
                  editingMessage: null,
                  replyingToMessage: null,
                  pendingMessageUpdates: {},
                },
          false,
          "inbox/setSelectedConversationId"
        ),

      setCurrentPendingConversation: (currentPendingConversation) =>
        set(
          { currentPendingConversation },
          false,
          "inbox/setCurrentPendingConversation"
        ),

      // ── Messages ────────────────────────────────────────────────────────
      setMessages: (messages) =>
        set(
          (s) => {
            const pendingEntries = Object.entries(s.pendingMessageUpdates);
            if (pendingEntries.length === 0) {
              return { messages };
            }

            const remainingPending = { ...s.pendingMessageUpdates };
            const reconciled = messages.map((m) => {
              const buffered = remainingPending[m.id];
              if (!buffered) return m;
              delete remainingPending[m.id];
              if (isStaleMessageVersion(buffered, m)) {
                return m;
              }
              return { ...m, ...buffered };
            });

            return {
              messages: reconciled,
              pendingMessageUpdates: remainingPending,
            };
          },
          false,
          "inbox/setMessages"
        ),

      appendMessage: (message) =>
        set(
          (s) => {
            if (s.messages.some((m) => m.id === message.id)) {
              return s;
            }
            const buffered = s.pendingMessageUpdates[message.id];
            let nextMessage = message;
            let nextPending = s.pendingMessageUpdates;
            if (buffered) {
              nextPending = { ...s.pendingMessageUpdates };
              delete nextPending[message.id];
              if (!isStaleMessageVersion(buffered, message)) {
                nextMessage = { ...message, ...buffered };
              }
            }
            return {
              messages: [...s.messages, nextMessage],
              pendingMessageUpdates: nextPending,
            };
          },
          false,
          "inbox/appendMessage"
        ),

      updateMessage: (message) =>
        set(
          (s) => {
            const existing = s.messages.find((m) => m.id === message.id);

            if (!existing) {
              const prevBuffered = s.pendingMessageUpdates[message.id];
              if (prevBuffered && isStaleMessageVersion(message, prevBuffered)) {
                return s;
              }
              return {
                pendingMessageUpdates: {
                  ...s.pendingMessageUpdates,
                  [message.id]: prevBuffered ? { ...prevBuffered, ...message } : message,
                },
              };
            }

            if (isStaleMessageVersion(message, existing)) {
              return s;
            }

            const nextMessages = s.messages.map((m) => {
              let updated = m.id === message.id ? { ...m, ...message } : m;
              if (
                updated.replyTo?.id === message.id &&
                !isStaleMessageVersion(message, updated.replyTo)
              ) {
                updated = {
                  ...updated,
                  replyTo: {
                    ...updated.replyTo,
                    content: message.content,
                    editedAt: message.editedAt ?? updated.replyTo.editedAt,
                    version: message.version ?? updated.replyTo.version,
                  },
                };
              }
              return updated;
            });

            let nextEditingMessage = s.editingMessage;
            if (
              s.editingMessage?.id === message.id &&
              !isStaleMessageVersion(message, s.editingMessage)
            ) {
              nextEditingMessage = { ...s.editingMessage, ...message };
            }

            let nextReplyingToMessage = s.replyingToMessage;
            if (
              s.replyingToMessage?.id === message.id &&
              !isStaleMessageVersion(message, s.replyingToMessage)
            ) {
              nextReplyingToMessage = { ...s.replyingToMessage, ...message };
            }

            let nextPending = s.pendingMessageUpdates;
            if (s.pendingMessageUpdates[message.id]) {
              nextPending = { ...s.pendingMessageUpdates };
              delete nextPending[message.id];
            }

            return {
              messages: nextMessages,
              editingMessage: nextEditingMessage,
              replyingToMessage: nextReplyingToMessage,
              pendingMessageUpdates: nextPending,
            };
          },
          false,
          "inbox/updateMessage"
        ),

      updateConversationLastMessage: (conversationId, message) =>
        set(
          (s) => ({
            conversations: s.conversations.map((c) => {
              if (c.id !== conversationId || c.lastMessage?.id !== message.id) {
                return c;
              }
              if (isStaleMessageVersion(message, c.lastMessage)) {
                return c;
              }
              return {
                ...c,
                lastMessage: {
                  ...c.lastMessage,
                  content: message.content,
                  editedAt: message.editedAt ?? c.lastMessage.editedAt,
                  version: message.version ?? c.lastMessage.version,
                },
              };
            }),
          }),
          false,
          "inbox/updateConversationLastMessage"
        ),

      setEditingMessage: (editingMessage) =>
        set(
          (s) => ({
            editingMessage,
            replyingToMessage: editingMessage ? null : s.replyingToMessage,
          }),
          false,
          "inbox/setEditingMessage"
        ),

      setReplyingToMessage: (replyingToMessage) =>
        set(
          (s) => ({
            replyingToMessage,
            editingMessage: replyingToMessage ? null : s.editingMessage,
          }),
          false,
          "inbox/setReplyingToMessage"
        ),

      setIsLoadingMessages: (isLoadingMessages) =>
        set({ isLoadingMessages }, false, "inbox/setIsLoadingMessages"),

      setIsSendingMessage: (isSendingMessage) =>
        set({ isSendingMessage }, false, "inbox/setIsSendingMessage"),

      // ── Read-receipt sequences ──────────────────────────────────────────
      setPeerLastReadSequence: (peerLastReadSequence) =>
        set({ peerLastReadSequence }, false, "inbox/setPeerLastReadSequence"),

      setInitialUserLastReadSequence: (initialUserLastReadSequence) =>
        set(
          { initialUserLastReadSequence },
          false,
          "inbox/setInitialUserLastReadSequence"
        ),

      // ── Resets ──────────────────────────────────────────────────────────
      resetActiveChat: () =>
        set(
          {
            messages: [],
            pendingMessageUpdates: {},
            editingMessage: null,
            replyingToMessage: null,
            peerLastReadSequence: 0,
            initialUserLastReadSequence: undefined,
          },
          false,
          "inbox/resetActiveChat"
        ),

      reset: () => set(initialState, false, "inbox/reset"),
    }),
    { name: "InboxStore" }
  )
);
