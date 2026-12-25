import { randomUUID } from "node:crypto";
import { prisma } from "../lib/prisma.js"
import { Prisma } from "../generated/prisma/client.js";
import { AppError } from "../lib/error.js";
import { uploadImage, deleteImage } from "./cloudinary.service.js"
import { getCache, setCache, readListingFeed, fillListingFeed, invalidateListingFeeds } from "../lib/cache/cache.js"
import { sendToUser } from "../websocket/websocket.manager.js";

type ListingWithRelations = Prisma.ListingGetPayload<{
    include: {
        category: true;
        images: true;
        seller: {
            select: {
                id: true;
                name: true;
                department: true;
                year: true;
                profileImageUrl: true;
                createdAt: true;
            };
        };
    };
}>;

type ListingResponse = Omit<ListingWithRelations, "images"> & {
    images: {
        id: string;
        imageUrl: string;
    }[];
};

type ListingsResponse = {
    listings: ListingResponse[];
    pagination: {
        page: number;
        limit: number;
        total: number;
        totalPages: number;
    };
};

const listingDetailArgs = {
    include: {
        category: true,
        images: {
            orderBy: {
                createdAt: "asc" as const
            }
        },
        seller: {
            select: {
                id: true,
                name: true,
                department: true,
                year: true,
                profileImageUrl: true,
                createdAt: true,
            },
        },
    },
} satisfies Prisma.ListingDefaultArgs;

type ListingDetail = Prisma.ListingGetPayload<typeof listingDetailArgs>;

interface CreateListingData {
    sellerId: string;
    title: string;
    description: string;
    price: number;
    categoryId: string;
    condition: "NEW" | "LIKE_NEW" | "GOOD" | "FAIR";
    brand?: string;
    color?: string;
    model?: string;
    files?: Express.Multer.File[];
}

interface UpdateListingData {
    title?: string;
    description?: string;
    price?: number;
    categoryId?: string;
    condition?: "NEW" | "LIKE_NEW" | "GOOD" | "FAIR";
    brand?: string | null;
    color?: string | null;
    model?: string | null;
    deletedImageIds?: string[];
    imageOrder?: Array<{
        type: "existing" | "new";
        id?: string;
        index?: number;
    }>;
}

type ListingSort =
    | "newest"
    | "oldest"
    | "price_asc"
    | "price_desc";

export async function createListing(data: CreateListingData) {
    const category = await prisma.category.findUnique({
        where: { id: data.categoryId }
    });

    if (!category) {
        throw new AppError("Category not found", 404);
    }

    const listingId = randomUUID();
    const images: { imageUrl: string; publicId: string }[] = [];
    let listing;

    try {
        for (const file of data.files ?? []) {
            const image = await uploadImage(file.buffer, `sell-on-campus/listings/${listingId}`);
            images.push({ imageUrl: image.secure_url, publicId: image.public_id });
        }

        // Publish in one nested write, preserving the seller's cover photo and image order.
        const baseTime = Date.now();
        listing = await prisma.listing.create({
            data: {
                id: listingId,
                sellerId: data.sellerId,
                title: data.title,
                description: data.description,
                price: data.price,
                categoryId: data.categoryId,
                condition: data.condition,
                ...(data.brand !== undefined && { brand: data.brand }),
                ...(data.color !== undefined && { color: data.color }),
                ...(data.model !== undefined && { model: data.model }),
                images: {
                    create: images.map((image, index) => ({
                        ...image,
                        createdAt: new Date(baseTime + index),
                    })),
                },
            },
            include: { images: { orderBy: { createdAt: "asc" } } },
        });
    } catch (error) {
        for (const image of images) {
            try {
                await deleteImage(image.publicId);
            } catch (cleanupError) {
                console.error("Failed to clean up Cloudinary image:", image.publicId, cleanupError);
            }
        }
        throw error;
    }

    await invalidateListingFeeds();
    return listing;
}

export async function getListingById(
    listingId: string,
    requesterId?: string,
    requesterTokenVersion?: number
) {
    const listing = await prisma.listing.findUnique({
        where: {
            id: listingId
        },
        include: {
            category: true,
            images: {
                orderBy: {
                    createdAt: "asc"
                }
            },
            seller: {
                select: {
                    id: true,
                    name: true,
                    department: true,
                    year: true,
                    profileImageUrl: true,
                    createdAt: true
                }
            }
        }
    });

    if (!listing) {
        throw new AppError("Listing not Found", 404);
    }

    if (listing.status === "REMOVED_BY_ADMIN") {
        let canView = false;
        if (requesterId && requesterTokenVersion !== undefined) {
            const viewer = await prisma.user.findUnique({
                where: { id: requesterId },
                select: { role: true, status: true, tokenVersion: true },
            });
            if (viewer && viewer.status === "ACTIVE" && viewer.tokenVersion === requesterTokenVersion) {
                canView = requesterId === listing.sellerId || viewer.role === "ADMIN";
            }
        }
        if (!canView) {
            throw new AppError("Listing not Found", 404);
        }
    }

    const result = {
        ...listing,
        images: listing.images.map((image) => ({
            id: image.id,
            imageUrl: image.imageUrl,
        })),
    };

    return result;
}

export async function updateListing(
    listingId: string,
    userId: string,
    data: UpdateListingData,
    files?: Express.Multer.File[]
) {
    const newFiles = files ?? [];
    const requestedDeleteIds = data.deletedImageIds ?? [];

    const listing = await prisma.listing.findUnique({
        where: { id: listingId },
        include: { images: true }
    });

    if (!listing) {
        throw new AppError("Listing not Found", 404);
    }

    if (listing.sellerId !== userId) {
        throw new AppError("You are not authorized to update this listing", 403);
    }

    if (listing.status === "REMOVED_BY_ADMIN") {
        throw new AppError("This listing was removed by an admin and cannot be edited", 403);
    }

    if (listing.status === "SOLD") {
        throw new AppError("Sold listings cannot be edited", 400);
    }

    if (data.categoryId !== undefined) {
        const category = await prisma.category.findUnique({
            where: { id: data.categoryId }
        });

        if (!category) {
            throw new AppError("Category not found", 404);
        }
    }

    // Validate final image count and imageOrder ownership BEFORE any Cloudinary side effects
    const requestedDeleteSet = new Set(requestedDeleteIds);
    const remainingImages = listing.images.filter((img) => !requestedDeleteSet.has(img.id));
    const remainingImageIds = new Set(remainingImages.map((img) => img.id));

    if (remainingImages.length + newFiles.length > 5) {
        throw new AppError("A listing can have at most 5 photos", 400);
    }

    if (data.imageOrder && data.imageOrder.length > 0) {
        for (const item of data.imageOrder) {
            if (item.type === "existing") {
                if (!item.id || !remainingImageIds.has(item.id)) {
                    throw new AppError("Invalid image ID in imageOrder", 400);
                }
            } else {
                if (
                    item.index === undefined ||
                    !Number.isInteger(item.index) ||
                    item.index < 0 ||
                    item.index >= newFiles.length
                ) {
                    throw new AppError("Invalid new image index in imageOrder", 400);
                }
            }
        }
    }

    // Phase 1: Upload new images to Cloudinary before mutating DB or deleting existing images
    const uploadedImages: { secure_url: string; public_id: string; fileIndex: number }[] = [];
    if (newFiles.length > 0) {
        try {
            for (const [i, file] of newFiles.entries()) {
                const result = await uploadImage(
                    file.buffer,
                    `sell-on-campus/listings/${listing.id}`
                );
                uploadedImages.push({ ...result, fileIndex: i });
            }
        } catch (uploadError) {
            for (const img of uploadedImages) {
                try {
                    await deleteImage(img.public_id);
                } catch (cleanupErr) {
                    console.error("Failed to cleanup Cloudinary image on upload error:", img.public_id, cleanupErr);
                }
            }
            throw uploadError;
        }
    }

    const updateData = {
        ...(data.title !== undefined && { title: data.title }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.price !== undefined && { price: data.price }),
        ...(data.categoryId !== undefined && { categoryId: data.categoryId }),
        ...(data.condition !== undefined && { condition: data.condition }),
        ...("brand" in data && { brand: data.brand }),
        ...("color" in data && { color: data.color }),
        ...("model" in data && { model: data.model })
    };

    // Phase 2: Commit deletes, inserts, ordering, and listing fields atomically under a row lock
    let updatedListing;
    let deletedPublicIds: string[] = [];

    try {
        const txResult = await prisma.$transaction(async (tx) => {
            const rows = await tx.$queryRaw<{ id: string; status: string; sellerId: string }[]>`
                SELECT id, status::text AS status, "sellerId" FROM "Listing" WHERE id = ${listingId} FOR UPDATE
            `;
            const locked = rows[0];

            if (!locked) {
                throw new AppError("Listing not Found", 404);
            }

            if (locked.sellerId !== userId) {
                throw new AppError("You are not authorized to update this listing", 403);
            }

            if (locked.status === "REMOVED_BY_ADMIN") {
                throw new AppError("This listing was removed by an admin and cannot be edited", 403);
            }

            if (locked.status === "SOLD") {
                throw new AppError("Sold listings cannot be edited", 400);
            }

            const currentImages = await tx.listingImage.findMany({
                where: { listingId },
                select: { id: true, publicId: true }
            });

            const imagesToDelete = currentImages.filter((img) => requestedDeleteSet.has(img.id));
            const lockedRemainingIds = new Set(
                currentImages.filter((img) => !requestedDeleteSet.has(img.id)).map((img) => img.id)
            );

            if (lockedRemainingIds.size + uploadedImages.length > 5) {
                throw new AppError("A listing can have at most 5 photos", 400);
            }

            if (data.imageOrder && data.imageOrder.length > 0) {
                for (const item of data.imageOrder) {
                    if (item.type === "existing" && (!item.id || !lockedRemainingIds.has(item.id))) {
                        throw new AppError("Invalid image ID in imageOrder", 400);
                    }
                }
            }

            if (imagesToDelete.length > 0) {
                await tx.listingImage.deleteMany({
                    where: {
                        id: { in: imagesToDelete.map((img) => img.id) },
                        listingId
                    }
                });
            }

            const uploadedNewRecords: { id: string; fileIndex: number }[] = [];
            for (const img of uploadedImages) {
                const record = await tx.listingImage.create({
                    data: {
                        imageUrl: img.secure_url,
                        publicId: img.public_id,
                        listingId
                    }
                });
                uploadedNewRecords.push({ id: record.id, fileIndex: img.fileIndex });
            }

            if (data.imageOrder && data.imageOrder.length > 0) {
                const baseTime = Date.now();
                for (const [i, item] of data.imageOrder.entries()) {
                    let targetImageId: string | undefined;

                    if (item.type === "existing" && item.id) {
                        targetImageId = item.id;
                    } else if (item.type === "new" && item.index !== undefined) {
                        targetImageId = uploadedNewRecords.find((rec) => rec.fileIndex === item.index)?.id;
                    }

                    if (!targetImageId) {
                        throw new AppError("Invalid image reference in imageOrder", 400);
                    }

                    await tx.listingImage.updateMany({
                        where: { id: targetImageId, listingId },
                        data: {
                            createdAt: new Date(baseTime + i * 1000)
                        }
                    });
                }
            }

            const saved = await tx.listing.update({
                where: { id: listingId },
                data: updateData,
                include: {
                    category: true,
                    images: {
                        orderBy: { createdAt: "asc" }
                    },
                    seller: {
                        select: {
                            id: true,
                            name: true,
                            department: true,
                            year: true,
                            profileImageUrl: true,
                            createdAt: true
                        }
                    }
                }
            });

            return {
                saved,
                publicIdsToDelete: imagesToDelete.map((img) => img.publicId)
            };
        });

        updatedListing = txResult.saved;
        deletedPublicIds = txResult.publicIdsToDelete;
    } catch (txError) {
        // DB rolled back; existing images are untouched — clean up only newly uploaded assets
        for (const img of uploadedImages) {
            try {
                await deleteImage(img.public_id);
            } catch (cleanupErr) {
                console.error("Failed to cleanup Cloudinary image after transaction error:", img.public_id, cleanupErr);
            }
        }
        throw txError;
    }

    // Phase 3: Best-effort Cloudinary deletion of removed images AFTER DB commit
    for (const publicId of deletedPublicIds) {
        try {
            await deleteImage(publicId);
        } catch (err) {
            console.error("Failed to delete Cloudinary image after commit:", publicId, err);
        }
    }

    await invalidateListingFeeds();

    return {
        ...updatedListing,
        images: updatedListing.images.map((image) => ({
            id: image.id,
            imageUrl: image.imageUrl,
        }))
    };
}

export async function updateListingStatus(listingId: string, userId: string, newStatus: "ACTIVE" | "RESERVED" | "SOLD") {
    const updatedListing = await prisma.$transaction(async (tx) => {
        const rows = await tx.$queryRaw<{ id: string; status: string; sellerId: string }[]>`
            SELECT id, status::text AS status, "sellerId" FROM "Listing" WHERE id = ${listingId} FOR UPDATE
        `;
        const listing = rows[0];

        if (!listing) {
            throw new AppError("Listing not Found", 404);
        }

        if (listing.sellerId !== userId) {
            throw new AppError("You are not authorized to update this listing", 403);
        }

        const validTransition =
            (listing.status === "ACTIVE" && newStatus === "RESERVED") ||
            (listing.status === "RESERVED" && newStatus === "ACTIVE") ||
            (listing.status === "RESERVED" && newStatus === "SOLD");

        if (!validTransition) {
            throw new AppError(`Cannot change status from ${listing.status} to ${newStatus}`, 400);
        }

        return tx.listing.update({
            where: {
                id: listingId,
            },
            data: {
                status: newStatus
            }
        });
    });

    await invalidateListingFeeds();

    try {
        const conversations = await prisma.conversation.findMany({
            where: { listingId },
            select: { buyerId: true },
        });
        const recipientIds = new Set<string>([userId]);
        for (const conv of conversations) {
            recipientIds.add(conv.buyerId);
        }
        for (const recipientId of recipientIds) {
            sendToUser(recipientId, {
                type: "listing:status",
                data: {
                    listingId,
                    status: updatedListing.status,
                    updatedAt: updatedListing.updatedAt.toISOString(),
                },
            });
        }
    } catch (err) {
        console.error("[ListingService] Failed to broadcast listing:status:", err);
    }

    return updatedListing;
}

export async function getMyListings(
    userId: string,
    requestedPage: number,
    limit: number,
    status?: "ACTIVE" | "RESERVED" | "SOLD",
    search?: string
) {
    const where: Prisma.ListingWhereInput = { sellerId: userId };
    if (status) where.status = status;
    if (search) {
        const match = { contains: search.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" as const };
        where.OR = [{ title: match }, { description: match }, { category: { name: match } }];
    }

    // Profile and tab totals cover the seller's entire inventory, even during search.
    const [groups, searchTotal] = await Promise.all([
        prisma.listing.groupBy({
            by: ["status"],
            where: { sellerId: userId },
            _count: { _all: true },
        }),
        search ? prisma.listing.count({ where }) : undefined,
    ]);
    const counts = { ALL: 0, ACTIVE: 0, RESERVED: 0, SOLD: 0 };
    for (const group of groups) {
        counts.ALL += group._count._all;
        if (group.status !== "REMOVED_BY_ADMIN") counts[group.status] = group._count._all;
    }

    const total = searchTotal ?? counts[status ?? "ALL"];
    const totalPages = Math.ceil(total / limit);
    const page = Math.min(requestedPage, Math.max(1, totalPages));
    const listings = await prisma.listing.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
            ...listingDetailArgs.include,
            images: { orderBy: { createdAt: "asc" }, select: { id: true, imageUrl: true } },
        },
    });

    return { listings, counts, pagination: { page, limit, total, totalPages } };
}


export async function getListings(
    page: number,
    limit: number,
    filters: {
        categoryId?: string;
        category?: string;
        condition?: "NEW" | "LIKE_NEW" | "GOOD" | "FAIR";
        minPrice?: number;
        maxPrice?: number;
        search?: string
    },
    sort: ListingSort
) {
    const isDefaultFeed =
        page === 1 &&
        sort === "newest" &&
        !filters.categoryId &&
        !filters.category &&
        !filters.condition &&
        filters.minPrice === undefined &&
        filters.maxPrice === undefined &&
        !filters.search;

    const feed = isDefaultFeed ? await readListingFeed<ListingsResponse>(limit) : undefined;
    if (feed?.value) return feed.value;
    const skip = (page - 1) * limit;

    const where: Prisma.ListingWhereInput = {
        status: { in: ["ACTIVE", "RESERVED", "SOLD"] },

        ...(filters.categoryId && { categoryId: filters.categoryId }),

        ...(filters.category && {
            category: { name: { contains: filters.category, mode: "insensitive" } }
        }),

        ...(filters.condition && { condition: filters.condition }),

        ...(filters.minPrice !== undefined || filters.maxPrice !== undefined) && {
            price: {
                ...(filters.minPrice !== undefined && { gte: filters.minPrice }),
                ...(filters.maxPrice !== undefined && { lte: filters.maxPrice })
            }
        },

        ...(filters.search && {
            OR: [
                { title: { contains: filters.search, mode: "insensitive" } },
                { description: { contains: filters.search, mode: "insensitive" } },
                { brand: { contains: filters.search, mode: "insensitive" } },
                { model: { contains: filters.search, mode: "insensitive" } },
                { category: { name: { contains: filters.search, mode: "insensitive" } } }
            ]
        }),
    };

    const primarySort = {
        newest: { createdAt: "desc" },
        oldest: { createdAt: "asc" },
        price_asc: { price: "asc" },
        price_desc: { price: "desc" },
    } as const;

    const [listings, total] = await Promise.all([
        prisma.listing.findMany({
            where,
            orderBy: [primarySort[sort], { id: "desc" }],
            skip,
            take: limit,
            include: {
                category: true,
                images: {
                    orderBy: {
                        createdAt: "asc"
                    }
                },
                seller: {
                    select: {
                        id: true,
                        name: true,
                        department: true,
                        year: true,
                        profileImageUrl: true,
                        createdAt: true
                    }
                }
            }
        }),

        prisma.listing.count({ where })
    ]);

    const totalPages = Math.ceil(total / limit);

    const listingsWithImages = listings.map((listing) => ({
        ...listing,
        images: listing.images.map((image) => ({
            id: image.id,
            imageUrl: image.imageUrl
        }))
    }));

    const result: ListingsResponse = {
        listings: listingsWithImages,
        pagination: {
            page,
            limit,
            total,
            totalPages
        }
    };

    if (feed?.fill) await fillListingFeed(feed.fill, result);

    return result;
}

export async function getCategories() {
    const cacheKey = "categories:all";

    const cachedCategories = await getCache<
        Awaited<ReturnType<typeof prisma.category.findMany>>
    >(cacheKey);

    if (cachedCategories) return cachedCategories;

    const categories = await prisma.category.findMany({
        orderBy: {
            name: "asc"
        }
    });

    await setCache(cacheKey, categories, 60 * 60 * 24);

    return categories;
}

export async function deleteListing(listingId: string, userId: string) {
    const publicIds = await prisma.$transaction(async (tx) => {
        const [listing] = await tx.$queryRaw<{ sellerId: string }[]>`
            SELECT "sellerId" FROM "Listing" WHERE id = ${listingId} FOR UPDATE
        `;
        if (!listing) {
            throw new AppError("Listing not found", 404);
        }
        if (listing.sellerId !== userId) {
            throw new AppError("You are not authorized to delete this listing", 403);
        }

        // Message creation updates the conversation first. Lock it before reading photo IDs
        // so a concurrent send cannot add a photo between this read and the cascade.
        await tx.$executeRaw`
            SELECT 1 FROM "Conversation" WHERE "listingId" = ${listingId} FOR UPDATE
        `;
        const photos = await tx.$queryRaw<{ publicId: string }[]>`
            SELECT "publicId" FROM "ListingImage" WHERE "listingId" = ${listingId}
            UNION ALL
            SELECT m."imagePublicId" FROM "Message" m
            JOIN "Conversation" c ON c.id = m."conversationId"
            WHERE c."listingId" = ${listingId} AND m."imagePublicId" IS NOT NULL
        `;

        await tx.conversation.deleteMany({ where: { listingId } });
        await tx.listing.delete({ where: { id: listingId } });
        return photos.map((photo) => photo.publicId);
    });

    await invalidateListingFeeds();

    // Only remove files after commit. Limit simultaneous requests for long chat histories.
    const batchSize = 5;
    for (let i = 0; i < publicIds.length; i += batchSize) {
        await Promise.all(publicIds.slice(i, i + batchSize).map(async (publicId) => {
            try {
                await deleteImage(publicId);
            } catch (cleanupError) {
                console.error("Failed to delete Cloudinary image during listing deletion:", publicId, cleanupError);
            }
        }));
    }

    return { success: true };
}
