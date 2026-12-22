import type { WebSocket } from "ws";

const userSockets = new Map<string, Set<WebSocket>>();
const MAX_SOCKETS_PER_USER = 5;
const MAX_REVOCATION_TRACK_SIZE = 10_000;
const userRevocationSeq = new Map<string, number>();

export function getUserRevocationSeq(userId: string): number {
    return userRevocationSeq.get(userId) ?? 0;
}

function bumpUserRevocationSeq(userId: string): void {
    const next = (userRevocationSeq.get(userId) ?? 0) + 1;
    if (!userRevocationSeq.has(userId) && userRevocationSeq.size >= MAX_REVOCATION_TRACK_SIZE) {
        const oldestKey = userRevocationSeq.keys().next().value;
        if (oldestKey !== undefined) {
            userRevocationSeq.delete(oldestKey);
        }
    }
    userRevocationSeq.set(userId, next);
}

export function addUserSocket(userId: string, socket: WebSocket) {
    let sockets = userSockets.get(userId);

    if (!sockets) {
        sockets = new Set();
        userSockets.set(userId, sockets);
    }

    while (sockets.size >= MAX_SOCKETS_PER_USER) {
        const oldestSocket = sockets.values().next().value;
        if (!oldestSocket) break;
        sockets.delete(oldestSocket);
        try {
            if (oldestSocket.readyState === oldestSocket.OPEN || oldestSocket.readyState === oldestSocket.CONNECTING) {
                oldestSocket.close(1008, "Too many active connections");
            }
        } catch {
            try {
                oldestSocket.terminate();
            } catch {
                // ignore termination errors
            }
        }
    }

    sockets.add(socket);
}

export function removeUserSocket(userId: string, socket: WebSocket) {
    const sockets = userSockets.get(userId);

    if (!sockets) {
        return;
    }

    sockets.delete(socket);

    if (sockets.size == 0) {
        userSockets.delete(userId);
    }
}

export function getUserSockets(userId: string) {
    return userSockets.get(userId);
}

export function sendToUser(userId: string, data: unknown) {
    const sockets = getUserSockets(userId);

    if (!sockets) {
        return;
    }

    const message = JSON.stringify(data);

    for (const socket of sockets) {
        if (socket.readyState === socket.OPEN) {
            socket.send(message);
        }
    }
}

export function disconnectUserSockets(
    userId: string,
    code = 1008,
    reason = "Session revoked"
) {
    // Bump epoch BEFORE sweeping so any in-flight WS handshake reading a stale DB snapshot refuses admission
    bumpUserRevocationSeq(userId);

    const sockets = userSockets.get(userId);
    if (!sockets) {
        return;
    }

    userSockets.delete(userId);

    for (const socket of sockets) {
        try {
            if (socket.readyState === socket.OPEN || socket.readyState === socket.CONNECTING) {
                socket.close(code, reason);
            }
        } catch {
            try {
                socket.terminate();
            } catch {
                // ignore termination errors
            }
        }
    }
}