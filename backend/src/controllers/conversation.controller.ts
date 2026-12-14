import type { Request, Response } from "express";
import {
    createConversation as createConversationService, createMessage as createMessageService,
    getConversationMessages as getConversationMessagesService, getUserConversations as getUserConversationsService,
    getConversationById as getConversationByIdService, markConversationRead as markConversationReadService,
    editMessage as editMessageService
} from "../services/conversation.service.js";
import { AppError } from "../lib/error.js";

export async function createConversation(req: Request, res: Response) {
    const buyerId = req.userId!;

    const { listingId } = req.body;

    const conversation = await createConversationService(listingId, buyerId);

    return res.status(201).json({ conversation });
}

export async function createMessage(req: Request, res: Response) {
    const senderId = req.userId;
    const { conversationId } = req.params;
    const { content = "", replyToId } = req.body;
    const imageFile = req.file;

    if (typeof conversationId !== "string") {
        throw new AppError("Invalid conversation ID", 400);
    }

    if (!senderId) {
        throw new AppError("Invalid sender Id", 400);
    }

    if (!content && !imageFile) {
        throw new AppError("Message content or image is required", 400);
    }

    const message = await createMessageService(conversationId, senderId, content, replyToId, imageFile);

    return res.status(200).json({ message });
}

export async function getConversationMessages(req: Request, res: Response) {
    const userId = req.userId;
    const { conversationId } = req.params;

    if (!userId) {
        throw new AppError("Unauthenticated", 400);
    }

    if (typeof conversationId !== "string") {
        throw new AppError("Invalid Conversation Id", 400);
    }

    const { cursor, limit } = res.locals.validatedQuery;

    const result = await getConversationMessagesService(conversationId, userId, limit, cursor);

    return res.status(200).json(result);
}

export async function getUserConversations(req: Request, res: Response) {
    const userId = req.userId;

    if (!userId) {
        throw new AppError("Unauthenticated", 400);
    }

    const { cursor, limit } = res.locals.validatedQuery;

    const result = await getUserConversationsService(userId, limit, cursor);

    return res.status(200).json(result);
}

export async function markConversationRead(req: Request, res: Response) {
    const userId = req.userId;

    const { conversationId } = req.params;
    const { lastReadSequence } = req.body;

    if (!userId) {
        throw new AppError("Unauthenticated", 401);
    }

    if (typeof conversationId !== "string") {
        throw new AppError("Invalid Conversation Id", 400);
    }

    await markConversationReadService(conversationId, userId, lastReadSequence);

    return res.status(200).json({ message: "Conversation marked as read" });
}

export async function getConversationById(req: Request, res: Response) {
    const userId = req.userId;
    const { conversationId } = req.params;

    if (!userId) {
        throw new AppError("Unauthenticated", 401);
    }

    if (typeof conversationId !== "string") {
        throw new AppError("Invalid Conversation Id", 400);
    }

    const conversation = await getConversationByIdService(conversationId, userId);

    return res.status(200).json({ conversation });
}

export async function editMessage(req: Request, res: Response) {
    const userId = req.userId;
    const { conversationId, messageId } = req.params;
    const { content } = req.body;

    if (!userId) {
        throw new AppError("Unauthenticated", 401);
    }

    if (typeof conversationId !== "string" || typeof messageId !== "string") {
        throw new AppError("Invalid conversation or message ID", 400);
    }

    const message = await editMessageService(conversationId, messageId, userId, content);

    return res.status(200).json({ message });
}