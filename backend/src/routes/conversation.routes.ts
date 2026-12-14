import { Router } from "express";
import { requireAuth } from "../middleware/auth.middleware.js";
import { validate, validateQuery } from "../middleware/validate.middleware.js";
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

router.get("/", requireAuth, validateQuery(userConversationsQuerySchema), getUserConversations);
router.get("/:conversationId", requireAuth, getConversationById);
router.get("/:conversationId/messages", requireAuth, validateQuery(conversationMessagesQuerySchema), getConversationMessages);
router.post("/", requireAuth, validate(createConversationSchema), createConversation);
router.post("/:conversationId/messages", requireAuth, conversationRateLimiters.sendMessage, uploadChatImage, validate(createMessageSchema), createMessage);
router.patch("/:conversationId/read", requireAuth, validate(markConversationReadSchema), markConversationRead);
router.patch("/:conversationId/messages/:messageId", requireAuth, conversationRateLimiters.editMessage, validate(editMessageSchema), editMessage);

export default router;