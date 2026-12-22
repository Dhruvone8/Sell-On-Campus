import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "http";
import { verifyAccessToken } from "../lib/auth/tokens.js";
import { getAccessTokenFromCookie } from "./websocket.auth.js";
import {
    addUserSocket,
    getUserRevocationSeq,
    removeUserSocket,
    sendToUser,
} from "./websocket.manager.js";
import { isAllowedOrigin } from "../utils/origin.util.js";
import { isProduction } from "../config/env.js";
import { prisma } from "../lib/prisma.js";

interface AliveWebSocket extends WebSocket {
    isAlive: boolean;
}

let wssInstance: WebSocketServer | null = null;

const MAX_PARTICIPANT_CACHE_SIZE = 2000;
const TYPING_START_RATE_LIMIT_MS = 500;
const TYPING_BUCKET_CAPACITY = 10;
const TYPING_BUCKET_REFILL_PER_SEC = 4;
const MAX_WS_PAYLOAD_BYTES = 1024;

// ponytail: in-memory cache assumes buyerId/sellerId are immutable and single WS node; swap for Redis if horizontally scaled
const conversationParticipantsCache = new Map<string, { buyerId: string; sellerId: string }>();

async function getConversationParticipants(conversationId: string) {
    const cached = conversationParticipantsCache.get(conversationId);
    if (cached) return cached;

    const conversation = await prisma.conversation.findUnique({
        where: { id: conversationId },
        select: { buyerId: true, sellerId: true },
    });

    if (!conversation) return null;

    if (conversationParticipantsCache.size >= MAX_PARTICIPANT_CACHE_SIZE) {
        const oldestKey = conversationParticipantsCache.keys().next().value;
        if (oldestKey) conversationParticipantsCache.delete(oldestKey);
    }

    conversationParticipantsCache.set(conversationId, conversation);
    return conversation;
}

export function initializeWebSocketServer(server: Server) {
    const wss = new WebSocketServer({ server, maxPayload: MAX_WS_PAYLOAD_BYTES });
    wssInstance = wss;

    wss.on("connection", async (socket: AliveWebSocket, request) => {
        socket.isAlive = true;

        socket.on("error", (error) => {
            console.error("WebSocket Error: ", error);
        });

        socket.on("pong", () => {
            socket.isAlive = true;
        });

        try {
            const origin = request.headers.origin;

            // Prevent Cross-Site WebSocket Hijacking (CSWSH)
            if (origin && !isAllowedOrigin(origin)) {
                console.warn(`[WebSocket] Blocked connection from unauthorized origin: ${origin}`);
                socket.close(1008, "Origin not allowed");
                return;
            }

            // In production, require origin header from web clients
            if (isProduction && !origin) {
                console.warn("[WebSocket] Blocked connection with missing Origin header in production");
                socket.close(1008, "Origin header required");
                return;
            }

            const accessToken = getAccessTokenFromCookie(request.headers.cookie);

            if (!accessToken) {
                socket.close(1008, "Authentication Required");
                return;
            }

            const { payload } = await verifyAccessToken(accessToken);

            if (payload.type !== "access" || typeof payload.sub !== "string" || typeof payload.tv !== "number") {
                socket.close(1008, "Invalid Access Token");
                return;
            }

            const userId = payload.sub;
            const revocationSeqBeforeAuth = getUserRevocationSeq(userId);

            // Verify user status and tokenVersion in database (block banned/suspended/revoked accounts)
            const user = await prisma.user.findUnique({
                where: { id: userId },
                select: { status: true, tokenVersion: true }
            });

            if (!user || user.status !== "ACTIVE" || user.tokenVersion !== payload.tv) {
                socket.close(1008, "Account suspended or session revoked");
                return;
            }

            // Fence against concurrent password reset / moderation completing during the DB lookup above
            if (getUserRevocationSeq(userId) !== revocationSeqBeforeAuth) {
                socket.close(1008, "Account suspended or session revoked");
                return;
            }

            if (socket.readyState !== WebSocket.OPEN) {
                return;
            }

            console.log("WebSocket Authenticated: ", userId);

            addUserSocket(userId, socket);

            // Per-socket token bucket bounds overall DB/relay work (including typing:stop for invalid IDs)
            let typingTokens = TYPING_BUCKET_CAPACITY;
            let lastBucketRefillAt = Date.now();
            const lastTypingStartByConversation = new Map<string, number>();

            socket.on("message", async (raw) => {
                try {
                    const buffer = Array.isArray(raw)
                        ? Buffer.concat(raw)
                        : Buffer.isBuffer(raw)
                            ? raw
                            : Buffer.from(raw);

                    if (buffer.byteLength > MAX_WS_PAYLOAD_BYTES) return;

                    let parsed: unknown;
                    try {
                        parsed = JSON.parse(buffer.toString("utf-8"));
                    } catch {
                        return;
                    }

                    if (!parsed || typeof parsed !== "object") return;
                    const { type, data } = parsed as { type?: unknown; data?: unknown };
                    if (type !== "typing:start" && type !== "typing:stop") return;
                    if (!data || typeof data !== "object") return;

                    const { conversationId } = data as { conversationId?: unknown };
                    if (typeof conversationId !== "string" || !conversationId || conversationId.length > 128) {
                        return;
                    }

                    const now = Date.now();
                    const elapsedSec = (now - lastBucketRefillAt) / 1000;
                    if (elapsedSec > 0) {
                        typingTokens = Math.min(
                            TYPING_BUCKET_CAPACITY,
                            typingTokens + elapsedSec * TYPING_BUCKET_REFILL_PER_SEC
                        );
                        lastBucketRefillAt = now;
                    }

                    if (typingTokens < 1) return;

                    // Throttle repeated typing:start refreshes per conversation; clear on typing:stop so new sessions start immediately
                    if (type === "typing:start") {
                        const lastStartAt = lastTypingStartByConversation.get(conversationId);
                        if (lastStartAt !== undefined && now - lastStartAt < TYPING_START_RATE_LIMIT_MS) {
                            return;
                        }
                        typingTokens -= 1;
                        if (lastTypingStartByConversation.size >= 50 && !lastTypingStartByConversation.has(conversationId)) {
                            const oldestConv = lastTypingStartByConversation.keys().next().value;
                            if (oldestConv) lastTypingStartByConversation.delete(oldestConv);
                        }
                        lastTypingStartByConversation.set(conversationId, now);
                    } else {
                        typingTokens -= 1;
                        lastTypingStartByConversation.delete(conversationId);
                    }

                    const participants = await getConversationParticipants(conversationId);
                    if (!participants) return;

                    if (participants.buyerId !== userId && participants.sellerId !== userId) {
                        return;
                    }

                    const peerId = participants.buyerId === userId ? participants.sellerId : participants.buyerId;
                    sendToUser(peerId, {
                        type,
                        data: { conversationId, userId },
                    });
                } catch (err) {
                    console.error("[WebSocket] Error handling incoming message:", err);
                }
            });

            socket.on("close", () => {
                removeUserSocket(userId, socket);
                console.log("WebSocket Client Disconnected: ", userId);
            });
        } catch (error) {
            console.error("WebSocket auth error:", error);
            socket.close(1008, "Invalid Access Token");
        }
    });

    const heartBeatInterval = setInterval(() => {
        wss.clients.forEach((client) => {
            const socket = client as AliveWebSocket;

            if (!socket.isAlive) {
                socket.terminate();
                return;
            }

            socket.isAlive = false;
            socket.ping();
        })
    }, 30000)

    wss.on("close", () => {
        clearInterval(heartBeatInterval);
        wssInstance = null;
    });

    return wss;
}

export async function closeWebSocketServer(timeoutMs = 2000): Promise<void> {
    if (!wssInstance) return;

    const wss = wssInstance;

    return new Promise<void>((resolve) => {
        let isDone = false;
        const done = () => {
            if (!isDone) {
                isDone = true;
                resolve();
            }
        };

        // Fallback timer: terminate any client sockets still hanging after timeout
        const forceTimer = setTimeout(() => {
            for (const client of wss.clients) {
                if (client.readyState !== WebSocket.CLOSED) {
                    try {
                        client.terminate();
                    } catch {
                        // ignore termination errors
                    }
                }
            }
            done();
        }, timeoutMs);
        forceTimer.unref();

        // Send standard 1001 "Going Away" close code to all active clients
        for (const client of wss.clients) {
            try {
                if (client.readyState === WebSocket.OPEN) {
                    client.close(1001, "Server shutting down");
                }
            } catch {
                try {
                    client.terminate();
                } catch {
                    // ignore
                }
            }
        }

        wss.close((err) => {
            clearTimeout(forceTimer);
            if (err) {
                console.error("[WebSocket] Error closing WebSocket server:", err);
            } else {
                console.log("[WebSocket] WebSocket server closed.");
            }
            done();
        });
    });
}
