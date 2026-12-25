import type { Request, Response } from "express";
import {
    createListing as createListingService,
    getListingById as getListingByIdService,
    updateListing as updateListingService,
    updateListingStatus as updateListingStatusService,
    getMyListings as getMyListingsService,
    getListings as getListingsService,
    getCategories as getCategoriesService,
    deleteListing as deleteListingService,
} from "../services/listing.service.js";
import { verifyAccessToken } from "../lib/auth/tokens.js";

export async function createListing(req: Request, res: Response) {
    const userId = req.userId;
    if (!userId) {
        return res.status(401).json({ message: "Unauthenticated" });
    }

    const { title, description, price, categoryId, condition, brand, color, model } = req.body;
    const files = (req.files as Express.Multer.File[]) || undefined;

    const listing = await createListingService({
        sellerId: userId,
        title,
        description,
        price,
        categoryId,
        condition,
        brand,
        color,
        model,
        files,
    });

    return res.status(201).json({ message: "Listing created successfully", listing });
}

export async function getListingById(req: Request, res: Response) {
    const { id } = req.params;
    if (!id || Array.isArray(id)) {
        return res.status(400).json({ message: "Invalid listing ID" });
    }

    let requesterId: string | undefined;
    let requesterTokenVersion: number | undefined;
    const accessToken = req.cookies?.accessToken;
    if (typeof accessToken === "string" && accessToken) {
        try {
            const { payload } = await verifyAccessToken(accessToken);
            if (
                payload.type === "access" &&
                typeof payload.sub === "string" &&
                typeof payload.tv === "number"
            ) {
                requesterId = payload.sub;
                requesterTokenVersion = payload.tv;
            }
        } catch {
            // Treat invalid/expired token as unauthenticated public viewer
        }
    }

    const listing = await getListingByIdService(id, requesterId, requesterTokenVersion);
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
    return res.status(200).json({ listing });
}

export async function updateListing(req: Request, res: Response) {
    const userId = req.userId;
    if (!userId) {
        return res.status(401).json({ message: "Unauthenticated" });
    }

    const { id } = req.params;
    if (!id || Array.isArray(id)) {
        return res.status(400).json({ message: "Invalid listing ID" });
    }

    const files = (req.files as Express.Multer.File[]) || undefined;
    const listing = await updateListingService(id, userId, req.body, files);
    return res.status(200).json({ message: "Listing updated successfully", listing });
}

export async function updateListingStatus(req: Request, res: Response) {
    const userId = req.userId;
    if (!userId) {
        return res.status(401).json({ message: "Unauthenticated" });
    }

    const { id } = req.params;
    const { status } = req.body;
    if (!id || Array.isArray(id)) {
        return res.status(400).json({ message: "Invalid listing ID" });
    }

    const listing = await updateListingStatusService(id, userId, status);
    return res.status(200).json({ message: "Listing status updated successfully", listing });
}

export async function getMyListings(req: Request, res: Response) {
    const userId = req.userId;
    if (!userId) {
        return res.status(401).json({ message: "Authentication Required" });
    }

    const { page, limit, status, search } = res.locals.validatedQuery;
    const result = await getMyListingsService(userId, page, limit, status, search);
    return res.status(200).json(result);
}

export async function getListings(_req: Request, res: Response) {
    const { page, limit, categoryId, category, condition, minPrice, maxPrice, sort, search } = res.locals.validatedQuery;
    const result = await getListingsService(page, limit, { categoryId, category, condition, minPrice, maxPrice, search }, sort);
    return res.status(200).json(result);
}

export async function getCategories(_req: Request, res: Response) {
    const categories = await getCategoriesService();
    return res.status(200).json({ categories });
}

export async function deleteListing(req: Request, res: Response) {
    const userId = req.userId;
    if (!userId) {
        return res.status(401).json({ message: "Unauthenticated" });
    }

    const { id } = req.params;
    if (!id || Array.isArray(id)) {
        return res.status(400).json({ message: "Invalid listing ID" });
    }

    await deleteListingService(id, userId);
    return res.status(200).json({ message: "Listing deleted successfully" });
}
