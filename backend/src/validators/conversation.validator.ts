import { z } from "zod";

export const createConversationSchema = z.object({
    listingId: z.string().uuid("Invalid listing ID"),
});

export const createMessageSchema = z.object({
  content: z.string().trim().max(1000).optional().default(""),
  replyToId: z.string().uuid().optional(),
});

export const conversationMessagesQuerySchema = z.object({
  cursor: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const userConversationsQuerySchema = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export const markConversationReadSchema = z.object({
    lastReadSequence: z.coerce.number().int().min(0),
});

export const editMessageSchema = z.object({
  content: z.string().trim().min(1).max(1000),
});