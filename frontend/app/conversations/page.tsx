"use client";

import * as React from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { useAuthStore } from "@/lib/stores/auth.store";
import { mergeConversationPage, useInboxStore } from "@/lib/stores/inbox.store";
import { useSocket } from "@/lib/socket-context";
import {
  ConversationItemData,
} from "@/components/conversations/conversation-item";
import { ConversationList } from "@/components/conversations/conversation-list";
import {
  MessagePanel,
  MessageData,
} from "@/components/conversations/message-panel";
import toast from "react-hot-toast";
import { Loader2, LogIn } from "lucide-react";
import { cn } from "@/lib/utils";
import { API_URL } from "@/lib/constants";
import { fetchApiJson } from "@/lib/query-client";

function ConversationsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const deepLinkedConversationId = searchParams.get("conversationId") || searchParams.get("id");

  const { user, isAuthenticated, isLoading: isAuthLoading } = useAuth();
  const currentUserId = user?.id ?? null;
  const { isConnected, subscribe, send } = useSocket();

  // ── Store selectors ──────────────────────────────────────────────────────
  const conversations        = useInboxStore((s) => s.conversations);
  const selectedConversationId = useInboxStore((s) => s.selectedConversationId);
  const currentPendingConversation = useInboxStore((s) => s.currentPendingConversation);
  const messages             = useInboxStore((s) => s.messages);
  const editingMessage       = useInboxStore((s) => s.editingMessage);
  const replyingToMessage    = useInboxStore((s) => s.replyingToMessage);
  const isLoadingConversations = useInboxStore((s) => s.isLoadingConversations);
  const isLoadingMessages    = useInboxStore((s) => s.isLoadingMessages);
  const isSendingMessage     = useInboxStore((s) => s.isSendingMessage);
  const peerLastReadSequence = useInboxStore((s) => s.peerLastReadSequence);
  const initialUserLastReadSequence = useInboxStore((s) => s.initialUserLastReadSequence);

  // ── Store actions ─────────────────────────────────────────────────────────
  const setConversations          = useInboxStore((s) => s.setConversations);
  const setIsLoadingConversations = useInboxStore((s) => s.setIsLoadingConversations);
  const confirmRead = useInboxStore((s) => s.confirmRead);
  const upsertConversation        = useInboxStore((s) => s.upsertConversation);
  const updateListingStatus       = useInboxStore((s) => s.updateListingStatus);
  const setSelectedConversationId = useInboxStore((s) => s.setSelectedConversationId);
  const setCurrentPendingConversation = useInboxStore((s) => s.setCurrentPendingConversation);
  const setMessages               = useInboxStore((s) => s.setMessages);
  const prependMessages           = useInboxStore((s) => s.prependMessages);
  const setMessagesPagination     = useInboxStore((s) => s.setMessagesPagination);
  const appendMessage             = useInboxStore((s) => s.appendMessage);
  const updateMessage             = useInboxStore((s) => s.updateMessage);
  const updateConversationLastMessage = useInboxStore((s) => s.updateConversationLastMessage);
  const setEditingMessage         = useInboxStore((s) => s.setEditingMessage);
  const setReplyingToMessage      = useInboxStore((s) => s.setReplyingToMessage);
  const setIsLoadingMessages      = useInboxStore((s) => s.setIsLoadingMessages);
  const setIsSendingMessage       = useInboxStore((s) => s.setIsSendingMessage);
  const setPeerLastReadSequence   = useInboxStore((s) => s.setPeerLastReadSequence);
  const setInitialUserLastReadSequence = useInboxStore((s) => s.setInitialUserLastReadSequence);
  const resetActiveChat           = useInboxStore((s) => s.resetActiveChat);
  const setUnreadMessagesCount    = useInboxStore((s) => s.setUnreadMessagesCount);

  // ── Local-only UI state (not shared, stays local) ────────────────────────
  const [error, setError] = React.useState<string | null>(null);
  const [nextChatCursor, setNextChatCursor] = React.useState<string | null>(null);
  const [olderChats, setOlderChats] = React.useState<"idle" | "loading" | "failed">("idle");
  const [submissionError, setSubmissionError] = React.useState<string | null>(null);
  const [typingConversations, setTypingConversations] = React.useState<Record<string, boolean>>({});
  const typingTimersRef = React.useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const loadedChat = React.useRef<string | null>(null);
  const deepLinkedConversationIdRef = React.useRef(deepLinkedConversationId);
  React.useEffect(() => {
    deepLinkedConversationIdRef.current = deepLinkedConversationId;
  }, [deepLinkedConversationId]);

  const clearPeerTyping = React.useCallback((conversationId: string) => {
    const existingTimer = typingTimersRef.current.get(conversationId);
    if (existingTimer) {
      clearTimeout(existingTimer);
      typingTimersRef.current.delete(conversationId);
    }
    setTypingConversations((prev) => {
      if (!prev[conversationId]) return prev;
      const next = { ...prev };
      delete next[conversationId];
      return next;
    });
  }, []);

  const markPeerTyping = React.useCallback(
    (conversationId: string) => {
      const existingTimer = typingTimersRef.current.get(conversationId);
      if (existingTimer) {
        clearTimeout(existingTimer);
      }

      setTypingConversations((prev) =>
        prev[conversationId] ? prev : { ...prev, [conversationId]: true }
      );

      const timer = setTimeout(() => {
        typingTimersRef.current.delete(conversationId);
        clearPeerTyping(conversationId);
      }, 5000);

      typingTimersRef.current.set(conversationId, timer);
    },
    [clearPeerTyping]
  );

  React.useEffect(() => {
    const timers = typingTimersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const handleTypingChange = React.useCallback(
    (conversationId: string, isTyping: boolean) => {
      send(isTyping ? "typing:start" : "typing:stop", { conversationId });
    },
    [send]
  );

  // Tracks whether the current chat was opened from the /conversations list (so onBack can pop history cleanly)
  const pushedHistoryFromListRef = React.useRef(false);
  // Incremented on every navigation change so stale background refreshes cannot restore old selections
  const navigationEpochRef = React.useRef(0);
  const prevDeepLinkedIdRef = React.useRef(deepLinkedConversationId);

  // Fetch the conversations list.
  const fetchConversations = React.useCallback(async (request: "initial" | "refresh" | { cursor: string }) => {
    // Capture session generation BEFORE the first await.
    // If logout fires while we're waiting, the generation will have incremented
    // and every post-await guard below will bail out before writing stale data.
    const gen = useAuthStore.getState().sessionGeneration;
    const navEpoch = navigationEpochRef.current;
    const before = useInboxStore.getState();
    const loadingOlder = typeof request === "object";
    const params = new URLSearchParams({ limit: "50" });
    if (loadingOlder) {
      params.set("cursor", request.cursor);
      setOlderChats("loading");
    }

    try {
      if (request === "initial") {
        setError(null);
        setNextChatCursor(null);
        setOlderChats("idle");
      }

      const res = await fetch(`${API_URL}/api/conversations?${params}`, {
        method: "GET",
        credentials: "include",
      });

      // ── Session guard ───────────────────────────────────────────────────
      if (useAuthStore.getState().sessionGeneration !== gen) return;

      if (!res.ok) {
        if (res.status === 401) {
          throw new Error("You must be logged in to access messages.");
        }
        throw new Error("Failed to load conversations");
      }

      const data = await res.json();

      // ── Session guard ───────────────────────────────────────────────────
      if (useAuthStore.getState().sessionGeneration !== gen) return;

      const list: ConversationItemData[] = Array.isArray(data.conversations)
        ? (data.conversations as ConversationItemData[]).filter(
            (c: ConversationItemData) => Boolean(c.lastMessage)
          )
        : [];

      const { selectedConversationId: currentSelectedId, conversations: current, unreadMessagesCount } = useInboxStore.getState();
      if (request !== "refresh") {
        setNextChatCursor(data.pagination?.hasMore ? data.pagination.nextCursor : null);
      }
      if (!loadingOlder && typeof data.totalUnread === "number" && unreadMessagesCount === before.unreadMessagesCount) {
        setUnreadMessagesCount(data.totalUnread);
      }
      setConversations(mergeConversationPage(current, list, before.conversations, loadingOlder ? "older" : request));
      if (loadingOlder) setOlderChats("idle");
      if (request !== "initial") return;

      const targetParamId = deepLinkedConversationIdRef.current;
      const hasNavigationChanged = () =>
        navigationEpochRef.current !== navEpoch ||
        deepLinkedConversationIdRef.current !== targetParamId;
      const isTargetStillActive = () =>
        Boolean(targetParamId) &&
        deepLinkedConversationIdRef.current === targetParamId &&
        useInboxStore.getState().selectedConversationId === targetParamId;

      // Handle deep linked conversation
      if (targetParamId) {
        const inList = list.find((c) => c.id === targetParamId);
        if (inList) {
          if (isTargetStillActive()) {
            setSelectedConversationId(targetParamId);
            setCurrentPendingConversation(null);
          }
        } else {
          // Fetch single conversation details so user can start chatting
          try {
            const singleRes = await fetch(
              `${API_URL}/api/conversations/${targetParamId}`,
              {
                method: "GET",
                credentials: "include",
              }
            );

            // ── Session guard ─────────────────────────────────────────────
            if (useAuthStore.getState().sessionGeneration !== gen) return;

            if (singleRes.ok) {
              const singleData = await singleRes.json();

              // ── Session guard ───────────────────────────────────────────
              if (useAuthStore.getState().sessionGeneration !== gen) return;

              if (singleData.conversation) {
                const stillActive = isTargetStillActive();

                if (singleData.conversation.lastMessage) {
                  upsertConversation(singleData.conversation);
                  if (stillActive) {
                    setCurrentPendingConversation(null);
                  }
                } else if (stillActive) {
                  // Keep empty conversation out of list, but active in message panel
                  setCurrentPendingConversation(singleData.conversation);
                }

                if (stillActive) {
                  setSelectedConversationId(targetParamId);
                }
              }
            } else if (isTargetStillActive()) {
              setSelectedConversationId(
                list.length > 0 && typeof window !== "undefined" && window.innerWidth >= 768
                  ? list[0].id
                  : null
              );
              setCurrentPendingConversation(null);
            }
          } catch {
            if (useAuthStore.getState().sessionGeneration !== gen) return;
            if (isTargetStillActive()) {
              setSelectedConversationId(
                list.length > 0 && typeof window !== "undefined" && window.innerWidth >= 768
                  ? list[0].id
                  : null
              );
              setCurrentPendingConversation(null);
            }
          }
        }
      } else if (!hasNavigationChanged()) {
        if (list.length > 0 && typeof window !== "undefined" && window.innerWidth >= 768) {
          setSelectedConversationId(
            currentSelectedId && list.some((c) => c.id === currentSelectedId)
              ? currentSelectedId
              : list[0].id
          );
          setCurrentPendingConversation(null);
        } else if (typeof window !== "undefined" && window.innerWidth < 768 && !currentSelectedId) {
          setSelectedConversationId(null);
          setCurrentPendingConversation(null);
        }
      }
    } catch (err: unknown) {
      if (useAuthStore.getState().sessionGeneration !== gen) return;
      if (loadingOlder) {
        setOlderChats("failed");
        return;
      }
      if (request === "refresh") {
        console.warn("Could not refresh the inbox", err);
        return;
      }
      const errMsg = err instanceof Error ? err.message : "Error loading chats";
      setError(errMsg);
    } finally {
      if (request === "initial" && useAuthStore.getState().sessionGeneration === gen) {
        setIsLoadingConversations(false);
      }
    }
  }, [
    setConversations,
    setIsLoadingConversations,
    setSelectedConversationId,
    setCurrentPendingConversation,
    setUnreadMessagesCount,
    upsertConversation,
  ]);

  React.useEffect(() => {
    let isMounted = true;

    async function init() {
      await Promise.resolve();
      if (!isMounted) return;

      if (!isAuthLoading) {
        if (isAuthenticated) {
          setIsLoadingConversations(true);
          await fetchConversations("initial");
        } else {
          setIsLoadingConversations(false);
        }
      }
    }

    init();

    return () => {
      isMounted = false;
    };
  }, [isAuthLoading, isAuthenticated, fetchConversations, setIsLoadingConversations]);

  const connectedBefore = React.useRef(false);
  React.useEffect(() => {
    if (!isAuthenticated) connectedBefore.current = false;
    else if (isConnected) {
      if (connectedBefore.current) void fetchConversations("refresh");
      connectedBefore.current = true;
    }
  }, [isAuthenticated, isConnected, fetchConversations]);

  // 2b. Synchronize active selection when URL deep link changes (one-way: URL -> store)
  React.useEffect(() => {
    if (prevDeepLinkedIdRef.current !== deepLinkedConversationId) {
      prevDeepLinkedIdRef.current = deepLinkedConversationId;
      navigationEpochRef.current += 1;
    }

    const currentSelectedId = useInboxStore.getState().selectedConversationId;

    if (deepLinkedConversationId) {
      if (currentSelectedId !== deepLinkedConversationId) {
        setSelectedConversationId(deepLinkedConversationId);
        setCurrentPendingConversation(null);
      }
    } else {
      pushedHistoryFromListRef.current = false;
      // URL has no conversation query param (e.g. user navigated back to /conversations)
      // On mobile screens, deselect so the conversation list is visible
      if (typeof window !== "undefined" && window.innerWidth < 768 && currentSelectedId) {
        setSelectedConversationId(null);
        setCurrentPendingConversation(null);
      }
    }
  }, [deepLinkedConversationId, setSelectedConversationId, setCurrentPendingConversation]);

  // Load the conversation before acknowledging any of its messages.
  React.useEffect(() => {
    let isMounted = true;

    async function fetchMessages() {
      if (!selectedConversationId) {
        resetActiveChat();
        setSubmissionError(null);
        return;
      }

      setEditingMessage(null);
      setSubmissionError(null);

      await Promise.resolve();
      if (!isMounted) return;

      try {
        setIsLoadingMessages(true);
        setError(null);

        const res = await fetch(
          `${API_URL}/api/conversations/${selectedConversationId}/messages?limit=50`,
          {
            method: "GET",
            credentials: "include",
          }
        );

        if (!res.ok) {
          throw new Error("Failed to load messages");
        }

        const data = await res.json();
        if (!Array.isArray(data.messages)) throw new Error("Failed to load messages");
        const loadedMessages: MessageData[] = data.messages;

        if (isMounted && useInboxStore.getState().selectedConversationId === selectedConversationId) {
          // Keep live messages that arrived after the server took its snapshot.
          const lastSequence = loadedMessages.at(-1)?.sequence ?? 0;
          const arrived = useInboxStore.getState().messages.filter(
            m => m.conversationId === selectedConversationId && m.sequence > lastSequence
          );
          setMessages([...loadedMessages, ...arrived]);
          loadedChat.current = selectedConversationId;
          setMessagesPagination(
            typeof data.pagination?.nextCursor === "number"
              ? data.pagination.nextCursor
              : null,
            Boolean(data.pagination?.hasMore)
          );

          // Capture read sequence info from API response
          if (typeof data.peerLastReadSequence === "number") {
            setPeerLastReadSequence(data.peerLastReadSequence);
          }
          if (typeof data.userLastReadSequence === "number") {
            setInitialUserLastReadSequence(data.userLastReadSequence);
          }
        }
      } catch (err: unknown) {
        if (isMounted) {
          const errMsg =
            err instanceof Error ? err.message : "Error loading messages";
          setError(errMsg);
        }
      } finally {
        if (isMounted) {
          setIsLoadingMessages(false);
        }
      }
    }

    fetchMessages();

    return () => {
      isMounted = false;
      loadedChat.current = null;
    };
  }, [
    selectedConversationId,
    resetActiveChat,
    setMessages,
    setMessagesPagination,
    setEditingMessage,
    setIsLoadingMessages,
    setPeerLastReadSequence,
    setInitialUserLastReadSequence,
  ]);

  // 4b. Real-time WebSocket Listeners for incoming messages and read receipts
  React.useEffect(() => {
    const unsubNewMessage = subscribe("message:new", (raw: unknown) => {
      const newMsg = raw as MessageData & { conversationId: string };
      if (!newMsg || !newMsg.conversationId) return;

      if (newMsg.senderId !== currentUserId) {
        clearPeerTyping(newMsg.conversationId);
      }

      const inbox = useInboxStore.getState();
      const item = inbox.conversations.find(c => c.id === newMsg.conversationId);
      if (newMsg.conversationId === inbox.selectedConversationId) appendMessage(newMsg);
      if (item?.lastMessage && item.lastMessage.sequence >= newMsg.sequence) return;
      setUnreadMessagesCount((prev) => prev + 1);
      if (!item) {
        void fetchConversations("refresh");
        return;
      }

      upsertConversation({
        ...item,
        unreadCount: item.unreadCount + 1,
        lastMessage: {
          id: newMsg.id,
          content: newMsg.content,
          imageUrl: newMsg.imageUrl ?? null,
          senderId: newMsg.senderId,
          sequence: newMsg.sequence,
          version: newMsg.version,
          createdAt: newMsg.createdAt,
        },
      });
    });

    const unsubEditedMessage = subscribe("message:edited", (raw: unknown) => {
      const editedMsg = raw as MessageData & { conversationId: string };
      if (!editedMsg || !editedMsg.id || !editedMsg.conversationId) return;

      if (editedMsg.conversationId === selectedConversationId) {
        updateMessage(editedMsg);
      }

      updateConversationLastMessage(editedMsg.conversationId, editedMsg);
    });

    // Listener for read receipts
    const unsubReadReceipt = subscribe("conversation:read", (raw: unknown) => {
      const data = raw as { conversationId: string; lastReadSequence: number };
      if (!data || !data.conversationId) return;

      // Update peer's read sequence for live read receipt checkmarks
      if (data.conversationId === selectedConversationId) {
        setPeerLastReadSequence(data.lastReadSequence);
      }
    });

    const unsubTypingStart = subscribe("typing:start", (raw: unknown) => {
      const data = raw as { conversationId?: string; userId?: string };
      if (!data?.conversationId) return;
      if (currentUserId && data.userId === currentUserId) return;
      markPeerTyping(data.conversationId);
    });

    const unsubTypingStop = subscribe("typing:stop", (raw: unknown) => {
      const data = raw as { conversationId?: string; userId?: string };
      if (!data?.conversationId) return;
      if (currentUserId && data.userId === currentUserId) return;
      clearPeerTyping(data.conversationId);
    });

    const unsubListingStatus = subscribe("listing:status", (raw: unknown) => {
      const data = raw as { listingId?: string; status?: string; updatedAt?: string };
      if (!data?.listingId || !data?.status) return;
      updateListingStatus(data.listingId, data.status, data.updatedAt);
    });

    return () => {
      unsubNewMessage();
      unsubEditedMessage();
      unsubReadReceipt();
      unsubTypingStart();
      unsubTypingStop();
      unsubListingStatus();
    };
  }, [
    currentUserId,
    selectedConversationId,
    subscribe,
    fetchConversations,
    setUnreadMessagesCount,
    appendMessage,
    updateMessage,
    updateConversationLastMessage,
    upsertConversation,
    updateListingStatus,
    setPeerLastReadSequence,
    markPeerTyping,
    clearPeerTyping,
  ]);

  // 5. Send message
  const handleSendMessage = async (
    content: string,
    replyToId?: string,
    imageFile?: File | null
  ): Promise<boolean> => {
    const targetConversationId = selectedConversationId;
    if (!targetConversationId) return false;

    try {
      setIsSendingMessage(true);
      setSubmissionError(null);

      let res: Response;
      if (imageFile) {
        const formData = new FormData();
        formData.append("image", imageFile);
        if (content) formData.append("content", content);
        if (replyToId) formData.append("replyToId", replyToId);

        res = await fetch(
          `${API_URL}/api/conversations/${targetConversationId}/messages`,
          {
            method: "POST",
            credentials: "include",
            body: formData,
          }
        );
      } else {
        res = await fetch(
          `${API_URL}/api/conversations/${targetConversationId}/messages`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify(replyToId ? { content, replyToId } : { content }),
          }
        );
      }

      let data: Record<string, unknown> | null = null;
      try {
        data = (await res.json()) as Record<string, unknown>;
      } catch {
        // Non-JSON response (e.g. 502/504 HTML error page)
      }

      if (!res.ok) {
        const errorMsg =
          (data && typeof data.message === "string" ? data.message : null) ||
          `Failed to send message (${res.status})`;
        throw new Error(errorMsg);
      }

      const newMsg = (data?.message || data) as MessageData;
      if (!newMsg || !newMsg.id) {
        throw new Error("Invalid message response from server");
      }

      // Optimistic append to messages with deduplication
      if (useInboxStore.getState().selectedConversationId === targetConversationId) {
        appendMessage(newMsg);
      }

      // Update lastMessage and bump conversation to top of list
      const item =
        useInboxStore.getState().conversations.find((c) => c.id === targetConversationId) ||
        (currentPendingConversation?.id === targetConversationId
          ? currentPendingConversation
          : null);
      if (item) {
        const updatedItem: ConversationItemData = {
          ...item,
          lastMessage: {
            id: newMsg.id,
            content: newMsg.content,
            imageUrl: newMsg.imageUrl ?? null,
            senderId: newMsg.senderId,
            sequence: newMsg.sequence,
            version: newMsg.version,
            createdAt: newMsg.createdAt,
          },
        };
        upsertConversation(updatedItem);
      }
      setCurrentPendingConversation(null);
      if (replyToId && useInboxStore.getState().replyingToMessage?.id === replyToId) {
        setReplyingToMessage(null);
      }
      return true;
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "Error sending message";
      if (useInboxStore.getState().selectedConversationId === targetConversationId) {
        setSubmissionError(errMsg);
      }
      return false;
    } finally {
      setIsSendingMessage(false);
    }
  };

  // 5b. Edit message
  const handleEditMessage = async (messageId: string, content: string): Promise<boolean> => {
    const targetConversationId = selectedConversationId;
    if (!targetConversationId) return false;

    try {
      setIsSendingMessage(true);
      setSubmissionError(null);

      const res = await fetch(
        `${API_URL}/api/conversations/${targetConversationId}/messages/${messageId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ content }),
        }
      );

      let data: Record<string, unknown> | null = null;
      try {
        data = (await res.json()) as Record<string, unknown>;
      } catch {
        // Non-JSON response
      }

      if (!res.ok) {
        const errorMsg =
          (data && typeof data.message === "string" ? data.message : null) ||
          `Failed to edit message (${res.status})`;
        throw new Error(errorMsg);
      }

      const updatedMsg = (data?.message || data) as MessageData;
      if (!updatedMsg || !updatedMsg.id) {
        throw new Error("Invalid message response from server");
      }

      if (useInboxStore.getState().selectedConversationId === targetConversationId) {
        updateMessage(updatedMsg);
        if (useInboxStore.getState().editingMessage?.id === messageId) {
          setEditingMessage(null);
        }
      }
      updateConversationLastMessage(targetConversationId, updatedMsg);
      return true;
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : "Error editing message";
      if (useInboxStore.getState().selectedConversationId === targetConversationId) {
        setSubmissionError(errMsg);
      }
      return false;
    } finally {
      setIsSendingMessage(false);
    }
  };

  // 5c. Load older messages until a quoted target message is loaded
  const handleLoadMessageHistory = React.useCallback(
    async (targetMessageId: string): Promise<boolean> => {
      const targetConversationId = useInboxStore.getState().selectedConversationId;
      if (!targetConversationId) return false;

      if (useInboxStore.getState().messages.some((m) => m.id === targetMessageId)) {
        return true;
      }

      const gen = useAuthStore.getState().sessionGeneration;
      const navEpoch = navigationEpochRef.current;
      let nextCursor = useInboxStore.getState().messagesNextCursor;
      let hasMore = useInboxStore.getState().hasMoreMessages;

      while (hasMore && nextCursor !== null) {
        if (
          useAuthStore.getState().sessionGeneration !== gen ||
          navigationEpochRef.current !== navEpoch ||
          useInboxStore.getState().selectedConversationId !== targetConversationId
        ) {
          return false;
        }

        const res = await fetch(
          `${API_URL}/api/conversations/${targetConversationId}/messages?limit=50&cursor=${nextCursor}`,
          {
            method: "GET",
            credentials: "include",
          }
        );

        if (!res.ok) {
          throw new Error("Failed to load earlier messages");
        }

        const data = await res.json();

        if (
          useAuthStore.getState().sessionGeneration !== gen ||
          navigationEpochRef.current !== navEpoch ||
          useInboxStore.getState().selectedConversationId !== targetConversationId
        ) {
          return false;
        }

        const older: MessageData[] = Array.isArray(data.messages) ? data.messages : [];
        prependMessages(older);

        const nextPaginationCursor: number | null =
          typeof data.pagination?.nextCursor === "number" ? data.pagination.nextCursor : null;
        const nextHasMore = Boolean(data.pagination?.hasMore);
        setMessagesPagination(nextPaginationCursor, nextHasMore);

        if (older.some((m) => m.id === targetMessageId)) {
          return true;
        }

        if (nextPaginationCursor === null || nextPaginationCursor >= nextCursor) {
          break;
        }
        nextCursor = nextPaginationCursor;
        hasMore = nextHasMore;
      }

      return false;
    },
    [prependMessages, setMessagesPagination]
  );

  // Currently selected conversation object
  const activeConversation = React.useMemo(() => {
    if (!selectedConversationId) return null;
    const found = conversations.find((c) => c.id === selectedConversationId);
    if (found) return found;
    if (currentPendingConversation?.id === selectedConversationId) {
      return currentPendingConversation;
    }
    return null;
  }, [conversations, selectedConversationId, currentPendingConversation]);

  const unread = activeConversation?.unreadCount ?? 0;
  const lastSequence = messages.at(-1)?.sequence ?? 0;

  React.useEffect(() => {
    if (!selectedConversationId || !unread || !lastSequence || isLoadingMessages || isLoadingConversations ||
        loadedChat.current !== selectedConversationId) return;

    const gen = useAuthStore.getState().sessionGeneration;
    const id = selectedConversationId;
    async function acknowledge() {
      try {
        await fetchApiJson(`${API_URL}/api/conversations/${id}/read`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lastReadSequence: lastSequence }),
        });
        if (gen === useAuthStore.getState().sessionGeneration) confirmRead(id, lastSequence);
      } catch {
        const chat = useInboxStore.getState().conversations.find(c => c.id === id);
        if (gen === useAuthStore.getState().sessionGeneration && chat?.unreadCount &&
            chat.lastMessage?.sequence === lastSequence) {
          toast.error("Couldn’t mark messages as read. Reopen the chat to retry.");
        }
      }
    }
    void acknowledge();
  }, [selectedConversationId, unread, lastSequence, isLoadingMessages, isLoadingConversations, confirmRead]);

  // Auth loading gate
  if (isAuthLoading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center py-20 px-4">
        <Loader2 className="w-8 h-8 text-brand-500 animate-spin mb-4" />
        <p className="text-sm font-medium text-charcoal-600">
          Checking campus authorization...
        </p>
      </div>
    );
  }

  // Unauthenticated prompt
  if (!isAuthenticated) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center py-16 px-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 border border-charcoal-200/80 shadow-xl text-center space-y-6">
          <div className="w-16 h-16 rounded-2xl bg-brand-50 border border-brand-100 flex items-center justify-center mx-auto text-brand-500">
            <LogIn className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-black text-charcoal-900 font-jakarta">
              Sign In to View Messages
            </h1>
            <p className="text-sm text-charcoal-500 leading-relaxed">
              Log in with your verified campus email to discuss listings, agree on prices, and coordinate meetups.
            </p>
          </div>
          <button
            type="button"
            onClick={() => router.push("/login?redirect=/conversations")}
            className="w-full py-3 px-5 rounded-xl font-bold text-sm bg-brand-500 hover:bg-brand-600 text-white shadow-md shadow-brand-500/25 transition-all cursor-pointer"
          >
            Sign In to Continue
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="h-[calc(100dvh-4rem-5rem)] md:h-[calc(100dvh-4rem)] bg-canvas p-0 md:p-4 lg:p-6 flex flex-col overflow-hidden">
      <div className="max-w-7xl w-full mx-auto flex-1 flex md:rounded-3xl md:border md:border-charcoal-200/80 md:shadow-xs bg-white overflow-hidden">
        {/* 1. Left Sidebar: Conversation List */}
        <div
          className={cn(
            "w-full md:w-80 lg:w-96 flex-col shrink-0 h-full",
            selectedConversationId ? "hidden md:flex" : "flex"
          )}
        >
          <ConversationList
            conversations={conversations}
            selectedId={selectedConversationId}
            typingConversations={typingConversations}
            onSelect={(id) => {
              const isQueryFreeInboxList =
                !deepLinkedConversationId && searchParams.toString() === "";
              navigationEpochRef.current += 1;
              setSelectedConversationId(id);
              setCurrentPendingConversation(null);
              if (isQueryFreeInboxList) {
                pushedHistoryFromListRef.current = true;
                router.push(`/conversations?conversationId=${id}`);
              } else {
                router.replace(`/conversations?conversationId=${id}`);
              }
            }}
            isLoading={isLoadingConversations}
            onLoadMore={nextChatCursor ? () => void fetchConversations({ cursor: nextChatCursor }) : undefined}
            isLoadingMore={olderChats === "loading"}
            loadMoreFailed={olderChats === "failed"}
          />
        </div>

        {/* 2. Right Pane: Active Message Thread */}
        <div
          className={cn(
            "flex-col overflow-hidden",
            selectedConversationId
              ? "fixed inset-x-0 top-16 bottom-0 z-40 bg-white flex md:static md:z-auto md:flex-1 md:h-full"
              : "hidden md:flex md:flex-1 md:h-full"
          )}
        >
          <MessagePanel
            conversation={activeConversation}
            messages={messages}
            currentUserId={currentUserId}
            isLoadingMessages={isLoadingMessages}
            isSending={isSendingMessage}
            onSendMessage={handleSendMessage}
            onEditMessage={handleEditMessage}
            editingMessage={editingMessage}
            onStartEdit={(msg) => {
              setSubmissionError(null);
              setEditingMessage(msg);
            }}
            onCancelEdit={() => {
              setSubmissionError(null);
              setEditingMessage(null);
            }}
            replyingToMessage={replyingToMessage}
            onStartReply={(msg) => {
              setSubmissionError(null);
              setReplyingToMessage(msg);
            }}
            onCancelReply={() => {
              setSubmissionError(null);
              setReplyingToMessage(null);
            }}
            onListingStatusChange={updateListingStatus}
            onLoadMessageHistory={handleLoadMessageHistory}
            onBack={() => {
              navigationEpochRef.current += 1;
              setSelectedConversationId(null);
              setCurrentPendingConversation(null);
              if (pushedHistoryFromListRef.current) {
                pushedHistoryFromListRef.current = false;
                router.back();
              } else {
                router.replace("/conversations");
              }
            }}
            error={error}
            submissionError={submissionError}
            onDismissSubmissionError={() => setSubmissionError(null)}
            isConnected={isConnected}
            isPeerTyping={Boolean(selectedConversationId && typingConversations[selectedConversationId])}
            onTypingChange={handleTypingChange}
            peerLastReadSequence={peerLastReadSequence}
            initialUserLastReadSequence={initialUserLastReadSequence}
          />
        </div>
      </div>
    </div>
  );
}

export default function ConversationsPage() {
  return (
    <React.Suspense
      fallback={
        <div className="min-h-[70vh] flex flex-col items-center justify-center py-20 px-4">
          <Loader2 className="w-8 h-8 text-brand-500 animate-spin mb-4" />
          <p className="text-sm font-medium text-charcoal-600">
            Loading conversations...
          </p>
        </div>
      }
    >
      <ConversationsContent />
    </React.Suspense>
  );
}
