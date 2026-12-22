import { prisma } from "../lib/prisma.js";
import { env } from "../config/env.js";
import { AppError } from "../lib/error.js";
import { deleteCache } from "../lib/cache/cache.js";
import { disconnectUserSockets } from "../websocket/websocket.manager.js";
import { Prisma } from "../generated/prisma/client.js";
import type { ReportReason, ReportStatus, ReportAction } from "../generated/prisma/client.js";

// --- Student: Submit Report ---

interface CreateReportInput {
    reporterId: string;
    reason: ReportReason;
    description?: string;
    listingId?: string;
    reportedUserId?: string;
}

export async function createReport(input: CreateReportInput) {
    const { reporterId, reason, description, listingId, reportedUserId } = input;

    let targetTitle = "Target";
    let sellerName: string | undefined;
    let sellerEmail: string | undefined;
    const targetType: "listing" | "user" = listingId ? "listing" : "user";
    let effectiveReportedUserId: string | undefined;

    // If reporting a listing, verify it exists and prevent self-report
    if (listingId) {
        const listing = await prisma.listing.findUnique({
            where: { id: listingId },
            select: {
                id: true,
                sellerId: true,
                title: true,
                seller: { select: { id: true, name: true, email: true } },
            },
        });

        if (!listing) {
            throw new AppError("Listing not found", 404);
        }

        if (listing.sellerId === reporterId) {
            throw new AppError("You cannot report your own listing", 400);
        }

        // Always derive reportedUserId from the listing's seller on the server
        effectiveReportedUserId = listing.sellerId;

        // Always keep targetTitle as the listing's title for listing reports
        targetTitle = listing.title;
        if (listing.seller) {
            sellerName = listing.seller.name;
            sellerEmail = listing.seller.email;
        }
    } else if (reportedUserId) {
        if (reportedUserId === reporterId) {
            throw new AppError("You cannot report yourself", 400);
        }

        // If reporting a user profile directly
        const user = await prisma.user.findUnique({
            where: { id: reportedUserId },
            select: { id: true, name: true },
        });

        if (!user) {
            throw new AppError("User not found", 404);
        }

        effectiveReportedUserId = user.id;
        targetTitle = user.name;
    } else {
        throw new AppError("Either listingId or reportedUserId must be provided", 400);
    }

    // Prevent duplicate pending reports from the same reporter on the same target
    const reportTargetType = listingId ? "LISTING" : "USER";
    const existing = await prisma.report.findFirst({
        where: listingId
            ? {
                reporterId,
                status: "PENDING",
                listingId,
            }
            : {
                reporterId,
                status: "PENDING",
                targetType: "USER",
                reportedUserId: effectiveReportedUserId,
            },
    });

    if (existing) {
        throw new AppError("You already have a pending report for this item", 409);
    }

    let report;
    try {
        report = await prisma.report.create({
            data: {
                targetType: reportTargetType,
                reporterId,
                reason,
                ...(description ? { description } : {}),
                ...(listingId ? { listingId } : {}),
                ...(effectiveReportedUserId ? { reportedUserId: effectiveReportedUserId } : {}),
            },
            select: {
                id: true,
                reason: true,
                status: true,
                createdAt: true,
            },
        });
    } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
            throw new AppError("You already have a pending report for this item", 409);
        }
        throw error;
    }

    // Notify administrators asynchronously (email + in-app notification)
    try {
        const [reporter, admins] = await Promise.all([
            prisma.user.findUnique({
                where: { id: reporterId },
                select: { name: true, email: true },
            }),
            prisma.user.findMany({
                where: { role: "ADMIN", status: "ACTIVE" },
                select: { id: true, email: true },
            }),
        ]);

        const adminByEmail = new Map<string, { email: string; userId: string }>();
        for (const admin of admins) {
            adminByEmail.set(admin.email.toLowerCase(), { email: admin.email, userId: admin.id });
        }

        if (env.ADMIN_EMAIL && !adminByEmail.has(env.ADMIN_EMAIL.toLowerCase())) {
            // EmailOutbox.userId references User(id); anchor external ADMIN_EMAIL alerts to an active admin (or reporter if none)
            adminByEmail.set(env.ADMIN_EMAIL.toLowerCase(), {
                email: env.ADMIN_EMAIL,
                userId: admins[0]?.id ?? reporterId,
            });
        }

        const outboxEntries = Array.from(adminByEmail.values()).map(({ email, userId }) => ({
            type: "REPORT_ALERT" as const,
            status: "PENDING" as const,
            userId,
            payload: {
                to: email,
                reason,
                ...(description ? { description } : {}),
                targetTitle,
                targetType,
                ...(sellerName ? { sellerName } : {}),
                ...(sellerEmail ? { sellerEmail } : {}),
                reporterName: reporter?.name || "Student",
                reporterEmail: reporter?.email || "Unknown",
            },
        }));

        await Promise.all([
            outboxEntries.length > 0
                ? prisma.emailOutbox.createMany({ data: outboxEntries })
                : Promise.resolve(),
            admins.length > 0
                ? prisma.notification.createMany({
                    data: admins.map((admin) => ({
                        userId: admin.id,
                        message: `New report submitted: ${reason.replace(/_/g, " ")} on "${targetTitle}". Review in Moderation Queue.`,
                    })),
                })
                : Promise.resolve(),
        ]);
    } catch (notifyError) {
        console.error("Failed to notify admins of new report:", notifyError);
    }

    return report;
}

interface ListReportsInput {
    page: number;
    limit: number;
    status?: ReportStatus;
    reason?: ReportReason;
}

export async function listReports(input: ListReportsInput) {
    const { page, limit, status, reason } = input;
    const skip = (page - 1) * limit;

    const where = {
        ...(status ? { status } : {}),
        ...(reason ? { reason } : {}),
    };

    const [reports, total] = await Promise.all([
        prisma.report.findMany({
            where,
            orderBy: { createdAt: "desc" },
            skip,
            take: limit,
            select: {
                id: true,
                reason: true,
                description: true,
                status: true,
                actionTaken: true,
                createdAt: true,
                reporter: {
                    select: { id: true, name: true, email: true },
                },
                listing: {
                    select: { id: true, title: true, status: true },
                },
                reportedUser: {
                    select: { id: true, name: true, email: true, status: true },
                },
            },
        }),
        prisma.report.count({ where }),
    ]);

    return {
        reports,
        pagination: {
            page,
            limit,
            total,
            totalPages: Math.ceil(total / limit),
        },
    };
}

// --- Admin: Get Report Detail ---

export async function getReportById(reportId: string) {
    const report = await prisma.report.findUnique({
        where: { id: reportId },
        select: {
            id: true,
            reason: true,
            description: true,
            status: true,
            actionTaken: true,
            resolutionNotes: true,
            resolvedAt: true,
            createdAt: true,
            reporter: {
                select: { id: true, name: true, email: true },
            },
            listing: {
                select: {
                    id: true,
                    title: true,
                    description: true,
                    price: true,
                    condition: true,
                    status: true,
                    images: { select: { imageUrl: true }, take: 5 },
                    seller: { select: { id: true, name: true, email: true } },
                },
            },
            reportedUser: {
                select: { id: true, name: true, email: true, status: true },
            },
            reviewedBy: {
                select: { id: true, name: true },
            },
        },
    });

    if (!report) {
        throw new AppError("Report not found", 404);
    }

    return report;
}

interface ResolveReportInput {
    reportId: string;
    adminId: string;
    action: ReportAction;
    notes?: string;
}

export async function resolveReport(input: ResolveReportInput) {
    const { reportId, adminId, action, notes } = input;

    // Lock the report row and run validation + status transition + moderation actions atomically
    // so concurrent admin requests or retries cannot resolve the same report twice.
    const resolved = await prisma.$transaction(async (tx) => {
        const lockedRows = await tx.$queryRaw<{ id: string; status: string }[]>`
            SELECT id, status::text AS status FROM "Report" WHERE id = ${reportId} FOR UPDATE
        `;
        const locked = lockedRows[0];

        if (!locked) {
            throw new AppError("Report not found", 404);
        }

        if (locked.status === "RESOLVED") {
            throw new AppError("This report has already been resolved", 409);
        }

        const report = await tx.report.findUnique({
            where: { id: reportId },
            select: {
                id: true,
                reason: true,
                listingId: true,
                reportedUserId: true,
                listing: {
                    select: { id: true, title: true, seller: { select: { id: true, email: true } } },
                },
                reportedUser: {
                    select: { id: true, email: true },
                },
            },
        });

        if (!report) {
            throw new AppError("Report not found", 404);
        }

        const targetUser = report.listing
            ? { id: report.listing.seller.id, email: report.listing.seller.email }
            : report.reportedUser;

        if (action === "LISTING_REMOVED" && !report.listingId) {
            throw new AppError("Cannot remove listing: report is not associated with a listing", 400);
        }

        if ((action === "USER_SUSPENDED" || action === "USER_BANNED") && !targetUser) {
            throw new AppError("Cannot suspend or ban user: report is not associated with a user", 400);
        }

        const updated = await tx.report.updateMany({
            where: {
                id: reportId,
                status: { not: "RESOLVED" },
            },
            data: {
                status: "RESOLVED",
                actionTaken: action,
                ...(notes ? { resolutionNotes: notes } : {}),
                reviewedById: adminId,
                resolvedAt: new Date(),
            },
        });

        if (updated.count === 0) {
            throw new AppError("This report has already been resolved", 409);
        }

        switch (action) {
            case "DISMISSED":
            case "WARNING_ISSUED":
                // No database mutation on listing or user
                break;

            case "LISTING_REMOVED": {
                if (report.listingId) {
                    await tx.listing.update({
                        where: { id: report.listingId },
                        data: { status: "REMOVED_BY_ADMIN" },
                    });
                }
                break;
            }

            case "USER_SUSPENDED":
            case "USER_BANNED": {
                const userStatus = action === "USER_SUSPENDED" ? "SUSPENDED" : "BANNED";
                if (targetUser) {
                    await tx.user.update({
                        where: { id: targetUser.id },
                        data: {
                            status: userStatus,
                            tokenVersion: { increment: 1 },
                        },
                    });

                    await tx.refreshToken.updateMany({
                        where: {
                            userId: targetUser.id,
                            revokedAt: null,
                        },
                        data: {
                            revokedAt: new Date(),
                        },
                    });

                    await tx.listing.updateMany({
                        where: {
                            sellerId: targetUser.id,
                            status: { in: ["ACTIVE", "RESERVED"] },
                        },
                        data: { status: "REMOVED_BY_ADMIN" },
                    });
                }
                break;
            }
        }

        // Enqueue moderation email inside the same DB transaction for guaranteed delivery & retries
        switch (action) {
            case "DISMISSED":
                break;

            case "WARNING_ISSUED": {
                if (targetUser?.email) {
                    await tx.emailOutbox.create({
                        data: {
                            type: "MODERATION_WARNING",
                            status: "PENDING",
                            userId: targetUser.id,
                            payload: {
                                to: targetUser.email,
                                reason: report.reason,
                                ...(notes ? { notes } : {}),
                            },
                        },
                    });
                }
                break;
            }

            case "LISTING_REMOVED": {
                if (report.listing?.seller.id && report.listing?.seller.email && report.listing?.title) {
                    await tx.emailOutbox.create({
                        data: {
                            type: "LISTING_REMOVED",
                            status: "PENDING",
                            userId: report.listing.seller.id,
                            payload: {
                                to: report.listing.seller.email,
                                listingTitle: report.listing.title,
                                reason: report.reason,
                                ...(notes ? { notes } : {}),
                            },
                        },
                    });
                }
                break;
            }

            case "USER_SUSPENDED":
            case "USER_BANNED": {
                if (targetUser?.email) {
                    await tx.emailOutbox.create({
                        data: {
                            type: "ACCOUNT_SUSPENSION",
                            status: "PENDING",
                            userId: targetUser.id,
                            payload: {
                                to: targetUser.email,
                                action,
                                reason: report.reason,
                                ...(notes ? { notes } : {}),
                            },
                        },
                    });
                }
                break;
            }
        }

        return { report, targetUser };
    });

    const { report, targetUser } = resolved;

    // Immediately disconnect open WebSockets for suspended/banned users after commit
    if ((action === "USER_SUSPENDED" || action === "USER_BANNED") && targetUser) {
        disconnectUserSockets(targetUser.id, 1008, "Account suspended or banned");
    }

    // Invalidate caches after database transaction succeeds
    if (action === "LISTING_REMOVED") {
        if (report.listingId) {
            await deleteCache(`listing:${report.listingId}`);
        }
        await deleteCache("listings:feed:p1:l10:newest");
    } else if (action === "USER_SUSPENDED" || action === "USER_BANNED") {
        await deleteCache("listings:feed:p1:l10:newest");
        if (report.listingId) {
            await deleteCache(`listing:${report.listingId}`);
        }
    }

    return { message: "Report resolved successfully" };
}
