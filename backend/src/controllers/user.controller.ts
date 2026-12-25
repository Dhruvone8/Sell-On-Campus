import type { Request, Response } from "express";
import {
  getUserProfile as getUserProfileService,
  updateUserProfile as updateUserProfileService,
} from "../services/user.service.js";
import { getUnreadMessageCounts } from "../services/conversation.service.js";
import { countUnreadNotifications } from "../services/notification.service.js";

export async function getMyProfile(req: Request, res: Response) {
  const userId = req.userId;
  if (!userId) {
    return res.status(401).json({ message: "Unauthenticated" });
  }

  const [user, messages, unreadNotifications] = await Promise.all([
    getUserProfileService(userId),
    getUnreadMessageCounts(userId),
    countUnreadNotifications(userId),
  ]);
  return res.status(200).json({ user, unreadMessages: messages.totalUnread, unreadNotifications });
}

export async function updateMyProfile(req: Request, res: Response) {
  const userId = req.userId;
  if (!userId) {
    return res.status(401).json({ message: "Unauthenticated" });
  }

  const file = req.file;
  const hasBodyFields = req.body && Object.keys(req.body).length > 0;
  if (!file && !hasBodyFields) {
    return res.status(400).json({
      message: "At least one field or image must be provided to update profile",
    });
  }

  const user = await updateUserProfileService(userId, req.body, file);
  return res.status(200).json({
    message: "Profile updated successfully",
    user,
  });
}
