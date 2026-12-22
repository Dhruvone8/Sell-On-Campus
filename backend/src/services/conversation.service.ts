import { prisma } from "../lib/prisma.js";
import { Prisma } from "../generated/prisma/client.js";
import { AppError } from "../lib/error.js";
import { sendToUser } from "../websocket/websocket.manager.js";
import { sendPushNotification } from "./push.service.js";
import { uploadImage, deleteImage } from "./cloudinary.service.js";
import {
    getUnreadReminderDedupeKey,
    UNREAD_REMINDER_COOLDOWN_MS,
    UNREAD_REMINDER_DELAY_MS,
} from "./email/email.service.js";

const EDIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

function encodeConversationCursor(updatedAt: Date, id: string) {
    return Buffer.from(
        JSON.stringify({
            updatedAt: updatedAt.toISOString(),
            id,
        }),
    ).toString("base64url");
}

function decodeConversationCursor(cursor: string) {
    try {
        const decoded = JSON.parse(
            Buffer.from(cursor, "base64url").toString("utf-8"),
        );

        if (typeof decoded.updatedAt !== "string" || typeof decoded.id !== "string") {
            throw new Error();
        }

        const updatedAt = new Date(decoded.updatedAt);

        if (Number.isNaN(updatedAt.getTime())) {
            throw new Error();
        }

        return {
            updatedAt,
            id: decoded.id,
        };
    } catch {
        throw new AppError("Invalid conversation cursor", 400);
    }
}

export async function createConversation(listingId: string, buyerId: string) {
    const listing = await prisma.listing.findUnique({
        where: {
            id: listingId
        },
        select: {
            id: true,
            sellerId: true,
            status: true,
        },
    });

    if (!listing) throw new AppError("Listing Not Found", 404);

    if (listing.sellerId == buyerId) {
        throw new AppError("You cannot start a conversation with yourself", 400);
    }

    if (listing.status === "SOLD") {
        throw new AppError("This listing is already sold", 400);
    }

    if (listing.status === "REMOVED_BY_ADMIN") {
        throw new AppError("This listing is no longer available", 400);
    }

    const existingConversation = await prisma.conversation.findUnique({
        where: {
            listingId_buyerId_sellerId: {
                listingId,
                buyerId,
                sellerId: listing.sellerId,
            },
        },
    });

    if (existingConversation) {
        return existingConversation;
    }

    try {
        return await prisma.conversation.create({
            data: {
                listingId,
                buyerId,
                sellerId: listing.sellerId,

                participants: {
                    create: [
                        { userId: buyerId },
                        { userId: listing.sellerId },
                    ],
                },
            },
        });
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            const existing = await prisma.conversation.findUnique({
                where: {
                    listingId_buyerId_sellerId: {
                        listingId,
                        buyerId,
                        sellerId: listing.sellerId,
                    },
                },
            });
            if (existing) return existing;
        }
        throw error;
    }
}

const MESSAGE_REPLY_SELECT = {
    id: true,
    content: true,
    imageUrl: true,
    senderId: true,
    sequence: true,
    editedAt: true,
    version: true,
} as const;

const MESSAGE_SELECT = {
    id: true,
    content: true,
    imageUrl: true,
    conversationId: true,
    senderId: true,
    sequence: true,
    editedAt: true,
    version: true,
    replyToId: true,
    createdAt: true,
    replyTo: { select: MESSAGE_REPLY_SELECT },
} as const;

export async function createMessage(
    conversationId: string,
    senderId: string,
    content: string,
    replyToId?: string,
    imageFile?: Express.Multer.File
) {
    if (!content && !imageFile) {
        throw new AppError("Message content or image is required", 400);
    }

    const conversation = await prisma.conversation.findUnique({
        where: {
            id: conversationId,
        },
        select: {
            id: true,
            buyerId: true,
            sellerId: true,
            listing: {
                select: {
                    title: true,
                }
            },
            buyer: {
                select: {
                    id: true,
                    name: true,
                },
            },
            seller: {
                select: {
                    id: true,
                    name: true,
                }
            }
        },
    });

    if (!conversation) {
        throw new AppError("Conversation Not Found", 404);
    }

    const isParticipant = conversation.buyerId === senderId || conversation.sellerId === senderId;

    if (!isParticipant) {
        throw new AppError("You are not a participant in this conversation", 403)
    }

    if (replyToId) {
        const quotedMessage = await prisma.message.findFirst({
            where: { id: replyToId, conversationId: conversation.id },
            select: { id: true },
        });
        if (!quotedMessage) {
            throw new AppError("Replied message not found in this conversation", 404);
        }
    }

    let uploadedImage: { secure_url: string; public_id: string } | null = null;
    if (imageFile) {
        uploadedImage = await uploadImage(imageFile.buffer, "selloncampus/chat");
    }

    const recipientId = conversation.buyerId === senderId ? conversation.sellerId : conversation.buyerId;
    const senderName = conversation.buyerId === senderId ? conversation.buyer.name : conversation.seller.name;
    const listingTitle = conversation.listing.title;

    let result;
    try {
        result = await prisma.$transaction(async (tx) => {
            const updatedConversation = await tx.conversation.update({
                where: {
                    id: conversation.id,
                },
                data: {
                    messageSequence: {
                        increment: 1,
                    },
                },
                select: {
                    messageSequence: true,
                }
            });

            if (replyToId) {
                const quotedMessage = await tx.message.findFirst({
                    where: { id: replyToId, conversationId: conversation.id },
                    select: { id: true },
                });
                if (!quotedMessage) {
                    throw new AppError("Replied message not found in this conversation", 404);
                }
            }

            const message = await tx.message.create({
                data: {
                    content,
                    imageUrl: uploadedImage?.secure_url ?? null,
                    imagePublicId: uploadedImage?.public_id ?? null,
                    conversationId: conversation?.id,
                    senderId,
                    sequence: updatedConversation.messageSequence,
                    ...(replyToId ? { replyToId } : {}),
                },
                select: MESSAGE_SELECT,
            });

            const notification = await tx.notification.create({
                data: {
                    message: uploadedImage && !content ? "Sent you a photo" : "You have a new message",
                    userId: recipientId,
                    conversationId: conversation.id
                }
            });

        await tx.conversation.update({
            where: {
                id: conversation.id,
            },
            data: {
                updatedAt: new Date(),
            },
        });

        // Schedule a 2-hour fallback email if the recipient has no Web Push subscription and isn't in 24h cooldown
        const dedupeKey = getUnreadReminderDedupeKey(conversation.id, recipientId);
        const cooldownCutoff = new Date(Date.now() - UNREAD_REMINDER_COOLDOWN_MS);

        const recipientParticipant = await tx.conversationParticipant.findUnique({
            where: {
                conversationId_userId: {
                    conversationId: conversation.id,
                    userId: recipientId,
                },
            },
            select: {
                lastUnreadEmailSentAt: true,
            },
        });

        const isInCooldown = Boolean(
            recipientParticipant?.lastUnreadEmailSentAt &&
                recipientParticipant.lastUnreadEmailSentAt > cooldownCutoff
        );

        if (!isInCooldown) {
            const pushCount = await tx.pushSubscription.count({
                where: { userId: recipientId },
            });

            if (pushCount === 0) {
                const existingReminder = await tx.emailOutbox.findFirst({
                    where: {
                        type: "UNREAD_MESSAGE_REMINDER",
                        dedupeKey,
                        status: { in: ["PENDING", "DISPATCHED"] },
                    },
                    select: { id: true },
                });

                if (!existingReminder) {
                    await tx.emailOutbox.create({
                        data: {
                            type: "UNREAD_MESSAGE_REMINDER",
                            status: "PENDING",
                            userId: recipientId,
                            dedupeKey,
                            scheduledFor: new Date(Date.now() + UNREAD_REMINDER_DELAY_MS),
                            payload: {
                                conversationId: conversation.id,
                                recipientId,
                            },
                        },
                    });
                }
            }
        }

        return { message, notification };
        });
    } catch (err) {
        if (uploadedImage) {
            await deleteImage(uploadedImage.public_id).catch((cleanupErr) => {
                console.error("[ConversationService] Failed to cleanup uploaded chat image:", cleanupErr);
            });
        }
        throw err;
    }

    // 1. Live Websocket Notification (if user is live at the site)

    sendToUser(recipientId, { type: "message:new", data: result.message });
    sendToUser(recipientId, { type: "notification:new", data: result.notification });

    const pushBody = content
        ? (uploadedImage ? `📷 ${content}` : content)
        : "📷 Sent a photo";

    // 2. OS Web Push Notification (if user exited tab, screen locked)
    sendPushNotification(recipientId, {
        title: `${senderName} • ${listingTitle}`,
        body: pushBody.length > 120 ? `${pushBody.slice(0, 117)}...` : pushBody,
        tag: `conversation-${conversation.id}`,
        data: {
            url: `/conversations?conversationId=${conversation.id}`,
            conversationId: conversation.id
        },
    }).catch((err) => {
        console.error("[Push] Error delivering push notification:", err);
    });

    return result.message;
}

export async function getConversationMessages(conversationId: string, userId: string, limit: number, cursor?: number) {
    const conversation = await prisma.conversation.findUnique({
        where: {
            id: conversationId,
        },
        select: {
            id: true,
            buyerId: true,
            sellerId: true,
            participants: {
                select: {
                    userId: true,
                    lastReadSequence: true,
                },
            },
        },
    });

    if (!conversation) {
        throw new AppError("Conversation not Found", 404);
    }

    // Check if the user is the buyer / seller for the listing which conversation is related to
    const isParticipant = userId === conversation.buyerId || userId === conversation.sellerId;

    if (!isParticipant) {
        throw new AppError("You are not a participant in this conversation", 403);
    }

    const messages = await prisma.message.findMany({
        where: {
            conversationId: conversation.id,
            ...(cursor !== undefined ? {
                sequence: {
                    lt: cursor,
                },
            } : {}),
        },

        select: MESSAGE_SELECT,

        orderBy: {
            sequence: "desc",
        },

        take: limit + 1,
    });

    const hasMore = messages.length > limit;

    if (hasMore) {
        messages.pop();
    }

    messages.reverse();

    // Extract read sequences for both participants
    const userParticipant = conversation.participants.find(p => p.userId === userId);
    const peerParticipant = conversation.participants.find(p => p.userId !== userId);

    return {
        messages, pagination: {
            nextCursor: messages.length > 0 ? messages[0]?.sequence : null, hasMore
        },
        userLastReadSequence: userParticipant?.lastReadSequence ?? 0,
        peerLastReadSequence: peerParticipant?.lastReadSequence ?? 0,
    };
}

export async function getUserConversations(userId: string, limit: number, cursor?: string) {

    const decodedCursor = cursor ? decodeConversationCursor(cursor) : undefined;

    const conversations = await prisma.conversation.findMany({
        where: {
            OR: [{ buyerId: userId }, { sellerId: userId }],
            messages: { some: {} },
        },

        orderBy: [
            { updatedAt: "desc" },
            { id: "desc" }
        ],

        ...(decodedCursor
            ? {
                cursor: {
                    updatedAt_id: {
                        updatedAt: decodedCursor.updatedAt,
                        id: decodedCursor.id,
                    },
                },
                skip: 1,
            }
            : {}),

        take: limit + 1,

        select: {
            id: true,
            updatedAt: true,
            messageSequence: true,

            listing: {
                select: {
                    id: true,
                    title: true,
                    price: true,
                    status: true,
                    sellerId: true,
                    updatedAt: true,
                },
            },

            buyer: {
                select: {
                    id: true,
                    name: true,
                    profileImageUrl: true
                },
            },

            seller: {
                select: {
                    id: true,
                    name: true,
                    profileImageUrl: true
                },
            },

            participants: {
                where: {
                    userId,
                },

                select: {
                    lastReadSequence: true,
                }
            },

            messages: {
                orderBy: {
                    sequence: "desc",
                },

                take: 1,
                select: {
                    id: true,
                    content: true,
                    imageUrl: true,
                    senderId: true,
                    sequence: true,
                    createdAt: true,
                    version: true,
                    editedAt: true
                },
            },
        },
    });

    const hasMore = conversations.length > limit;

    if (hasMore) {
        conversations.pop();
    }

    const nextConversation = conversations.length > 0 ? conversations[conversations.length - 1] : null;

    const nextCursor = hasMore && nextConversation ? encodeConversationCursor(
        nextConversation.updatedAt,
        nextConversation.id,
    ) : null;

    const unreadFilters: Prisma.MessageWhereInput[] = [];

    for (const conversation of conversations) {
        const participant = conversation.participants[0];

        if (!participant) {
            continue;
        }

        if (conversation.messageSequence > participant.lastReadSequence) {
            unreadFilters.push({
                conversationId: conversation.id,
                sequence: {
                    gt: participant.lastReadSequence,
                },
                senderId: {
                    not: userId,
                },
            });
        }
    }

    const unreadCountMap = new Map<string, number>();

    if (unreadFilters.length > 0) {
        const unreadCounts = await prisma.message.groupBy({
            by: ["conversationId"],
            where: {
                OR: unreadFilters,
            },
            _count: {
                _all: true,
            },
        });

        for (const item of unreadCounts) {
            unreadCountMap.set(item.conversationId, item._count._all);
        }
    }

    const result = conversations.map((conversation) => {
        const otherUser = conversation.buyer.id === userId ? conversation.seller : conversation.buyer;
        const isBuyer = conversation.buyer.id === userId;

        return {
            id: conversation.id,
            listing: conversation.listing,
            otherUser,
            lastMessage: conversation.messages[0] ?? null,
            unreadCount: unreadCountMap.get(conversation.id) ?? 0,
            buyerId: conversation.buyer.id,
            sellerId: conversation.seller.id,
            isBuyer,
        };
    });

    return {
        conversations: result,
        pagination: {
            nextCursor,
            hasMore
        }
    };
}

export async function markConversationRead(conversationId: string, userId: string, lastReadSequence: number) {
    const result = await prisma.$transaction(async (tx) => {
        // Serialize with createMessage and email worker so read/cancel checks see committed sequence
        await tx.$executeRaw`SELECT 1 FROM "Conversation" WHERE id = ${conversationId} FOR UPDATE`;

        const conversation = await tx.conversation.findUnique({
            where: { id: conversationId },
            select: {
                id: true,
                messageSequence: true,
                sellerId: true,
                buyerId: true,
            },
        });

        if (!conversation) {
            throw new AppError("Conversation not found", 404);
        }

        const participant = await tx.conversationParticipant.findUnique({
            where: {
                conversationId_userId: {
                    conversationId: conversation.id,
                    userId,
                },
            },
            select: {
                id: true,
                lastReadSequence: true,
            },
        });

        if (!participant) {
            throw new AppError("You are not a participant in this conversation", 403);
        }

        if (lastReadSequence > conversation.messageSequence) {
            throw new AppError("Cannot mark messages as read before they exist", 400);
        }

        if (lastReadSequence < participant.lastReadSequence) {
            throw new AppError("Read sequence cannot move backwards", 400);
        }

        if (lastReadSequence === participant.lastReadSequence) {
            return null;
        }

        const updatedParticipant = await tx.conversationParticipant.update({
            where: { id: participant.id },
            data: { lastReadSequence },
        });

        if (lastReadSequence >= conversation.messageSequence) {
            await tx.emailOutbox.updateMany({
                where: {
                    type: "UNREAD_MESSAGE_REMINDER",
                    dedupeKey: getUnreadReminderDedupeKey(conversation.id, userId),
                    status: "PENDING",
                },
                data: { status: "CANCELLED" },
            });
        }

        return {
            updatedParticipant,
            otherUserId: conversation.buyerId === userId ? conversation.sellerId : conversation.buyerId,
        };
    });

    if (!result) {
        return;
    }

    sendToUser(result.otherUserId, { type: "conversation:read", data: { conversationId, lastReadSequence } });

    return result.updatedParticipant;
}

export async function getConversationById(conversationId: string, userId: string) {
    const conversation = await prisma.conversation.findUnique({
        where: {
            id: conversationId,
        },
        select: {
            id: true,
            updatedAt: true,
            messageSequence: true,
            buyerId: true,
            sellerId: true,

            listing: {
                select: {
                    id: true,
                    title: true,
                    price: true,
                    status: true,
                    sellerId: true,
                    updatedAt: true,
                },
            },

            buyer: {
                select: {
                    id: true,
                    name: true,
                    profileImageUrl: true,
                },
            },

            seller: {
                select: {
                    id: true,
                    name: true,
                    profileImageUrl: true,
                },
            },

            participants: {
                where: {
                    userId,
                },
                select: {
                    lastReadSequence: true,
                },
            },

            messages: {
                orderBy: {
                    sequence: "desc",
                },
                take: 1,
                select: {
                    id: true,
                    content: true,
                    imageUrl: true,
                    senderId: true,
                    sequence: true,
                    createdAt: true,
                    version: true,
                    editedAt: true
                },
            },
        },
    });

    if (!conversation) {
        throw new AppError("Conversation not found", 404);
    }

    const isParticipant = conversation.buyerId === userId || conversation.sellerId === userId;
    if (!isParticipant) {
        throw new AppError("You are not a participant in this conversation", 403);
    }

    const participant = conversation.participants[0];
    let unreadCount = 0;

    if (participant && conversation.messageSequence > participant.lastReadSequence) {
        unreadCount = await prisma.message.count({
            where: {
                conversationId: conversation.id,
                sequence: {
                    gt: participant.lastReadSequence,
                },
                senderId: {
                    not: userId,
                },
            },
        });
    }

    const otherUser = conversation.buyer.id === userId ? conversation.seller : conversation.buyer;
    const isBuyer = conversation.buyer.id === userId;

    return {
        id: conversation.id,
        listing: conversation.listing,
        otherUser,
        lastMessage: conversation.messages[0] ?? null,
        unreadCount,
        buyerId: conversation.buyer.id,
        sellerId: conversation.seller.id,
        isBuyer,
    };
}

export async function editMessage(conversationId: string, messageId: string, userId: string, content: string) {
    const message = await prisma.message.findFirst({
        where: {
            id: messageId,
            conversationId,
        },
        select: {
            id: true,
            content: true,
            imageUrl: true,
            conversationId: true,
            senderId: true,
            sequence: true,
            editedAt: true,
            version: true,
            replyToId: true,
            createdAt: true,
            conversation: {
                select: {
                    buyerId: true,
                    sellerId: true,
                },
            },
        },
    });

    if (!message) {
        throw new AppError("Message not found", 404);
    }

    if (message.senderId !== userId) {
        throw new AppError("You can only edit your own messages", 403);
    }

    const ageMs = Date.now() - message.createdAt.getTime();
    if (ageMs > EDIT_WINDOW_MS) {
        throw new AppError("Messages can only be edited within 15 minutes of sending", 403);
    }

    // No-op guard: don't mark as edited if the text didn't actually change
    if (message.content === content) {
        const { conversation: _conv, ...unchangedMessage } = message;
        return unchangedMessage;
    }

    const cutoff = new Date(Date.now() - EDIT_WINDOW_MS);

    const updatedMessage = await prisma.$transaction(async (tx) => {
        const result = await tx.message.updateMany({
            where: {
                id: message.id,
                conversationId,
                senderId: userId,
                version: message.version,
                createdAt: { gte: cutoff },
            },
            data: {
                content,
                editedAt: new Date(),
                version: { increment: 1 },
            },
        });

        if (result.count === 0) {
            throw new AppError("Message could not be edited (expired or updated concurrently)", 409);
        }

        return tx.message.findUniqueOrThrow({
            where: { id: message.id },
            select: MESSAGE_SELECT,
        });
    });

    const recipientId =
        message.conversation.buyerId === userId
            ? message.conversation.sellerId
            : message.conversation.buyerId;

    // Broadcast to both recipient and sender's other open tabs/devices
    sendToUser(recipientId, { type: "message:edited", data: updatedMessage });
    sendToUser(userId, { type: "message:edited", data: updatedMessage });

    return updatedMessage;
}