import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware.js";
import { validate, validateParams, validateQuery, uuidParam } from "../middleware/validate.middleware.js";
import { z } from "zod";
import {
    createConversation, createMessage, getConversationById, getConversationMessages, getUserConversations, markConversationRead, editMessage
} from "../controllers/conversation.controller.js";
import {
    conversationMessagesQuerySchema, createConversationSchema, createMessageSchema, userConversationsQuerySchema,
    markConversationReadSchema, editMessageSchema
} from "../validators/conversation.validator.js";
import { conversationRateLimiters } from "../utils/rate-limit.util.js";
import { uploadChatImage } from "../middleware/upload.middleware.js";

const router = Router();

const conversationIdParam = validateParams(uuidParam("conversationId"));
const messageParams = validateParams(z.object({
    conversationId: z.string().uuid("Invalid conversationId"),
    messageId: z.string().uuid("Invalid messageId"),
}));

router.get("/", requireAuth, validateQuery(userConversationsQuerySchema), getUserConversations);
router.get("/:conversationId", requireAuth, conversationIdParam, getConversationById);
router.get("/:conversationId/messages", requireAuth, conversationIdParam, validateQuery(conversationMessagesQuerySchema), getConversationMessages);
router.post("/", requireAuth, validate(createConversationSchema), createConversation);
router.post("/:conversationId/messages", requireAuth, conversationIdParam, conversationRateLimiters.sendMessage, uploadChatImage, validate(createMessageSchema), createMessage);
router.patch("/:conversationId/read", requireAuth, conversationIdParam, validate(markConversationReadSchema), markConversationRead);
router.patch("/:conversationId/messages/:messageId", requireAuth, messageParams, conversationRateLimiters.editMessage, validate(editMessageSchema), editMessage);

export default router;