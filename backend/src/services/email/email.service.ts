import { Resend } from "resend";
import { env } from "../../config/env.js";
import {
    LOGO_IMAGE_BUFFER,
    renderWelcomeEmail,
    renderRegistrationOtpEmail,
    renderPasswordResetOtpEmail,
    renderWarningEmail,
    renderListingRemovalEmail,
    renderAccountSuspensionEmail,
    renderReportAlertEmail,
    renderUnreadMessageReminderEmail,
} from "./templates/index.js";

export const UNREAD_REMINDER_DELAY_MS = 2 * 60 * 60 * 1000; // 2 hours
export const UNREAD_REMINDER_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 hours
const EMAIL_SEND_TIMEOUT_MS = 10_000;
const OTP_TRANSIENT_RETRY_DELAY_MS = 400;

const PERMANENT_RESEND_ERROR_NAMES = new Set([
    "validation_error",
    "missing_required_field",
    "invalid_idempotency_key",
    "invalid_api_key",
    "restricted_api_key",
    "not_found",
]);

export class EmailDeliveryError extends Error {
    readonly isPermanent: boolean;
    readonly statusCode: number | undefined;

    constructor(message: string, isPermanent: boolean, statusCode?: number) {
        super(message);
        this.name = "EmailDeliveryError";
        this.isPermanent = isPermanent;
        this.statusCode = statusCode;
        Object.setPrototypeOf(this, EmailDeliveryError.prototype);
    }
}

export type UnreadReminderSendAttempt = {
    email: string;
    recipientName: string;
    senderName: string;
    listingTitle: string;
    unreadCount: number;
};

export interface UnreadMessageReminderPayload {
    conversationId: string;
    recipientId: string;
    sendAttempt?: UnreadReminderSendAttempt;
}

export interface ReportAlertEmailPayload {
    to: string;
    reason: string;
    description?: string | undefined;
    targetTitle: string;
    targetType: "listing" | "user";
    sellerName?: string | undefined;
    sellerEmail?: string | undefined;
    reporterName: string;
    reporterEmail: string;
}

export interface ModerationWarningEmailPayload {
    to: string;
    reason: string;
    notes?: string | undefined;
}

export interface ListingRemovalEmailPayload {
    to: string;
    listingTitle: string;
    reason: string;
    notes?: string | undefined;
}

export interface AccountSuspensionEmailPayload {
    to: string;
    action: "USER_SUSPENDED" | "USER_BANNED";
    reason: string;
    notes?: string | undefined;
}

export function getUnreadReminderDedupeKey(conversationId: string, recipientId: string): string {
    return `unread:${conversationId}:${recipientId}`;
}

const resend = new Resend(env.RESEND_API_KEY);

const FROM_ADDRESS = env.SMTP_FROM;
const LOGO_ATTACHMENT: EmailAttachment = {
    filename: "logo.png",
    content: LOGO_IMAGE_BUFFER,
    contentId: "selloncampus-logo",
    contentType: "image/png",
};

export interface EmailAttachment {
    filename: string;
    content?: string | Buffer;
    path?: string;
    contentType?: string;
    contentId?: string;
}

function classifyResendError(error: { name?: string; message?: string; statusCode?: number | null }): EmailDeliveryError {
    const statusCode = typeof error.statusCode === "number" ? error.statusCode : undefined;
    // Resend documents 409 concurrent_idempotent_requests as retryable; keep payload-mismatch 409s permanent
    const isConcurrentIdempotencyConflict =
        statusCode === 409 && error.name === "concurrent_idempotent_requests";
    const isPermanent =
        !isConcurrentIdempotencyConflict &&
        ((statusCode !== undefined && statusCode >= 400 && statusCode < 500 && statusCode !== 429) ||
            (typeof error.name === "string" && PERMANENT_RESEND_ERROR_NAMES.has(error.name)));

    return new EmailDeliveryError(
        `Failed to send email: ${error.message || error.name || "Unknown error"}`,
        isPermanent,
        statusCode
    );
}

export async function sendEmail(
    to: string,
    subject: string,
    text: string,
    html?: string,
    attachments?: EmailAttachment[],
    idempotencyKey?: string
) {
    let timer: NodeJS.Timeout | undefined;
    const controller = new AbortController();
    const requestOptions = {
        ...(idempotencyKey ? { idempotencyKey } : {}),
        signal: controller.signal,
    };
    const sendPromise = resend.emails.send(
        {
            from: FROM_ADDRESS,
            to,
            subject,
            text,
            ...(html ? { html } : {}),
            ...(attachments && attachments.length > 0 ? { attachments } : {}),
        },
        requestOptions
    );
    // Prevent unhandled rejection if timeout/abort wins the race
    sendPromise.catch(() => {});

    let response: Awaited<typeof sendPromise>;
    try {
        response = await Promise.race([
            sendPromise,
            new Promise<never>((_, reject) => {
                timer = setTimeout(() => {
                    controller.abort();
                    reject(new EmailDeliveryError(`Email send timed out after ${EMAIL_SEND_TIMEOUT_MS}ms`, false));
                }, EMAIL_SEND_TIMEOUT_MS);
                timer.unref();
            }),
        ]);
    } finally {
        if (timer) clearTimeout(timer);
    }

    if (response.error) {
        throw classifyResendError(response.error);
    }
}

async function sendWithSingleTransientRetry(fn: () => Promise<void>) {
    try {
        await fn();
    } catch (error) {
        if (error instanceof EmailDeliveryError && error.isPermanent) {
            throw error;
        }
        const delay = OTP_TRANSIENT_RETRY_DELAY_MS + Math.floor(Math.random() * 200);
        await new Promise((resolve) => setTimeout(resolve, delay));
        await fn();
    }
}

export async function sendRegistrationOtpEmail(email: string, otp: string) {
    const { subject, text, html } = renderRegistrationOtpEmail({ otp });
    await sendWithSingleTransientRetry(() => sendEmail(email, subject, text, html));
}

export async function sendPasswordResetOtpEmail(email: string, otp: string) {
    const { subject, text, html } = renderPasswordResetOtpEmail({ otp });
    await sendWithSingleTransientRetry(() => sendEmail(email, subject, text, html));
}

// --- Moderation Emails ---

export async function sendWarningEmail(
    email: string,
    reason: string,
    notes?: string,
    idempotencyKey?: string
) {
    const { subject, text, html } = renderWarningEmail({ reason, notes });
    await sendEmail(email, subject, text, html, undefined, idempotencyKey);
}

export async function sendListingRemovalEmail(
    email: string,
    listingTitle: string,
    reason: string,
    notes?: string,
    idempotencyKey?: string
) {
    const { subject, text, html } = renderListingRemovalEmail({ listingTitle, reason, notes });
    await sendEmail(email, subject, text, html, undefined, idempotencyKey);
}

export async function sendAccountSuspensionEmail(
    email: string,
    action: "USER_SUSPENDED" | "USER_BANNED",
    reason: string,
    notes?: string,
    idempotencyKey?: string
) {
    const { subject, text, html } = renderAccountSuspensionEmail({ action, reason, notes });
    await sendEmail(email, subject, text, html, undefined, idempotencyKey);
}

export async function sendNewReportAlertEmail(
    adminEmail: string,
    reportData: {
        reason: string;
        description?: string | undefined;
        targetTitle: string;
        targetType: "listing" | "user";
        sellerName?: string | undefined;
        sellerEmail?: string | undefined;
        reporterName: string;
        reporterEmail: string;
    },
    idempotencyKey?: string
) {
    const queueUrl = `${env.FRONTEND_URL}/admin/reports`;

    const { subject, text, html } = renderReportAlertEmail({
        ...reportData,
        queueUrl,
    });

    await sendEmail(adminEmail, subject, text, html, undefined, idempotencyKey);
}

export async function sendWelcomeEmail(email: string, name: string, idempotencyKey?: string) {
    const firstName = name.trim().split(/\s+/)[0] || "Student";
    const marketplaceUrl = env.FRONTEND_URL;

    const { subject, text, html } = renderWelcomeEmail({ firstName, marketplaceUrl });

    await sendEmail(email, subject, text, html, [LOGO_ATTACHMENT], idempotencyKey);
}

export async function sendUnreadMessageReminderEmail(params: {
    email: string;
    recipientName: string;
    senderName: string;
    listingTitle: string;
    unreadCount: number;
    conversationId: string;
    idempotencyKey?: string;
}) {
    const recipientFirstName = params.recipientName.trim().split(/\s+/)[0] || "Student";
    const marketplaceUrl = env.FRONTEND_URL;

    const { subject, text, html } = renderUnreadMessageReminderEmail({
        recipientFirstName,
        senderName: params.senderName,
        listingTitle: params.listingTitle,
        unreadCount: params.unreadCount,
        conversationUrl: `${marketplaceUrl}/conversations?conversationId=${params.conversationId}`,
        notificationsUrl: `${marketplaceUrl}/notifications?action=enable-push`,
    });

    await sendEmail(params.email, subject, text, html, [LOGO_ATTACHMENT], params.idempotencyKey);
}
